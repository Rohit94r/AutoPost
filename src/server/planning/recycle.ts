import "server-only";
import { and, count, desc, eq, isNull, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { audit } from "@/server/audit";
import { duplicateContent } from "@/server/content/service";
import { db } from "@/server/db";
import { contentItems, postingSlots, publishingJobs, recycleRules, recycleRuns, socialAccounts } from "@/server/db/schema";
import { notFound } from "@/server/errors";
import { logger } from "@/server/logger";
import { createPublishingJobs } from "@/server/publishing/service";

export const recycleInput = z.object({
  name: z.string().trim().min(1).max(100),
  socialAccountId: z.string().uuid(),
  minAgeDays: z.number().int().min(14).max(730).default(60),
  maxRepeats: z.number().int().min(1).max(10).default(2),
  tag: z.string().trim().toLowerCase().max(40).nullish(),
});
export const recyclePatch = z.object({ active: z.boolean().optional(), name: z.string().trim().min(1).max(100).optional(), minAgeDays: z.number().int().min(14).max(730).optional(), maxRepeats: z.number().int().min(1).max(10).optional() });

export const listRules = (workspaceId: string) => db.select().from(recycleRules).where(eq(recycleRules.workspaceId, workspaceId)).orderBy(desc(recycleRules.createdAt));

export async function createRule(ctx: { workspaceId: string; userId: string }, input: z.infer<typeof recycleInput>) {
  const [acc] = await db.select({ id: socialAccounts.id }).from(socialAccounts).where(and(eq(socialAccounts.id, input.socialAccountId), eq(socialAccounts.workspaceId, ctx.workspaceId)));
  if (!acc) throw notFound("Account");
  const [row] = await db.insert(recycleRules).values({ workspaceId: ctx.workspaceId, createdBy: ctx.userId, name: input.name, socialAccountId: input.socialAccountId, minAgeDays: input.minAgeDays, maxRepeats: input.maxRepeats, tag: input.tag || null }).returning();
  await audit({ workspaceId: ctx.workspaceId, actorUserId: ctx.userId, action: "recycle.rule_created", targetType: "recycle_rule", targetId: row!.id });
  return row!;
}

export async function updateRule(ctx: { workspaceId: string; userId: string }, id: string, patch: z.infer<typeof recyclePatch>) {
  const [row] = await db.update(recycleRules).set(patch).where(and(eq(recycleRules.id, id), eq(recycleRules.workspaceId, ctx.workspaceId))).returning();
  if (!row) throw notFound("Rule");
  await audit({ workspaceId: ctx.workspaceId, actorUserId: ctx.userId, action: "recycle.rule_updated", targetType: "recycle_rule", targetId: id, metadata: patch });
  return row;
}

export async function deleteRule(ctx: { workspaceId: string; userId: string }, id: string) {
  const res = await db.delete(recycleRules).where(and(eq(recycleRules.id, id), eq(recycleRules.workspaceId, ctx.workspaceId))).returning({ id: recycleRules.id });
  if (!res.length) throw notFound("Rule");
  await audit({ workspaceId: ctx.workspaceId, actorUserId: ctx.userId, action: "recycle.rule_deleted", targetType: "recycle_rule", targetId: id });
}

/**
 * Re-queue at most ONE eligible post per rule per run: successfully published on the rule's account
 * at least `minAgeDays` ago, repeated fewer than `maxRepeats` times (and not within minAge of its last
 * repeat), not archived. The copy lands in the next free slot; if the account has no slots, nothing is
 * created. Runs only for rules the user created (explicit opt-in) and are active.
 */
export async function runRule(rule: typeof recycleRules.$inferSelect, now = new Date()) {
  const cutoff = new Date(now.getTime() - rule.minAgeDays * 86400_000);
  // Without posting slots there is nowhere to put the copy; don't create orphan drafts.
  const [slot] = await db.select({ id: postingSlots.id }).from(postingSlots).where(and(eq(postingSlots.socialAccountId, rule.socialAccountId), eq(postingSlots.active, true))).limit(1);
  if (!slot) return { recycled: 0 };
  const candidates = await db
    .select({ contentId: publishingJobs.contentId, publishedAt: sql<Date>`max(${publishingJobs.completedAt})`.as("published_at") })
    .from(publishingJobs)
    .innerJoin(contentItems, eq(contentItems.id, publishingJobs.contentId))
    .where(
      and(
        eq(publishingJobs.workspaceId, rule.workspaceId),
        eq(publishingJobs.socialAccountId, rule.socialAccountId),
        eq(publishingJobs.status, "published"),
        isNull(contentItems.archivedAt),
        eq(contentItems.isTemplate, false),
        ...(rule.tag ? [sql`${rule.tag} = any(${contentItems.tags})`] : []),
      ),
    )
    .groupBy(publishingJobs.contentId)
    .having(lte(sql`max(${publishingJobs.completedAt})`, cutoff))
    .orderBy(sql`max(${publishingJobs.completedAt}) asc`)
    .limit(25);
  for (const c of candidates) {
    const [{ n } = { n: 0 }] = await db.select({ n: count() }).from(recycleRuns).where(and(eq(recycleRuns.sourceContentId, c.contentId), eq(recycleRuns.ruleId, rule.id)));
    if (n >= rule.maxRepeats) continue;
    const [last] = await db.select({ at: recycleRuns.createdAt }).from(recycleRuns).where(eq(recycleRuns.sourceContentId, c.contentId)).orderBy(desc(recycleRuns.createdAt)).limit(1);
    if (last && last.at > cutoff) continue;
    const userId = rule.createdBy;
    if (!userId) return { recycled: 0 };
    try {
      const copy = await duplicateContent({ workspaceId: rule.workspaceId, userId }, c.contentId);
      await db.update(contentItems).set({ title: copy.title.replace(/ \(copy\)$/, " (recycled)"), tags: sql`array_append(${contentItems.tags}, 'recycled')` }).where(eq(contentItems.id, copy.id));
      // Record the repeat first: even if scheduling is blocked (approval, quota, no slots) the copy
      // stays as a draft for the user and the same post is never copied again.
      await db.insert(recycleRuns).values({ ruleId: rule.id, workspaceId: rule.workspaceId, sourceContentId: c.contentId, newContentId: copy.id });
      await db.update(recycleRules).set({ lastRunAt: now }).where(eq(recycleRules.id, rule.id));
      await createPublishingJobs({ workspaceId: rule.workspaceId, userId, correlationId: `recycle-${rule.id}` }, { contentId: copy.id, targets: [{ socialAccountId: rule.socialAccountId }], mode: "next_slot", timezone: "UTC" }, now);
      await audit({ workspaceId: rule.workspaceId, actorUserId: userId, action: "recycle.requeued", targetType: "content", targetId: copy.id, metadata: { ruleId: rule.id, source: c.contentId } });
      return { recycled: 1, contentId: copy.id };
    } catch (err) {
      // e.g. no slots, quota, approval required: leave the copy for the user, try again next run.
      logger.info({ err, ruleId: rule.id }, "recycle copy left as draft");
      return { recycled: 0 };
    }
  }
  return { recycled: 0 };
}

export async function runDueRecycling(now = new Date()) {
  const rules = await db.select().from(recycleRules).where(eq(recycleRules.active, true));
  let recycled = 0;
  for (const r of rules) {
    // At most one repeat per rule per day.
    if (r.lastRunAt && now.getTime() - r.lastRunAt.getTime() < 86400_000) continue;
    recycled += (await runRule(r, now).catch(() => ({ recycled: 0 }))).recycled;
  }
  return { rules: rules.length, recycled };
}
