import "server-only";
import { and, count, desc, eq, gte, inArray, isNull, lt, lte, or, sql } from "drizzle-orm";
import { z } from "zod";
import {
  mailSettingsPatchSchema,
  mailSettingsSchema,
  type MailboxView,
  type MailMessageStatus,
  type MailMessageView,
  type MailSettings,
} from "@/lib/mail";
import { draftEmailReply } from "@/server/ai/email-ai";
import { audit } from "@/server/audit";
import { getBrand, getDefaultBrand, toVoice } from "@/server/brand/service";
import { decrypt, encrypt, sign, verifySignature } from "@/server/crypto";
import { db } from "@/server/db";
import { emailMessages, mailboxes } from "@/server/db/schema";
import { AppError, badRequest, conflict, notConfigured, notFound } from "@/server/errors";
import { logger } from "@/server/logger";
import { notify } from "@/server/notifications/service";
import { PlatformError } from "@/server/platforms/types";
import { buildAuthorizeUrl, exchangeCode, fetchEmail, getProfile, GMAIL_SCOPES, gmailConfigured, listInboxIds, refreshAccessToken, revokeToken, sendReply, threadHasReplyAfter } from "./gmail";
import { replySubject } from "./parse";
import { automatedReason, composeReply, decide, withinBusinessHours } from "./rules";

type MailboxRow = typeof mailboxes.$inferSelect;
type MessageRow = typeof emailMessages.$inferSelect;
type Ctx = { workspaceId: string; userId: string; req?: Request; correlationId?: string };

const MIN = 60_000;
const DAY = 86_400_000;
/** Mail older than this is never answered automatically (the moment has passed). */
const MAX_AGE_MS = 3 * DAY;
const MAX_ATTEMPTS = 3;
/** Emails fetched per mailbox per run. */
const SYNC_BATCH = 30;
const STALE_PROCESSING_MS = 10 * MIN;

const settingsOf = (box: Pick<MailboxRow, "settings">): MailSettings => mailSettingsSchema.parse(box.settings ?? {});

/* ───────────────────────────── Connect ───────────────────────────── */

const STATE_TTL_MS = 10 * MIN;

/** Signed, expiring OAuth state bound to the user and workspace that started the connection. */
export function createMailState(workspaceId: string, userId: string, now = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ w: workspaceId, u: userId, e: now + STATE_TTL_MS, n: crypto.randomUUID() })).toString("base64url");
  return `${payload}.${sign(`mail:${payload}`)}`;
}

export function readMailState(state: string, now = Date.now()): { workspaceId: string; userId: string } | null {
  const [payload, sig] = state.split(".");
  if (!payload || !sig || state.length > 600 || !verifySignature(`mail:${payload}`, sig)) return null;
  try {
    const p = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { w?: string; u?: string; e?: number };
    if (!p.w || !p.u || !p.e || p.e < now) return null;
    return { workspaceId: p.w, userId: p.u };
  } catch {
    return null;
  }
}

export function startMailConnect(ctx: { workspaceId: string; userId: string }) {
  if (!gmailConfigured()) throw notConfigured("Gmail sign-in (GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET)");
  return buildAuthorizeUrl(createMailState(ctx.workspaceId, ctx.userId));
}

export async function completeMailConnect(input: { state: string; code: string; userId: string; req?: Request; correlationId?: string }) {
  const st = readMailState(input.state);
  if (!st || st.userId !== input.userId) throw badRequest("This connection link is invalid or expired. Please try connecting again.");
  const tokens = await exchangeCode(input.code);
  const missing = GMAIL_SCOPES.filter((s) => tokens.scopes.length && !tokens.scopes.includes(s));
  if (missing.length) throw badRequest("FLOWT needs permission to both read and send mail. Connect again and leave both boxes ticked.");
  const profile = await getProfile(tokens.accessToken);
  const now = new Date();
  const enc = { accessTokenEnc: encrypt(tokens.accessToken), tokenExpiresAt: tokens.expiresAt, scopes: tokens.scopes };

  const [existing] = await db.select().from(mailboxes).where(and(eq(mailboxes.workspaceId, st.workspaceId), eq(mailboxes.provider, "gmail"), eq(mailboxes.email, profile.email)));
  if (!tokens.refreshToken && !existing?.refreshTokenEnc) throw badRequest("Google didn't allow ongoing access. Remove FLOWT at myaccount.google.com/permissions and connect again.");
  const refreshTokenEnc = tokens.refreshToken ? encrypt(tokens.refreshToken) : existing!.refreshTokenEnc;

  // A reconnect starts listening from now: it never answers mail that arrived while it was disconnected.
  const [row] = await db
    .insert(mailboxes)
    .values({ workspaceId: st.workspaceId, provider: "gmail", email: profile.email, displayName: profile.email, ...enc, refreshTokenEnc, settings: mailSettingsSchema.parse({}), listenFrom: now, syncCursor: now, connectedBy: input.userId })
    .onConflictDoUpdate({
      target: [mailboxes.workspaceId, mailboxes.provider, mailboxes.email],
      set: { ...enc, refreshTokenEnc, status: "connected", lastError: null, listenFrom: now, syncCursor: now, connectedBy: input.userId, updatedAt: now },
    })
    .returning({ id: mailboxes.id });
  await audit({ workspaceId: st.workspaceId, actorUserId: input.userId, action: "mailbox.connected", targetType: "mailbox", targetId: row!.id, metadata: { provider: "gmail" }, req: input.req, correlationId: input.correlationId });
  return { id: row!.id, email: profile.email };
}

/* ───────────────────────────── Tokens ───────────────────────────── */

async function markNeedsReconnect(box: MailboxRow, why: string) {
  await db.update(mailboxes).set({ status: "needs_reconnect", lastError: why.slice(0, 300) }).where(eq(mailboxes.id, box.id));
  await notify({
    workspaceId: box.workspaceId,
    type: "account_reconnect",
    severity: "error",
    title: `${box.email} needs to be reconnected`,
    body: "Mail auto-reply is paused until you reconnect the mailbox.",
    link: "/mail",
    dedupeKey: `mail-reconnect:${box.id}:${new Date().toISOString().slice(0, 10)}`,
  });
}

/** A valid access token, refreshed when it's about to expire. A revoked grant marks the mailbox as needing reconnection. */
async function validToken(box: MailboxRow): Promise<string> {
  if (box.tokenExpiresAt && box.tokenExpiresAt.getTime() > Date.now() + 2 * MIN) return decrypt(box.accessTokenEnc);
  if (!box.refreshTokenEnc) {
    await markNeedsReconnect(box, "Google access ended. Reconnect the mailbox.");
    throw new PlatformError("auth", "Google access ended. Reconnect the mailbox.");
  }
  try {
    const t = await refreshAccessToken(decrypt(box.refreshTokenEnc));
    await db
      .update(mailboxes)
      .set({ accessTokenEnc: encrypt(t.accessToken), tokenExpiresAt: t.expiresAt, ...(t.refreshToken ? { refreshTokenEnc: encrypt(t.refreshToken) } : {}) })
      .where(eq(mailboxes.id, box.id));
    return t.accessToken;
  } catch (err) {
    if (err instanceof PlatformError && err.kind === "auth") await markNeedsReconnect(box, err.message);
    throw err;
  }
}

/* ───────────────────────────── Mailboxes ───────────────────────────── */

async function statsFor(ids: string[]) {
  const out = new Map<string, MailboxView["stats"]>(ids.map((id) => [id, { replied30d: 0, needsApproval: 0, waiting: 0, repliedToday: 0 }]));
  if (!ids.length) return out;
  const since30 = new Date(Date.now() - 30 * DAY);
  const rows = await db
    .select({ id: emailMessages.mailboxId, status: emailMessages.status, n: count() })
    .from(emailMessages)
    .where(and(inArray(emailMessages.mailboxId, ids), or(inArray(emailMessages.status, ["draft", "received", "processing"]), gte(emailMessages.repliedAt, since30))))
    .groupBy(emailMessages.mailboxId, emailMessages.status);
  for (const r of rows) {
    const s = out.get(r.id)!;
    if (r.status === "replied") s.replied30d += r.n;
    else if (r.status === "draft") s.needsApproval += r.n;
    else s.waiting += r.n;
  }
  const today = await db
    .select({ id: emailMessages.mailboxId, n: count() })
    .from(emailMessages)
    .where(and(inArray(emailMessages.mailboxId, ids), eq(emailMessages.status, "replied"), gte(emailMessages.repliedAt, new Date(Date.now() - DAY))))
    .groupBy(emailMessages.mailboxId);
  for (const r of today) out.get(r.id)!.repliedToday = r.n;
  return out;
}

const iso = (d: Date | null) => (d ? d.toISOString() : null);

/** Mailboxes for the browser: never includes tokens. */
export async function listMailboxes(workspaceId: string): Promise<MailboxView[]> {
  const rows = await db.select().from(mailboxes).where(eq(mailboxes.workspaceId, workspaceId)).orderBy(mailboxes.createdAt);
  const stats = await statsFor(rows.map((r) => r.id));
  return rows.map((r) => ({
    id: r.id,
    provider: "gmail" as const,
    email: r.email,
    displayName: r.displayName,
    status: r.status as MailboxView["status"],
    lastError: r.lastError,
    lastSyncedAt: iso(r.lastSyncedAt),
    settings: settingsOf(r),
    stats: stats.get(r.id)!,
  }));
}

async function loadMailbox(workspaceId: string, id: string) {
  const [box] = await db.select().from(mailboxes).where(and(eq(mailboxes.id, id), eq(mailboxes.workspaceId, workspaceId)));
  if (!box) throw notFound("Mailbox");
  return box;
}

export const mailboxPatch = z.object({
  settings: mailSettingsPatchSchema.optional(),
  /** Pause or resume without losing settings. */
  status: z.enum(["connected", "paused"]).optional(),
});

function validTimeZone(tz: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export async function updateMailbox(ctx: Ctx, id: string, patch: z.infer<typeof mailboxPatch>) {
  const box = await loadMailbox(ctx.workspaceId, id);
  const current = settingsOf(box);
  const { businessHours, ...rest } = patch.settings ?? {};
  const next = mailSettingsSchema.parse({ ...current, ...rest, businessHours: { ...current.businessHours, ...(businessHours ?? {}) } });
  if (!validTimeZone(next.businessHours.timezone)) throw badRequest("That time zone isn't recognised. Use a name like Asia/Kolkata or Europe/London.");
  if (next.businessHours.enabled && !next.businessHours.days.length) throw badRequest("Pick at least one business day, or turn business hours off.");
  if (next.brandProfileId) await getBrand(ctx.workspaceId, next.brandProfileId);
  if (patch.status === "connected" && box.status === "needs_reconnect") throw conflict("Reconnect the mailbox first.");

  // Switching on (or resuming) starts listening from now, so old mail is never answered.
  const switchingOn = (!current.enabled && next.enabled) || (patch.status === "connected" && box.status === "paused");
  const [row] = await db
    .update(mailboxes)
    .set({ settings: next, ...(patch.status && box.status !== "needs_reconnect" ? { status: patch.status } : {}), ...(switchingOn ? { listenFrom: new Date(), syncCursor: new Date() } : {}) })
    .where(eq(mailboxes.id, id))
    .returning();
  await audit({ workspaceId: ctx.workspaceId, actorUserId: ctx.userId, action: "mailbox.updated", targetType: "mailbox", targetId: id, metadata: { enabled: next.enabled, mode: next.mode, status: row!.status }, req: ctx.req });
  return (await listMailboxes(ctx.workspaceId)).find((m) => m.id === id)!;
}

export async function disconnectMailbox(ctx: Ctx, id: string) {
  const box = await loadMailbox(ctx.workspaceId, id);
  // Best effort: tell Google to drop the grant so FLOWT no longer appears in the account's permissions.
  const token = box.refreshTokenEnc ? decrypt(box.refreshTokenEnc) : decrypt(box.accessTokenEnc);
  await revokeToken(token);
  await db.delete(mailboxes).where(eq(mailboxes.id, id));
  await audit({ workspaceId: ctx.workspaceId, actorUserId: ctx.userId, action: "mailbox.disconnected", targetType: "mailbox", targetId: id, req: ctx.req });
}

/* ───────────────────────────── Sync ───────────────────────────── */

const dueAtFor = (settings: MailSettings, occurredAt: Date) => new Date(occurredAt.getTime() + settings.delayMinutes * MIN);

/** Pulls new inbox mail into the table. Only mail after `listenFrom` is ever stored. */
export async function syncMailbox(box: MailboxRow): Promise<number> {
  const settings = settingsOf(box);
  if (box.status !== "connected" || !settings.enabled) return 0;
  const token = await validToken(box);
  const afterMs = Math.max(box.listenFrom.getTime(), box.syncCursor.getTime() - 5 * MIN);
  const ids = await listInboxIds(token, afterMs);
  const known = ids.length ? new Set((await db.select({ id: emailMessages.externalId }).from(emailMessages).where(and(eq(emailMessages.mailboxId, box.id), inArray(emailMessages.externalId, ids)))).map((r) => r.id)) : new Set<string>();

  let newest = box.syncCursor.getTime();
  let stored = 0;
  let incomplete = false;
  // Oldest first, a batch per run: the cursor only reaches what was read, so a backlog continues next time instead of being lost.
  for (const id of ids.filter((i) => !known.has(i)).reverse().slice(0, SYNC_BATCH)) {
    try {
      const email = await fetchEmail(token, id);
      if (email.occurredAt < box.listenFrom) continue; // arrived before auto-reply was switched on
      const automated = automatedReason(email, box.email);
      const replyTo = email.replyTo?.email ?? email.from?.email;
      if (!replyTo) continue;
      const inserted = await db
        .insert(emailMessages)
        .values({
          workspaceId: box.workspaceId,
          mailboxId: box.id,
          externalId: email.externalId,
          threadId: email.threadId,
          fromEmail: automated ? (email.from?.email ?? replyTo) : replyTo,
          fromName: email.from?.name ?? null,
          subject: email.subject,
          bodyText: automated ? email.text.slice(0, 1500) : email.text,
          messageIdHeader: email.messageId,
          referencesHeader: email.references,
          status: automated ? "skipped" : "received",
          reason: automated,
          dueAt: dueAtFor(settings, email.occurredAt),
          occurredAt: email.occurredAt,
        })
        .onConflictDoNothing()
        .returning({ id: emailMessages.id });
      if (inserted.length) stored++;
      newest = Math.max(newest, email.occurredAt.getTime());
    } catch (err) {
      if (err instanceof PlatformError && (err.kind === "auth" || err.kind === "rate_limit")) throw err;
      incomplete = true; // try this one again next time; don't move the cursor past it
      logger.warn({ err, mailboxId: box.id }, "mail fetch failed");
    }
  }
  await db
    .update(mailboxes)
    .set({ lastSyncedAt: new Date(), lastError: null, ...(incomplete ? {} : { syncCursor: new Date(Math.min(Math.max(newest, box.syncCursor.getTime()), Date.now())) }) })
    .where(eq(mailboxes.id, box.id));
  return stored;
}

/* ───────────────────────────── Reply pipeline ───────────────────────────── */

async function claim(id: string, from: MailMessageStatus[]): Promise<MessageRow | null> {
  const [row] = await db
    .update(emailMessages)
    .set({ status: "processing" })
    .where(and(eq(emailMessages.id, id), inArray(emailMessages.status, from)))
    .returning();
  return row ?? null;
}

const finish = (id: string, patch: Partial<typeof emailMessages.$inferInsert>) => db.update(emailMessages).set(patch).where(eq(emailMessages.id, id));

async function voiceFor(box: MailboxRow, settings: MailSettings) {
  const brand = settings.brandProfileId ? await getBrand(box.workspaceId, settings.brandProfileId).catch(() => null) : await getDefaultBrand(box.workspaceId);
  return toVoice(brand);
}

async function counts(box: MailboxRow, msg: MessageRow) {
  const since = new Date(Date.now() - DAY);
  const base = and(eq(emailMessages.mailboxId, box.id), eq(emailMessages.status, "replied"), eq(emailMessages.repliedBy, "auto"), gte(emailMessages.repliedAt, since));
  const [[today], [sender], [thread]] = await Promise.all([
    db.select({ n: count() }).from(emailMessages).where(base),
    db.select({ n: count() }).from(emailMessages).where(and(base, eq(emailMessages.fromEmail, msg.fromEmail))),
    db.select({ n: count() }).from(emailMessages).where(and(eq(emailMessages.mailboxId, box.id), eq(emailMessages.threadId, msg.threadId), eq(emailMessages.status, "replied"))),
  ]);
  return { sentToday: today?.n ?? 0, sentToSender: sender?.n ?? 0, threadReplied: (thread?.n ?? 0) > 0 };
}

async function needsReviewNotice(box: MailboxRow, settings: MailSettings) {
  if (!settings.notifyOnReview) return;
  await notify({
    workspaceId: box.workspaceId,
    type: "engagement_new",
    title: `Email replies waiting for your approval`,
    body: box.email,
    link: "/mail",
    dedupeKey: `mail-review:${box.id}:${new Date().toISOString().slice(0, 13)}`,
  });
}

/** Handles one claimed message: skip, hold for approval, or send. Never throws: every outcome is recorded on the row. */
async function handleMessage(box: MailboxRow, settings: MailSettings, msg: MessageRow, token: string) {
  try {
    if (Date.now() - msg.occurredAt.getTime() > MAX_AGE_MS) return finish(msg.id, { status: "skipped", reason: "Too old to answer automatically." });

    const c = await counts(box, msg);
    // Someone (you) already answered from Gmail: don't pile on.
    const answeredInGmail = c.threadReplied ? false : await threadHasReplyAfter(token, msg.threadId, msg.occurredAt.getTime()).catch(() => false);
    const decision = decide(settings, { from: { email: msg.fromEmail, name: msg.fromName }, subject: msg.subject, text: msg.bodyText }, { now: new Date(), sentToday: c.sentToday, sentToSenderToday: c.sentToSender, threadAnswered: c.threadReplied || answeredInGmail });
    if (decision.action === "skip") return finish(msg.id, { status: "skipped", reason: decision.reason });

    const ai = await draftEmailReply(
      { workspaceId: box.workspaceId, correlationId: `mail-${msg.id}` },
      { settings, mailboxEmail: box.email, fromName: msg.fromName, subject: msg.subject, body: msg.bodyText, voice: await voiceFor(box, settings) },
    );
    const common = { category: ai.category, sentiment: ai.sentiment };
    if (!ai.shouldReply || ai.category === "spam" || ai.category === "automated" || ai.sentiment === "spam" || ai.sentiment === "abusive") {
      return finish(msg.id, { ...common, status: "skipped", reason: ai.reason || "Not something to answer automatically." });
    }
    if (!ai.reply.trim()) return finish(msg.id, { ...common, status: "draft", reason: "The AI couldn't write a reply. Write one yourself.", draftBody: null });

    const body = composeReply(settings, { fromName: msg.fromName, body: ai.reply });
    const review =
      decision.action === "answer" && decision.forceReview
        ? decision.forceReview
        : ai.needsHuman
          ? "The AI wasn't sure it could answer from your business info, so it's waiting for you."
          : settings.skipNegative && ai.sentiment === "negative"
            ? "The sender sounds upset. Draft prepared for you to check."
            : settings.mode === "draft"
              ? null
              : undefined;
    if (review !== undefined) {
      await finish(msg.id, { ...common, status: "draft", reason: review, draftBody: body });
      await needsReviewNotice(box, settings);
      return;
    }
    return await send(box, settings, msg, body, "auto", token, common);
  } catch (err) {
    return retryLater(box, msg, err);
  }
}

/** Transient problems retry (a few times); permanent ones are recorded and left for a person. */
async function retryLater(box: MailboxRow, msg: MessageRow, err: unknown) {
  logger.warn({ err, messageId: msg.id }, "mail reply failed");
  const isAi = err instanceof AppError && err.code.startsWith("ai_");
  const message = (isAi ? (err.status === 402 || err.code === "ai_not_configured" ? err.message : "The AI couldn't write a reply right now.") : err instanceof PlatformError || err instanceof AppError ? err.message : "Something went wrong while answering this email.").slice(0, 300);
  const transient = (err instanceof PlatformError && (err.kind === "transient" || err.kind === "rate_limit")) || (err instanceof AppError && [429, 502, 503, 504].includes(err.status) && err.code !== "ai_not_configured");
  const attempts = msg.attempts + 1;
  if (err instanceof PlatformError && err.kind === "auth") {
    await markNeedsReconnect(box, err.message);
    return finish(msg.id, { status: "received", reason: message, dueAt: new Date(Date.now() + 30 * MIN) });
  }
  if (transient && attempts < MAX_ATTEMPTS) {
    const wait = err instanceof PlatformError && err.opts.retryAfterSec ? err.opts.retryAfterSec * 1000 : 10 * MIN;
    return finish(msg.id, { status: "received", attempts, reason: message, dueAt: new Date(Date.now() + wait) });
  }
  return finish(msg.id, { status: "failed", attempts, reason: message });
}

/** Sends the reply and records it. `ambiguous` network failures are never retried: it may have gone out. */
async function send(box: MailboxRow, settings: MailSettings, msg: MessageRow, body: string, by: "auto" | "user", token: string, extra: Partial<typeof emailMessages.$inferInsert> = {}) {
  try {
    const sent = await sendReply(token, {
      to: msg.fromEmail,
      cc: settings.ccEmail || null,
      subject: replySubject(msg.subject),
      body,
      inReplyTo: msg.messageIdHeader,
      references: msg.referencesHeader,
      threadId: msg.threadId,
      auto: by === "auto",
    });
    await finish(msg.id, { ...extra, status: "replied", replyBody: body, replyExternalId: sent.id, repliedAt: new Date(), repliedBy: by, draftBody: null, reason: null });
  } catch (err) {
    if (err instanceof PlatformError && err.kind === "ambiguous") {
      return finish(msg.id, { ...extra, status: "failed", reason: "Gmail didn't confirm the reply. Check your Sent folder before replying again.", draftBody: body });
    }
    if (err instanceof PlatformError && (err.kind === "permission" || err.kind === "validation")) {
      await finish(msg.id, { ...extra, status: "draft", draftBody: body, reason: `Couldn't send automatically: ${err.message}`.slice(0, 300) });
      if (by === "user") throw new AppError(422, "mail_send_failed", err.message);
      return;
    }
    if (by === "user") {
      await finish(msg.id, { status: "draft" });
      throw err instanceof PlatformError ? new AppError(err.kind === "auth" ? 409 : err.kind === "rate_limit" ? 429 : 422, `platform_${err.kind}`, err.message) : err;
    }
    throw err;
  }
}

/** Processes due mail for one mailbox (business hours, delays and limits apply). */
export async function processMailbox(box: MailboxRow, limit = 10): Promise<{ handled: number }> {
  const settings = settingsOf(box);
  if (box.status !== "connected" || !settings.enabled) return { handled: 0 };

  // Anything stuck mid-send for 10+ minutes may or may not have gone out: never resend it automatically.
  await db
    .update(emailMessages)
    .set({ status: "failed", reason: "Interrupted while sending. Check your Sent folder before replying again." })
    .where(and(eq(emailMessages.mailboxId, box.id), eq(emailMessages.status, "processing"), lt(emailMessages.updatedAt, new Date(Date.now() - STALE_PROCESSING_MS))));

  if (!withinBusinessHours(settings.businessHours, new Date())) return { handled: 0 };
  const due = await db
    .select({ id: emailMessages.id })
    .from(emailMessages)
    .where(and(eq(emailMessages.mailboxId, box.id), eq(emailMessages.status, "received"), lte(emailMessages.dueAt, new Date()), gte(emailMessages.occurredAt, box.listenFrom)))
    .orderBy(emailMessages.occurredAt)
    .limit(limit);
  if (!due.length) return { handled: 0 };
  const token = await validToken(box);
  let handled = 0;
  for (const { id } of due) {
    const msg = await claim(id, ["received"]);
    if (!msg) continue; // another run took it
    await handleMessage(box, settings, msg, token);
    handled++;
  }
  return { handled };
}

/** Sync + answer for one mailbox, recording failures on it. */
export async function runMailbox(box: MailboxRow) {
  try {
    const synced = await syncMailbox(box);
    const fresh = (await db.select().from(mailboxes).where(eq(mailboxes.id, box.id)))[0] ?? box;
    const { handled } = await processMailbox(fresh);
    return { synced, handled };
  } catch (err) {
    const message = err instanceof PlatformError || err instanceof AppError ? err.message : "Mail sync failed.";
    logger.warn({ err, mailboxId: box.id }, "mailbox run failed");
    await db.update(mailboxes).set({ lastError: message.slice(0, 300), lastSyncedAt: new Date() }).where(and(eq(mailboxes.id, box.id), eq(mailboxes.status, "connected")));
    return { synced: 0, handled: 0, error: message };
  }
}

/** Scheduler entry: every connected mailbox with auto-reply on, each claimed so overlapping runs don't repeat it. */
export async function runMailAutoReply(limit = 20) {
  if (!gmailConfigured()) return { mailboxes: 0, synced: 0, handled: 0 };
  const stale = new Date(Date.now() - 90_000);
  const candidates = await db
    .select({ id: mailboxes.id })
    .from(mailboxes)
    .where(and(eq(mailboxes.status, "connected"), sql`${mailboxes.settings}->>'enabled' = 'true'`, or(isNull(mailboxes.lastSyncedAt), lt(mailboxes.lastSyncedAt, stale))))
    .limit(limit);
  let synced = 0;
  let handled = 0;
  let ran = 0;
  for (const { id } of candidates) {
    const [box] = await db
      .update(mailboxes)
      .set({ lastSyncedAt: new Date() })
      .where(and(eq(mailboxes.id, id), or(isNull(mailboxes.lastSyncedAt), lt(mailboxes.lastSyncedAt, stale))))
      .returning();
    if (!box) continue;
    ran++;
    const r = await runMailbox(box);
    synced += r.synced;
    handled += r.handled;
  }
  return { mailboxes: ran, synced, handled };
}

/** "Check now" button. */
export async function syncNow(ctx: Ctx, id: string) {
  const box = await loadMailbox(ctx.workspaceId, id);
  if (box.status === "needs_reconnect") throw conflict("Reconnect the mailbox first.");
  if (!settingsOf(box).enabled) throw badRequest("Turn on auto-reply first. Until then nothing is read.");
  const r = await runMailbox(box);
  if (r.error) throw new AppError(422, "mail_sync_failed", r.error);
  return r;
}

/* ───────────────────────────── Messages (UI) ───────────────────────────── */

export const messagesQuery = z.object({
  mailboxId: z.string().uuid().optional(),
  status: z.enum(["open", "draft", "replied", "skipped", "failed", "all"]).default("open"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(25),
});

const view = (m: MessageRow): MailMessageView => ({
  id: m.id,
  mailboxId: m.mailboxId,
  fromEmail: m.fromEmail,
  fromName: m.fromName,
  subject: m.subject,
  bodyText: m.bodyText,
  status: m.status as MailMessageStatus,
  reason: m.reason,
  category: m.category,
  sentiment: m.sentiment,
  draftBody: m.draftBody,
  replyBody: m.replyBody,
  repliedAt: iso(m.repliedAt),
  repliedBy: m.repliedBy,
  occurredAt: m.occurredAt.toISOString(),
});

export async function listMessages(workspaceId: string, q: z.infer<typeof messagesQuery>) {
  const statusCond =
    q.status === "open" ? inArray(emailMessages.status, ["draft", "failed", "received", "processing"]) : q.status === "all" ? undefined : eq(emailMessages.status, q.status);
  const where = and(eq(emailMessages.workspaceId, workspaceId), q.mailboxId ? eq(emailMessages.mailboxId, q.mailboxId) : undefined, statusCond, sql`${emailMessages.status} <> 'ignored'`);
  const [rows, [total]] = await Promise.all([
    db.select().from(emailMessages).where(where).orderBy(desc(emailMessages.occurredAt)).limit(q.pageSize).offset((q.page - 1) * q.pageSize),
    db.select({ n: count() }).from(emailMessages).where(where),
  ]);
  return { items: rows.map(view), total: total?.n ?? 0, page: q.page, pageSize: q.pageSize };
}

async function loadMessage(workspaceId: string, id: string) {
  const [row] = await db
    .select({ msg: emailMessages, box: mailboxes })
    .from(emailMessages)
    .innerJoin(mailboxes, eq(mailboxes.id, emailMessages.mailboxId))
    .where(and(eq(emailMessages.id, id), eq(emailMessages.workspaceId, workspaceId)));
  if (!row) throw notFound("Email");
  return row;
}

/** Approve (and optionally edit) a prepared reply: sent right away as a human-approved reply. */
export async function approveMessage(ctx: Ctx, id: string, body?: string) {
  const { msg: current, box } = await loadMessage(ctx.workspaceId, id);
  if (!["draft", "failed", "skipped", "received"].includes(current.status)) throw conflict("This email was already handled.");
  if (box.status !== "connected") throw conflict("Reconnect or resume the mailbox before sending.");
  const text = (body ?? current.draftBody ?? "").trim();
  if (!text) throw badRequest("Write the reply first.");
  if (text.length > 10_000) throw badRequest("That reply is too long.");
  const msg = await claim(id, ["draft", "failed", "skipped", "received"]);
  if (!msg) throw conflict("This email was already handled.");
  const token = await validToken(box).catch(async (err) => {
    await finish(id, { status: current.status });
    throw err instanceof PlatformError ? new AppError(409, `platform_${err.kind}`, err.message) : err;
  });
  await send(box, settingsOf(box), msg, text, "user", token);
  await audit({ workspaceId: ctx.workspaceId, actorUserId: ctx.userId, action: "mail.reply_sent", targetType: "email_message", targetId: id, req: ctx.req });
}

export async function dismissMessage(ctx: Ctx, id: string) {
  await loadMessage(ctx.workspaceId, id);
  const [row] = await db
    .update(emailMessages)
    .set({ status: "ignored", reason: "Dismissed." })
    .where(and(eq(emailMessages.id, id), inArray(emailMessages.status, ["draft", "failed", "skipped", "received"])))
    .returning({ id: emailMessages.id });
  if (!row) throw conflict("This email was already handled.");
}

/** Write a fresh draft (for skipped, failed or held emails). Nothing is sent. */
export async function regenerateDraft(ctx: Ctx, id: string) {
  const { msg, box } = await loadMessage(ctx.workspaceId, id);
  if (!["draft", "failed", "skipped", "received"].includes(msg.status)) throw conflict("This email was already handled.");
  const settings = settingsOf(box);
  const ai = await draftEmailReply(
    { workspaceId: ctx.workspaceId, userId: ctx.userId, correlationId: ctx.correlationId ?? `mail-${id}` },
    { settings, mailboxEmail: box.email, fromName: msg.fromName, subject: msg.subject, body: msg.bodyText, voice: await voiceFor(box, settings) },
  );
  if (!ai.reply.trim()) throw new AppError(422, "mail_draft_empty", ai.reason || "The AI didn't write a reply for this email.");
  const body = composeReply(settings, { fromName: msg.fromName, body: ai.reply });
  await finish(id, { status: "draft", draftBody: body, category: ai.category, sentiment: ai.sentiment, reason: ai.needsHuman ? "The AI wasn't sure it could answer from your business info." : null });
  return { draftBody: body };
}

/* ───────────────────────────── Preview ───────────────────────────── */

export const previewInput = z.object({
  settings: mailSettingsPatchSchema.optional(),
  email: z.object({
    fromName: z.string().trim().max(120).default("Alex Morgan"),
    fromEmail: z.string().trim().email().max(200).default("alex@example.com"),
    subject: z.string().trim().min(1).max(300),
    body: z.string().trim().min(3).max(6000),
  }),
});

/**
 * Shows what auto-reply would do with a sample email under the (possibly unsaved) settings,
 * without sending anything or touching the mailbox. Used by the "Test it" panel.
 */
export async function previewReply(ctx: Ctx, id: string, input: z.infer<typeof previewInput>) {
  const box = await loadMailbox(ctx.workspaceId, id);
  const current = settingsOf(box);
  const { businessHours, ...rest } = input.settings ?? {};
  const settings = mailSettingsSchema.parse({ ...current, ...rest, businessHours: { ...current.businessHours, ...(businessHours ?? {}) } });
  const e = input.email;
  const decision = decide(settings, { from: { email: e.fromEmail.toLowerCase(), name: e.fromName }, subject: e.subject, text: e.body }, { now: new Date(), sentToday: 0, sentToSenderToday: 0, threadAnswered: false });
  if (decision.action === "skip") return { outcome: "skip" as const, note: decision.reason, reply: null, category: null, sentiment: null };
  const ai = await draftEmailReply(
    { workspaceId: ctx.workspaceId, userId: ctx.userId, correlationId: ctx.correlationId ?? `mail-preview-${id}` },
    { settings, mailboxEmail: box.email, fromName: e.fromName, subject: e.subject, body: e.body, voice: await voiceFor(box, settings) },
  );
  const reply = ai.reply.trim() ? composeReply(settings, { fromName: e.fromName, body: ai.reply }) : null;
  const skipAi = !ai.shouldReply || ai.category === "spam" || ai.category === "automated" || ai.sentiment === "spam" || ai.sentiment === "abusive";
  const review = decision.action === "answer" && decision.forceReview ? decision.forceReview : ai.needsHuman ? "The AI isn't sure it can answer from your business info." : settings.skipNegative && ai.sentiment === "negative" ? "The sender sounds upset." : settings.mode === "draft" ? "Your mode is “approve first”." : null;
  return {
    outcome: skipAi ? ("skip" as const) : review ? ("approve" as const) : ("send" as const),
    note: skipAi ? ai.reason || "The AI wouldn't answer this one." : (review ?? "It would be sent automatically."),
    reply: skipAi ? null : reply,
    category: ai.category,
    sentiment: ai.sentiment,
  };
}
