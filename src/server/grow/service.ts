import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { OutlierRow, ProfileInput } from "@/lib/craft";
import { PLATFORMS } from "@/lib/platforms";
import { rankOutliers } from "@/server/craft/outliers";
import { scoreProfile } from "@/server/craft/rubric";
import { db } from "@/server/db";
import { profileAudits, socialAccounts, swipeItems } from "@/server/db/schema";
import { badRequest, notFound } from "@/server/errors";
import { getAccessToken } from "@/server/oauth/service";
import { getAdapter } from "@/server/platforms/registry";
import type { AccountStats } from "@/server/platforms/types";

type AccountRow = typeof socialAccounts.$inferSelect;
const accountRef = (a: AccountRow) => ({ externalAccountId: a.externalAccountId, accountType: a.accountType, username: a.username, metadata: a.metadata });

/* ─────────────────────────── Swipe file (ig-viral) ─────────────────────────── */

export const swipeInput = z.object({
  platform: z.enum(PLATFORMS).default("instagram"),
  account: z.string().trim().min(1).max(120),
  followers: z.number().int().min(0).max(2_000_000_000).nullish(),
  medianViews: z.number().int().min(0).max(2_000_000_000).nullish(),
  views: z.number().int().min(0).max(2_000_000_000),
  hook: z.string().trim().min(1).max(500),
  url: z.string().url().max(500).nullish(),
  notes: z.string().max(1000).nullish(),
});

export type SwipeInput = z.infer<typeof swipeInput>;

const asOutlierRow = (r: typeof swipeItems.$inferSelect): OutlierRow => ({
  account: r.account,
  followers: r.followers,
  median: r.medianViews,
  views: r.views,
  hook: r.hook,
  url: r.url,
});

export async function swipeReport(workspaceId: string) {
  const rows = await db.select().from(swipeItems).where(eq(swipeItems.workspaceId, workspaceId)).orderBy(desc(swipeItems.capturedAt));
  return { items: rows, report: rankOutliers(rows.map(asOutlierRow)) };
}

export async function addSwipeItems(ctx: { workspaceId: string; userId: string }, input: SwipeInput[]) {
  if (!input.length) throw badRequest("Add at least one reel.");
  const report = rankOutliers(input.map((r) => ({ account: r.account, followers: r.followers ?? null, median: r.medianViews ?? null, views: r.views, hook: r.hook, url: r.url ?? null })));
  const byHook = new Map(report.reels.map((r) => [r.hook, r]));

  await db.insert(swipeItems).values(
    input.map((r) => {
      const ranked = byHook.get(r.hook);
      return {
        workspaceId: ctx.workspaceId,
        createdBy: ctx.userId,
        platform: r.platform,
        account: r.account,
        followers: r.followers ?? null,
        medianViews: r.medianViews ?? null,
        views: r.views,
        hook: r.hook,
        url: r.url ?? null,
        notes: r.notes ?? null,
        formulaId: ranked?.formulaId ?? null,
        formula: ranked?.formula ?? null,
        outlier: ranked?.outlier ?? null,
      };
    }),
  );
  return swipeReport(ctx.workspaceId);
}

export async function deleteSwipeItem(workspaceId: string, id: string) {
  const deleted = await db.delete(swipeItems).where(and(eq(swipeItems.workspaceId, workspaceId), eq(swipeItems.id, id))).returning({ id: swipeItems.id });
  if (!deleted.length) throw notFound("Swipe item");
}

/* ─────────────────────────── Profile audit (ig-profile) ─────────────────────────── */

export const profileAuditInput = z.object({
  socialAccountId: z.string().uuid().nullish(),
  platform: z.enum(PLATFORMS).default("instagram"),
  handle: z.string().max(120).nullish(),
  name: z.string().max(120).nullish(),
  biography: z.string().max(500).nullish(),
  website: z.string().max(500).nullish(),
  followers: z.number().int().min(0).nullish(),
  mediaCount: z.number().int().min(0).nullish(),
  pinnedCount: z.number().int().min(0).max(12).nullish(),
  highlights: z.array(z.string().max(60)).max(20).default([]),
  category: z.string().max(120).nullish(),
  contactEnabled: z.boolean().nullish(),
  hasProfilePhoto: z.boolean().nullish(),
  coversLegible: z.boolean().nullish(),
  /** Pull followers / media count / last post date from the connected account. */
  refresh: z.boolean().default(false),
});

export type ProfileAuditInput = z.infer<typeof profileAuditInput>;

async function liveProfile(workspaceId: string, socialAccountId: string): Promise<{ input: Partial<ProfileInput>; account: AccountRow }> {
  const [account] = await db
    .select()
    .from(socialAccounts)
    .where(and(eq(socialAccounts.workspaceId, workspaceId), eq(socialAccounts.id, socialAccountId)));
  if (!account) throw notFound("Connected account");
  const adapter = getAdapter(account.platform);
  const accessToken = await getAccessToken(account);
  const ref = accountRef(account);

  const [stats, posts] = await Promise.all([
    adapter.fetchAccountStats ? adapter.fetchAccountStats({ accessToken, account: ref }).catch(() => ({}) as AccountStats) : Promise.resolve({} as AccountStats),
    adapter.fetchRecentPosts ? adapter.fetchRecentPosts({ accessToken, account: ref, limit: 12 }).catch(() => []) : Promise.resolve([]),
  ]);

  const lastPostAt = posts.length ? new Date(Math.max(...posts.map((p) => p.publishedAt.getTime()))).toISOString() : null;
  return {
    account,
    input: {
      followers: stats.followers ?? null,
      mediaCount: stats.posts ?? null,
      lastPostAt,
      hasProfilePhoto: Boolean(account.avatarUrl),
      handle: account.username ?? null,
      name: account.displayName ?? null,
    },
  };
}

export async function auditProfile(ctx: { workspaceId: string; userId: string }, input: ProfileAuditInput) {
  let base: Partial<ProfileInput> = {};
  let accountId: string | null = input.socialAccountId ?? null;

  if (accountId && (input.refresh || input.followers == null)) {
    const live = await liveProfile(ctx.workspaceId, accountId);
    base = live.input;
    accountId = live.account.id;
  }

  const profile: ProfileInput = {
    handle: input.handle ?? base.handle ?? null,
    name: input.name ?? base.name ?? null,
    biography: input.biography ?? null,
    website: input.website ?? null,
    followers: input.followers ?? base.followers ?? null,
    mediaCount: input.mediaCount ?? base.mediaCount ?? null,
    pinnedCount: input.pinnedCount ?? null,
    highlights: input.highlights,
    category: input.category ?? null,
    contactEnabled: input.contactEnabled ?? null,
    hasProfilePhoto: input.hasProfilePhoto ?? base.hasProfilePhoto ?? null,
    coversLegible: input.coversLegible ?? null,
    lastPostAt: base.lastPostAt ?? null,
    lastStoryAt: null,
  };

  const score = scoreProfile(profile);
  const [row] = await db
    .insert(profileAudits)
    .values({
      workspaceId: ctx.workspaceId,
      createdBy: ctx.userId,
      socialAccountId: accountId,
      platform: input.platform,
      handle: profile.handle ?? null,
      score: Math.round(score.score),
      total: score.total,
      items: score.items,
      input: profile,
    })
    .returning();

  return { audit: row!, score };
}

export async function listAudits(workspaceId: string, limit = 20) {
  return db.select().from(profileAudits).where(eq(profileAudits.workspaceId, workspaceId)).orderBy(desc(profileAudits.createdAt)).limit(limit);
}
