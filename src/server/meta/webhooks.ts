import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { and, eq, ne } from "drizzle-orm";
import { db } from "@/server/db";
import { publishedPosts, socialAccounts } from "@/server/db/schema";
import { storeEngagement } from "@/server/engagement/service";
import { env } from "@/server/env";
import { logger } from "@/server/logger";
import { deliverForComments, deliverForMessages, fillContactHandles, recordMessages, type InboundMessage } from "@/server/messaging/service";
import { toDate } from "@/server/platforms/base";
import type { EngagementInput } from "@/server/platforms/types";

/**
 * Instagram webhooks (Instagram API with Instagram Login): comments and messages arrive in real
 * time instead of waiting for the next sync. Meta signs each delivery with the app secret in
 * X-Hub-Signature-256; we accept any of the configured Meta secrets because the Instagram product
 * and the Meta app each show one.
 */
export function webhookSecrets() {
  const e = env();
  return [...new Set([e.META_APP_SECRET, e.INSTAGRAM_APP_SECRET, e.FACEBOOK_APP_SECRET].filter((s): s is string => Boolean(s)))];
}

export function verifyHubSignature(rawBody: string, header: string | null, secrets: string[]) {
  if (!header?.startsWith("sha256=") || !secrets.length) return false;
  const given = Buffer.from(header.slice(7), "hex");
  return secrets.some((secret) => {
    const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest();
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}

interface CommentValue {
  id?: string;
  text?: string;
  parent_id?: string;
  from?: { id?: string; username?: string; self_ig_scoped_id?: string };
  media?: { id?: string; media_product_type?: string };
}

interface MessagingEvent {
  sender?: { id?: string };
  recipient?: { id?: string };
  timestamp?: number;
  message?: { mid?: string; text?: string; is_echo?: boolean; is_deleted?: boolean; is_unsupported?: boolean; attachments?: { type?: string }[] };
}

interface WebhookPayload {
  object?: string;
  entry?: { id?: string | number; time?: number; changes?: { field?: string; value?: CommentValue }[]; messaging?: MessagingEvent[] }[];
}

type Task = () => Promise<unknown>;

/**
 * Store what the webhook carries (fast, database only) and return the slower follow-up work:
 * DM deliveries for keyword comments and messages. The caller runs the tasks after responding.
 */
export async function ingestInstagramWebhook(raw: unknown): Promise<{ comments: number; messages: number; tasks: Task[] }> {
  const payload = raw as WebhookPayload;
  const tasks: Task[] = [];
  let comments = 0;
  let messages = 0;
  if (payload.object !== "instagram" || !Array.isArray(payload.entry)) return { comments, messages, tasks };

  for (const entry of payload.entry) {
    const igId = entry.id !== undefined ? String(entry.id) : "";
    if (!igId) continue;
    // The same Instagram account can be connected in more than one workspace.
    const accounts = await db
      .select()
      .from(socialAccounts)
      .where(and(eq(socialAccounts.platform, "instagram"), eq(socialAccounts.externalAccountId, igId), ne(socialAccounts.status, "disconnected")));
    if (!accounts.length) continue;

    for (const change of entry.changes ?? []) {
      if (change.field !== "comments" && change.field !== "live_comments") continue;
      const v = change.value ?? {};
      if (!v.id || !v.media?.id) continue;
      for (const account of accounts) {
        const author = v.from?.username ?? null;
        const item: EngagementInput = {
          externalId: v.id,
          kind: v.parent_id ? "reply" : "comment",
          postExternalId: v.media.id,
          parentExternalId: v.parent_id ?? v.media.id,
          authorName: author,
          authorHandle: author,
          authorExternalId: v.from?.id ?? null,
          text: v.text ?? "",
          permalink: null,
          occurredAt: entry.time ? toDate(entry.time) : new Date(),
          replyTarget: { topCommentId: v.parent_id ?? v.id },
          isOwn: v.from?.id === igId || Boolean(author && account.username && author === account.username),
        };
        const [post] = await db
          .select({ id: publishedPosts.id })
          .from(publishedPosts)
          .where(and(eq(publishedPosts.socialAccountId, account.id), eq(publishedPosts.externalPostId, v.media.id)));
        const inserted = await storeEngagement(account, [item], post?.id ?? null);
        comments += inserted.length;
        if (inserted.length) tasks.push(() => deliverForComments(account, inserted));
      }
    }

    const inbound: InboundMessage[] = [];
    for (const ev of entry.messaging ?? []) {
      const m = ev.message;
      if (!m?.mid || m.is_deleted) continue;
      const echo = Boolean(m.is_echo) || ev.sender?.id === igId;
      const contact = echo ? ev.recipient?.id : ev.sender?.id;
      if (!contact) continue;
      const text = m.text ?? (m.attachments?.length ? `[${m.attachments[0]?.type ?? "attachment"}]` : m.is_unsupported ? "[unsupported message]" : "");
      inbound.push({ externalId: m.mid, contactExternalId: contact, text, occurredAt: ev.timestamp ? toDate(ev.timestamp) : new Date(), echo });
    }
    if (inbound.length) {
      for (const account of accounts) {
        const rows = await recordMessages(account, inbound);
        messages += rows.length;
        const fresh = rows.filter((r) => r.direction === "in");
        if (fresh.length) tasks.push(async () => deliverForMessages(account, await fillContactHandles(account, fresh)));
      }
    }
  }
  return { comments, messages, tasks };
}

/** Run the follow-up work, one task at a time; one failure never stops the rest. */
export async function runWebhookTasks(tasks: Task[]) {
  for (const t of tasks) {
    try {
      await t();
    } catch (err) {
      logger.warn({ err }, "instagram webhook task failed");
    }
  }
}
