import "server-only";
import { and, asc, count, desc, eq, gt, gte, inArray, lte, sql } from "drizzle-orm";
import { PLATFORM_META } from "@/lib/platforms";
import { audit } from "@/server/audit";
import { db } from "@/server/db";
import { autoReplyRules, directMessages, engagementItems, socialAccounts } from "@/server/db/schema";
import { env } from "@/server/env";
import { AppError, badRequest, conflict, notFound } from "@/server/errors";
import { logger } from "@/server/logger";
import { notify } from "@/server/notifications/service";
import { getAccessToken } from "@/server/oauth/service";
import { getAdapter } from "@/server/platforms/registry";
import { PlatformError, type MessageRecipient } from "@/server/platforms/types";

/**
 * Instagram direct messages, the way the ig-dm playbook allows them:
 * - only to people who moved first (commented the keyword, or messaged the keyword);
 * - the thing they asked for goes in message one, no gate;
 * - follow-ups only while Instagram's 24-hour window is open and only if they haven't replied
 *   (once they reply, the conversation is the user's);
 * - never outreach to people who didn't interact.
 */

type AccountRow = typeof socialAccounts.$inferSelect;
type RuleRow = typeof autoReplyRules.$inferSelect;
type ItemRow = typeof engagementItems.$inferSelect;
type MessageRow = typeof directMessages.$inferSelect;

const HOUR = 3600_000;
const DAY = 24 * HOUR;
/** Instagram's standard messaging window after the person's last message. */
export const WINDOW_MS = DAY;
/** Private replies are allowed for 7 days after the comment. */
const PRIVATE_REPLY_MS = 7 * DAY;

const accountRef = (a: AccountRow) => ({ externalAccountId: a.externalAccountId, accountType: a.accountType, username: a.username, metadata: a.metadata });

/** The account can send DMs: Instagram with the messaging permission granted (or requested). */
export function messagingEnabled(account: Pick<AccountRow, "platform" | "grantedScopes" | "status">) {
  if (account.platform !== "instagram" || account.status !== "connected") return false;
  if (account.grantedScopes.includes("instagram_business_manage_messages")) return true;
  // Older tokens don't list their scopes; trust the deployment flag then.
  return account.grantedScopes.length === 0 && env().INSTAGRAM_REQUEST_MESSAGES;
}

/** Words that trigger a rule's delivery: its DM keyword, else the rule's comment keywords. */
export const deliveryKeywords = (rule: Pick<RuleRow, "delivery" | "keywords">) =>
  (rule.delivery?.keyword?.trim() ? [rule.delivery.keyword.trim()] : rule.keywords).map((k) => k.trim()).filter(Boolean);

/** Whole-word, case-insensitive match ("guide" matches "Guide please!" but not "guidelines"). */
export function matchesKeyword(text: string, keywords: string[]) {
  const t = text.normalize("NFKC").toLowerCase();
  return keywords.some((k) => {
    const kw = k.normalize("NFKC").toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[^\\p{L}\\p{N}_])${kw}($|[^\\p{L}\\p{N}_])`, "u").test(t);
  });
}

/** The delivery message: `{name}` becomes their handle, and the link is added if the text doesn't place it. */
export function renderDelivery(delivery: RuleRow["delivery"], ctx: { name?: string | null }) {
  const name = ctx.name?.replace(/^@/, "") || "";
  let text = (delivery?.message ?? "").replaceAll("{name}", name).replace(/^\s*,\s*/, "");
  const link = delivery?.link?.trim();
  if (link) text = text.includes("{link}") ? text.replaceAll("{link}", link) : `${text.trimEnd()}\n\n${link}`;
  return text.replaceAll("{link}", "").trim().slice(0, 1000);
}

const hasDelivery = (r: RuleRow) => Boolean(r.delivery?.message?.trim());

/** `at` is no earlier than `since`, with a minute of slack (webhook times are whole seconds; clocks drift). */
const after = (at: Date, since: Date) => at.getTime() >= since.getTime() - 60_000;

async function deliveryRules(account: AccountRow) {
  const rules = await db.select().from(autoReplyRules).where(and(eq(autoReplyRules.workspaceId, account.workspaceId), eq(autoReplyRules.enabled, true)));
  return rules.filter((r) => hasDelivery(r) && (!r.socialAccountIds.length || r.socialAccountIds.includes(account.id)));
}

async function sentTodayForRule(ruleId: string) {
  const [row] = await db
    .select({ n: count() })
    .from(directMessages)
    .where(and(eq(directMessages.ruleId, ruleId), eq(directMessages.direction, "out"), eq(directMessages.status, "sent"), gte(directMessages.sentAt, new Date(Date.now() - DAY))));
  return row?.n ?? 0;
}

/** Send one message and record it (sent or failed). Returns the stored row. */
async function sendAndRecord(
  account: AccountRow,
  to: MessageRecipient,
  values: Pick<typeof directMessages.$inferInsert, "contactExternalId" | "contactHandle" | "kind" | "text" | "ruleId" | "commentExternalId">,
  existingId?: string,
): Promise<MessageRow> {
  const adapter = getAdapter(account.platform);
  if (!adapter.sendDirectMessage) throw new AppError(422, "messages_unsupported", `${PLATFORM_META[account.platform].label} messages can't be sent through its API.`);
  let status: "sent" | "failed" = "sent";
  let error: string | null = null;
  let externalId: string | null = null;
  let contactExternalId = values.contactExternalId;
  try {
    const r = await adapter.sendDirectMessage({ accessToken: await getAccessToken(account), account: accountRef(account), to, text: values.text ?? "" });
    externalId = r.externalId;
    // A private reply tells us the person's messaging id: use it so later DMs join this thread.
    if (r.recipientId) contactExternalId = r.recipientId;
  } catch (err) {
    status = "failed";
    error = (err instanceof PlatformError ? err.message : "Sending failed.").slice(0, 500);
    logger.warn({ err, accountId: account.id, kind: values.kind }, "direct message failed");
  }
  const now = new Date();
  const row = { ...values, contactExternalId, status, error, externalId, sentAt: status === "sent" ? now : null, occurredAt: now };
  if (existingId) {
    const [updated] = await db.update(directMessages).set(row).where(eq(directMessages.id, existingId)).returning();
    return updated!;
  }
  const [inserted] = await db
    .insert(directMessages)
    .values({ ...row, workspaceId: account.workspaceId, socialAccountId: account.id, platform: account.platform, direction: "out" })
    .onConflictDoNothing()
    .returning();
  return inserted ?? ({ ...row, id: "", direction: "out" } as unknown as MessageRow);
}

/** Queue a rule's follow-ups after a delivery went out (each is re-checked when it's due). */
async function scheduleFollowUps(account: AccountRow, rule: RuleRow, contactExternalId: string, contactHandle: string | null) {
  const ups = (rule.followUps ?? []).filter((f) => f.text?.trim()).slice(0, 2);
  if (!ups.length) return;
  await db.insert(directMessages).values(
    ups.map((f) => ({
      workspaceId: account.workspaceId,
      socialAccountId: account.id,
      platform: account.platform,
      contactExternalId,
      contactHandle,
      direction: "out",
      kind: "follow_up",
      status: "scheduled",
      text: f.text.trim().slice(0, 1000),
      ruleId: rule.id,
      dueAt: new Date(Date.now() + Math.min(Math.max(f.delayHours, 1), 23) * HOUR),
    })),
  );
}

/**
 * Comment keyword → private reply: one per comment, within 7 days, to people who commented
 * the keyword on the account's posts. "Draft" rules prepare the message for approval instead.
 */
export async function deliverForComments(account: AccountRow, items: ItemRow[]) {
  if (!items.length || !messagingEnabled(account)) return 0;
  const rules = await deliveryRules(account);
  if (!rules.length) return 0;
  let sent = 0;
  for (const item of items) {
    if (item.isOwn || item.kind === "mention" || Date.now() - item.occurredAt.getTime() > PRIVATE_REPLY_MS) continue;
    // Only comments made after the rule existed: switching a rule on never DMs past commenters.
    const rule = rules.find((r) => after(item.occurredAt, r.createdAt) && matchesKeyword(item.text, deliveryKeywords(r)));
    if (!rule) continue;
    const [already] = await db
      .select({ id: directMessages.id })
      .from(directMessages)
      .where(and(eq(directMessages.socialAccountId, account.id), eq(directMessages.commentExternalId, item.externalId)));
    if (already) continue;
    const values = {
      contactExternalId: item.authorExternalId ?? `comment:${item.externalId}`,
      contactHandle: item.authorHandle ?? item.authorName,
      kind: "private_reply",
      text: renderDelivery(rule.delivery, { name: item.authorHandle ?? item.authorName }),
      ruleId: rule.id,
      commentExternalId: item.externalId,
    };
    if (rule.mode !== "auto" || (await sentTodayForRule(rule.id)) >= rule.dailyLimit) {
      await db.insert(directMessages).values({
        ...values,
        workspaceId: account.workspaceId,
        socialAccountId: account.id,
        platform: account.platform,
        direction: "out",
        status: "draft",
        error: rule.mode !== "auto" ? null : "Daily limit reached. Send it yourself if you still want to.",
        dueAt: new Date(item.occurredAt.getTime() + PRIVATE_REPLY_MS),
      });
      continue;
    }
    const row = await sendAndRecord(account, { commentId: item.externalId }, values);
    if (row.status === "sent") {
      sent++;
      await scheduleFollowUps(account, rule, row.contactExternalId, row.contactHandle);
    }
  }
  return sent;
}

export interface InboundMessage {
  externalId: string;
  contactExternalId: string;
  text: string;
  occurredAt: Date;
  /** Sent by the account itself (from the Instagram app, or our own send coming back). */
  echo?: boolean;
}

/** Store messages from the webhook (idempotent). Returns the rows that were new. */
export async function recordMessages(account: AccountRow, messages: InboundMessage[]) {
  if (!messages.length) return [];
  const rows = await db
    .insert(directMessages)
    .values(
      messages.map((m) => ({
        workspaceId: account.workspaceId,
        socialAccountId: account.id,
        platform: account.platform,
        contactExternalId: m.contactExternalId,
        direction: m.echo ? "out" : "in",
        kind: "message",
        status: m.echo ? "sent" : "received",
        text: m.text.slice(0, 4000),
        externalId: m.externalId,
        occurredAt: m.occurredAt,
        sentAt: m.echo ? m.occurredAt : null,
      })),
    )
    .onConflictDoNothing()
    .returning();
  const inbound = rows.filter((r) => r.direction === "in");
  if (inbound.length) {
    await notify({
      workspaceId: account.workspaceId,
      type: "engagement_new",
      title: `${inbound.length} new message${inbound.length === 1 ? "" : "s"} on ${PLATFORM_META[account.platform].label}`,
      body: account.displayName,
      link: "/inbox?tab=messages",
      dedupeKey: `dm:${account.id}:${new Date().toISOString().slice(0, 13)}`,
    });
  }
  return rows;
}

/**
 * Fill in who people are for new conversations (best effort; one platform call per unknown person).
 * Runs after the webhook has answered. Returns the rows with their handles filled in.
 */
export async function fillContactHandles(account: AccountRow, rows: MessageRow[]): Promise<MessageRow[]> {
  const adapter = getAdapter(account.platform) as { fetchContact?: (token: string, id: string) => Promise<{ username: string | null } | null> };
  const handles = new Map<string, string>();
  for (const contact of [...new Set(rows.map((r) => r.contactExternalId))]) {
    const [known] = await db
      .select({ handle: directMessages.contactHandle })
      .from(directMessages)
      .where(and(eq(directMessages.socialAccountId, account.id), eq(directMessages.contactExternalId, contact), sql`${directMessages.contactHandle} is not null`))
      .limit(1);
    let handle = known?.handle ?? null;
    if (!handle && adapter.fetchContact) handle = (await adapter.fetchContact(await getAccessToken(account), contact).catch(() => null))?.username ?? null;
    if (!handle) continue;
    handles.set(contact, handle);
    await db
      .update(directMessages)
      .set({ contactHandle: handle })
      .where(and(eq(directMessages.socialAccountId, account.id), eq(directMessages.contactExternalId, contact), sql`${directMessages.contactHandle} is null`));
  }
  return rows.map((r) => ({ ...r, contactHandle: r.contactHandle ?? handles.get(r.contactExternalId) ?? null }));
}

/** DM keyword → delivery, inside the window the person just opened. One per person per rule per day. */
export async function deliverForMessages(account: AccountRow, inbound: MessageRow[]) {
  if (!inbound.length || !messagingEnabled(account)) return 0;
  const rules = await deliveryRules(account);
  if (!rules.length) return 0;
  let sent = 0;
  for (const m of inbound) {
    if (m.direction !== "in") continue;
    const rule = rules.find((r) => after(m.occurredAt, r.createdAt) && matchesKeyword(m.text, deliveryKeywords(r)));
    if (!rule) continue;
    const within = Math.min(Math.max(rule.delivery?.withinHours ?? 24, 1), 24) * HOUR;
    if (Date.now() - m.occurredAt.getTime() > within) continue;
    const [recent] = await db
      .select({ id: directMessages.id })
      .from(directMessages)
      .where(
        and(
          eq(directMessages.socialAccountId, account.id),
          eq(directMessages.contactExternalId, m.contactExternalId),
          eq(directMessages.ruleId, rule.id),
          inArray(directMessages.kind, ["delivery", "private_reply"]),
          gte(directMessages.occurredAt, new Date(Date.now() - DAY)),
        ),
      );
    if (recent) continue;
    const values = { contactExternalId: m.contactExternalId, contactHandle: m.contactHandle, kind: "delivery", text: renderDelivery(rule.delivery, { name: m.contactHandle }), ruleId: rule.id, commentExternalId: null };
    if (rule.mode !== "auto" || (await sentTodayForRule(rule.id)) >= rule.dailyLimit) {
      await db.insert(directMessages).values({
        ...values,
        workspaceId: account.workspaceId,
        socialAccountId: account.id,
        platform: account.platform,
        direction: "out",
        status: "draft",
        error: rule.mode !== "auto" ? null : "Daily limit reached. Send it yourself if you still want to.",
        dueAt: new Date(m.occurredAt.getTime() + WINDOW_MS),
      });
      continue;
    }
    const row = await sendAndRecord(account, { userId: m.contactExternalId }, values);
    if (row.status === "sent") {
      sent++;
      await scheduleFollowUps(account, rule, m.contactExternalId, m.contactHandle);
    }
  }
  return sent;
}

async function lastInbound(accountId: string, contact: string) {
  const [row] = await db
    .select({ at: directMessages.occurredAt })
    .from(directMessages)
    .where(and(eq(directMessages.socialAccountId, accountId), eq(directMessages.contactExternalId, contact), eq(directMessages.direction, "in")))
    .orderBy(desc(directMessages.occurredAt))
    .limit(1);
  return row?.at ?? null;
}

/**
 * Due follow-ups: sent only while the 24-hour window is open and only if the person hasn't replied
 * since the delivery. Otherwise cancelled with the reason, never sent late.
 */
export async function sendDueFollowUps(now = new Date(), limit = 50) {
  const due = await db
    .select({ m: directMessages, account: socialAccounts })
    .from(directMessages)
    .innerJoin(socialAccounts, eq(socialAccounts.id, directMessages.socialAccountId))
    .where(and(eq(directMessages.status, "scheduled"), lte(directMessages.dueAt, now)))
    .orderBy(asc(directMessages.dueAt))
    .limit(limit);
  let sent = 0;
  let cancelled = 0;
  const cancel = async (id: string, reason: string) => {
    cancelled++;
    await db.update(directMessages).set({ status: "cancelled", error: reason }).where(eq(directMessages.id, id));
  };
  for (const { m, account } of due) {
    if (!messagingEnabled(account)) {
      await cancel(m.id, "The account can't send messages right now (disconnected or missing permission).");
      continue;
    }
    const [delivery] = await db
      .select({ at: directMessages.sentAt })
      .from(directMessages)
      .where(
        and(
          eq(directMessages.socialAccountId, account.id),
          eq(directMessages.contactExternalId, m.contactExternalId),
          eq(directMessages.direction, "out"),
          eq(directMessages.status, "sent"),
          inArray(directMessages.kind, ["delivery", "private_reply"]),
        ),
      )
      .orderBy(desc(directMessages.sentAt))
      .limit(1);
    const lastIn = await lastInbound(account.id, m.contactExternalId);
    if (delivery?.at && lastIn && lastIn > delivery.at) {
      await cancel(m.id, "They replied, so the conversation is yours now. No automatic follow-up.");
      continue;
    }
    if (!lastIn || now.getTime() - lastIn.getTime() > WINDOW_MS) {
      await cancel(m.id, "Instagram only allows messages within 24 hours of the person's last message, so this follow-up wasn't sent.");
      continue;
    }
    const row = await sendAndRecord(account, { userId: m.contactExternalId }, { contactExternalId: m.contactExternalId, contactHandle: m.contactHandle, kind: "follow_up", text: m.text, ruleId: m.ruleId, commentExternalId: null }, m.id);
    if (row.status === "sent") sent++;
  }
  return { due: due.length, sent, cancelled };
}

/* ─────────────────────────────── Inbox: Messages ─────────────────────────────── */

export async function listThreads(workspaceId: string, opts: { accountId?: string } = {}) {
  const rows = await db
    .selectDistinctOn([directMessages.socialAccountId, directMessages.contactExternalId], {
      accountId: directMessages.socialAccountId,
      contact: directMessages.contactExternalId,
      handle: directMessages.contactHandle,
      text: directMessages.text,
      direction: directMessages.direction,
      status: directMessages.status,
      at: directMessages.occurredAt,
    })
    .from(directMessages)
    .where(and(eq(directMessages.workspaceId, workspaceId), opts.accountId ? eq(directMessages.socialAccountId, opts.accountId) : undefined, sql`${directMessages.status} <> 'cancelled'`))
    .orderBy(directMessages.socialAccountId, directMessages.contactExternalId, desc(directMessages.occurredAt))
    .limit(500);
  const accounts = await db
    .select({ id: socialAccounts.id, displayName: socialAccounts.displayName, platform: socialAccounts.platform, status: socialAccounts.status, grantedScopes: socialAccounts.grantedScopes })
    .from(socialAccounts)
    .where(eq(socialAccounts.workspaceId, workspaceId));
  const lastIns = await db
    .select({ accountId: directMessages.socialAccountId, contact: directMessages.contactExternalId, at: sql<Date>`max(${directMessages.occurredAt})`.mapWith((v) => new Date(v)) })
    .from(directMessages)
    .where(and(eq(directMessages.workspaceId, workspaceId), eq(directMessages.direction, "in")))
    .groupBy(directMessages.socialAccountId, directMessages.contactExternalId);
  const drafts = await db
    .select({ accountId: directMessages.socialAccountId, contact: directMessages.contactExternalId, n: count() })
    .from(directMessages)
    .where(and(eq(directMessages.workspaceId, workspaceId), eq(directMessages.status, "draft")))
    .groupBy(directMessages.socialAccountId, directMessages.contactExternalId);
  const now = Date.now();
  return rows
    .map((r) => {
      const a = accounts.find((x) => x.id === r.accountId);
      const lastIn = lastIns.find((x) => x.accountId === r.accountId && x.contact === r.contact)?.at ?? null;
      return {
        ...r,
        account: a ? { id: a.id, displayName: a.displayName, platform: a.platform } : null,
        lastInboundAt: lastIn,
        windowOpenUntil: lastIn && now - lastIn.getTime() < WINDOW_MS ? new Date(lastIn.getTime() + WINDOW_MS) : null,
        drafts: drafts.find((x) => x.accountId === r.accountId && x.contact === r.contact)?.n ?? 0,
      };
    })
    .sort((a, b) => b.at.getTime() - a.at.getTime());
}

export async function getThread(workspaceId: string, accountId: string, contact: string) {
  const [account] = await db.select().from(socialAccounts).where(and(eq(socialAccounts.id, accountId), eq(socialAccounts.workspaceId, workspaceId)));
  if (!account) throw notFound("Account");
  const messages = await db
    .select()
    .from(directMessages)
    .where(and(eq(directMessages.socialAccountId, accountId), eq(directMessages.contactExternalId, contact)))
    .orderBy(asc(directMessages.occurredAt))
    .limit(300);
  const lastIn = await lastInbound(accountId, contact);
  return {
    account: { id: account.id, displayName: account.displayName, platform: account.platform, canSend: messagingEnabled(account) },
    messages,
    windowOpenUntil: lastIn && Date.now() - lastIn.getTime() < WINDOW_MS ? new Date(lastIn.getTime() + WINDOW_MS) : null,
  };
}

/** Manual message from the inbox: only inside the 24-hour window. */
export async function sendManualMessage(ctx: { workspaceId: string; userId: string; req?: Request }, input: { accountId: string; contactExternalId: string; text: string }) {
  const text = input.text.trim();
  if (!text) throw badRequest("Write a message first.");
  if (text.length > 1000) throw badRequest("Instagram messages are limited to 1000 characters.");
  const [account] = await db.select().from(socialAccounts).where(and(eq(socialAccounts.id, input.accountId), eq(socialAccounts.workspaceId, ctx.workspaceId)));
  if (!account) throw notFound("Account");
  if (!messagingEnabled(account)) throw new AppError(422, "messaging_not_enabled", "This account can't send messages yet: it needs Instagram's messaging permission (App Review).");
  const lastIn = await lastInbound(account.id, input.contactExternalId);
  if (!lastIn || Date.now() - lastIn.getTime() > WINDOW_MS) throw conflict("Instagram only allows replies within 24 hours of the person's last message.");
  const [known] = await db
    .select({ handle: directMessages.contactHandle })
    .from(directMessages)
    .where(and(eq(directMessages.socialAccountId, account.id), eq(directMessages.contactExternalId, input.contactExternalId), sql`${directMessages.contactHandle} is not null`))
    .limit(1);
  const row = await sendAndRecord(account, { userId: input.contactExternalId }, { contactExternalId: input.contactExternalId, contactHandle: known?.handle ?? null, kind: "manual", text, ruleId: null, commentExternalId: null });
  if (row.status !== "sent") throw new AppError(422, "message_failed", row.error ?? "Instagram didn't accept the message.");
  await audit({ workspaceId: ctx.workspaceId, actorUserId: ctx.userId, action: "message.sent", targetType: "social_account", targetId: account.id, req: ctx.req });
  return row;
}

/** Approve a drafted delivery (from a "draft" rule, or one held back by the daily limit). */
export async function sendDraft(ctx: { workspaceId: string; userId: string; req?: Request }, id: string) {
  const [row] = await db
    .select({ m: directMessages, account: socialAccounts })
    .from(directMessages)
    .innerJoin(socialAccounts, eq(socialAccounts.id, directMessages.socialAccountId))
    .where(and(eq(directMessages.id, id), eq(directMessages.workspaceId, ctx.workspaceId)));
  if (!row) throw notFound("Message");
  const { m, account } = row;
  if (m.status !== "draft") throw conflict("This message was already handled.");
  if (!messagingEnabled(account)) throw new AppError(422, "messaging_not_enabled", "This account can't send messages yet: it needs Instagram's messaging permission (App Review).");
  if (m.dueAt && m.dueAt.getTime() < Date.now()) {
    await db.update(directMessages).set({ status: "cancelled", error: "Too late: Instagram's window for this message has closed." }).where(eq(directMessages.id, id));
    throw conflict("Instagram's window for this message has closed.");
  }
  const to: MessageRecipient = m.kind === "private_reply" && m.commentExternalId ? { commentId: m.commentExternalId } : { userId: m.contactExternalId };
  const sent = await sendAndRecord(account, to, { contactExternalId: m.contactExternalId, contactHandle: m.contactHandle, kind: m.kind, text: m.text, ruleId: m.ruleId, commentExternalId: m.commentExternalId }, m.id);
  if (sent.status !== "sent") throw new AppError(422, "message_failed", sent.error ?? "Instagram didn't accept the message.");
  if (m.ruleId) {
    const [rule] = await db.select().from(autoReplyRules).where(eq(autoReplyRules.id, m.ruleId));
    if (rule) await scheduleFollowUps(account, rule, m.contactExternalId, m.contactHandle);
  }
  await audit({ workspaceId: ctx.workspaceId, actorUserId: ctx.userId, action: "message.draft_sent", targetType: "direct_message", targetId: id, req: ctx.req });
  return sent;
}

export async function discardDraft(workspaceId: string, id: string) {
  const [row] = await db
    .update(directMessages)
    .set({ status: "cancelled", error: "Discarded." })
    .where(and(eq(directMessages.id, id), eq(directMessages.workspaceId, workspaceId), inArray(directMessages.status, ["draft", "scheduled"])))
    .returning({ id: directMessages.id });
  if (!row) throw notFound("Message");
}

/** Open counts for the Inbox tab badge: threads waiting on a reply inside the window, plus drafts. */
export async function messageCounts(workspaceId: string) {
  const [drafts] = await db.select({ n: count() }).from(directMessages).where(and(eq(directMessages.workspaceId, workspaceId), eq(directMessages.status, "draft")));
  const [recent] = await db
    .select({ n: count() })
    .from(directMessages)
    .where(and(eq(directMessages.workspaceId, workspaceId), eq(directMessages.direction, "in"), gt(directMessages.occurredAt, new Date(Date.now() - WINDOW_MS))));
  return { drafts: drafts?.n ?? 0, recentInbound: recent?.n ?? 0 };
}
