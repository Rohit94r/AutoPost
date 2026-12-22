import "server-only";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { db, type DbOrTx } from "@/server/db";
import { notifications, users, workspaceMembers } from "@/server/db/schema";
import { env } from "@/server/env";
import { emailConfigured, sendMail } from "@/server/mailer";
import { logger } from "@/server/logger";

export type NotificationType =
  | "publish_succeeded"
  | "publish_failed"
  | "publish_partial"
  | "account_expiring"
  | "account_reconnect"
  | "schedule_reminder"
  | "ai_failed"
  | "document_ready"
  | "document_failed"
  | "engagement_new";

/** Only things that need attention leave the app by email; everything else stays in-app. */
const EMAIL_TYPES = new Set<NotificationType>(["publish_failed", "publish_partial", "account_reconnect", "account_expiring"]);

async function emailRecipients(userIds: string[], input: NotifyInput, conn: DbOrTx) {
  const rows = await conn.select({ email: users.email }).from(users).where(and(inArray(users.id, userIds), eq(users.emailNotifications, true)));
  const link = input.link ? new URL(input.link, env().APP_BASE_URL).toString() : env().APP_BASE_URL;
  for (const r of rows) {
    await sendMail({
      to: r.email,
      subject: `FLOWT: ${input.title}`,
      text: `${input.title}\n\n${input.body ?? ""}\n\nOpen FLOWT: ${link}\n\nYou can turn these emails off in Settings → Account & security.`,
      html: `<div style="font-family:system-ui,sans-serif;max-width:520px;margin:auto;padding:24px"><h2 style="margin:0 0 12px">${esc(input.title)}</h2><p>${esc(input.body ?? "")}</p><p><a href="${link}">Open FLOWT</a></p><p style="color:#666;font-size:13px">Turn these emails off in Settings → Account &amp; security.</p></div>`,
    }).catch((err) => logger.warn({ err }, "notification email failed"));
  }
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export interface NotifyInput {
  workspaceId: string;
  /** Specific recipient; when omitted every workspace member (editor+) is notified. */
  userId?: string;
  type: NotificationType;
  severity?: "info" | "success" | "warning" | "error";
  title: string;
  body?: string;
  link?: string;
  /** Prevents duplicates (e.g. one "expiring" notice per account per day). */
  dedupeKey?: string;
}

export async function notify(input: NotifyInput, conn: DbOrTx = db) {
  try {
    const recipients = input.userId
      ? [input.userId]
      : (
          await conn
            .select({ userId: workspaceMembers.userId, role: workspaceMembers.role })
            .from(workspaceMembers)
            .where(eq(workspaceMembers.workspaceId, input.workspaceId))
        )
          .filter((m) => m.role !== "viewer")
          .map((m) => m.userId);
    if (!recipients.length) return;
    const inserted = await conn
      .insert(notifications)
      .values(
        recipients.map((userId) => ({
          workspaceId: input.workspaceId,
          userId,
          type: input.type,
          severity: input.severity ?? "info",
          title: input.title,
          body: input.body,
          link: input.link,
          dedupeKey: input.dedupeKey ?? null,
        })),
      )
      .onConflictDoNothing()
      .returning({ userId: notifications.userId });
    if (EMAIL_TYPES.has(input.type) && emailConfigured() && inserted.length) await emailRecipients(inserted.map((r) => r.userId), input, conn);
  } catch (err) {
    logger.error({ err, type: input.type }, "failed to create notification");
  }
}

export async function listNotifications(userId: string, workspaceId: string, limit = 30) {
  return db
    .select()
    .from(notifications)
    .where(and(eq(notifications.userId, userId), eq(notifications.workspaceId, workspaceId)))
    .orderBy(desc(notifications.createdAt))
    .limit(limit);
}

export async function markAllRead(userId: string, workspaceId: string) {
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.userId, userId), eq(notifications.workspaceId, workspaceId), isNull(notifications.readAt)));
}
