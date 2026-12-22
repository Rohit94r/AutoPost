import "server-only";
import { desc, eq, gte, inArray, sql } from "drizzle-orm";
import { getRegistry } from "@/server/ai/registry";
import { db } from "@/server/db";
import { aiGenerations, contactMessages, publishingJobs, users, workspaces } from "@/server/db/schema";
import { env, integrationStatus } from "@/server/env";
import { audit } from "@/server/audit";
import { forbidden, notFound } from "@/server/errors";
import { isSafeToRetry } from "@/server/publishing/retry";
import { retryJob } from "@/server/publishing/service";
import { queueCounts } from "@/server/queue";

export function isAdmin(email: string | null | undefined) {
  return Boolean(email && env().ADMIN_EMAILS.includes(email.toLowerCase()));
}

export function assertAdmin(email: string | null | undefined) {
  if (!isAdmin(email)) throw forbidden("Admin access required");
}

/** Operational overview across all tenants (admins only; no content or tokens exposed). */
export async function adminOverview() {
  const since = new Date(Date.now() - 24 * 3600_000);
  const [userCount, wsCount, jobStatus, recentFailures, aiStats, queues, inbox] = await Promise.all([
    db.select({ n: sql<number>`count(*)::int` }).from(users),
    db.select({ n: sql<number>`count(*)::int` }).from(workspaces),
    db.select({ status: publishingJobs.status, n: sql<number>`count(*)::int` }).from(publishingJobs).groupBy(publishingJobs.status),
    db
      .select({ id: publishingJobs.id, workspaceId: publishingJobs.workspaceId, status: publishingJobs.status, attempts: publishingJobs.attemptCount, platform: publishingJobs.platform, code: publishingJobs.lastErrorCode, message: publishingJobs.lastErrorMessage, updatedAt: publishingJobs.updatedAt, correlationId: publishingJobs.correlationId })
      .from(publishingJobs)
      .where(inArray(publishingJobs.status, ["failed", "needs_reconnection"]))
      .orderBy(desc(publishingJobs.updatedAt))
      .limit(20),
    db
      .select({ provider: aiGenerations.provider, status: aiGenerations.status, n: sql<number>`count(*)::int`, avgLatency: sql<number>`coalesce(avg(${aiGenerations.latencyMs}),0)::int` })
      .from(aiGenerations)
      .where(gte(aiGenerations.createdAt, since))
      .groupBy(aiGenerations.provider, aiGenerations.status),
    queueCounts().catch(() => null),
    db.select({ id: contactMessages.id, kind: contactMessages.kind, email: contactMessages.email, message: contactMessages.message, createdAt: contactMessages.createdAt }).from(contactMessages).orderBy(desc(contactMessages.createdAt)).limit(15),
  ]);
  return {
    users: userCount[0]?.n ?? 0,
    workspaces: wsCount[0]?.n ?? 0,
    jobs: jobStatus,
    recentFailures: recentFailures.map((f) => ({ ...f, safeToRetry: isSafeToRetry(f.code) })),
    contactInbox: inbox,
    ai24h: aiStats,
    queues,
    integrations: integrationStatus(),
    ai: getRegistry().status(),
  };
}

/**
 * Dead-letter requeue: re-queues one failed destination across tenants. Same safety rules as the
 * owner's retry (ambiguous failures need an explicit "I checked the platform" confirmation) and
 * every call is audited with the acting admin.
 */
export async function adminRequeueJob(admin: { id: string; email: string }, jobId: string, confirmNotPublished: boolean, correlationId: string) {
  assertAdmin(admin.email);
  const [job] = await db.select({ workspaceId: publishingJobs.workspaceId }).from(publishingJobs).where(eq(publishingJobs.id, jobId));
  if (!job) throw notFound("Job");
  const result = await retryJob({ workspaceId: job.workspaceId, userId: admin.id, correlationId }, jobId, { confirmNotPublished });
  await audit({ workspaceId: job.workspaceId, actorUserId: admin.id, action: "admin.job_requeued", targetType: "publishing_job", targetId: jobId, metadata: { confirmed: confirmNotPublished }, correlationId });
  return result;
}
