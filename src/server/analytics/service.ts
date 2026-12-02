import "server-only";
import { and, asc, eq, gte, isNull, lt, or, sql } from "drizzle-orm";
import { engagementRate, successRate, sumMetric, type PostMetricRow } from "@/lib/analytics";
import { PLATFORMS, type Platform } from "@/lib/platforms";
import { db } from "@/server/db";
import { contentItems, postAnalytics, publishedPosts, publishingJobs, socialAccounts } from "@/server/db/schema";
import { logger } from "@/server/logger";
import { getAccessToken } from "@/server/oauth/service";
import { getAdapter } from "@/server/platforms/registry";

/** Publishing analytics from our own records — always available, always real. */
export async function publishingSummary(workspaceId: string, from: Date, to: Date) {
  const rows = await db
    .select({ platform: publishingJobs.platform, status: publishingJobs.status, n: sql<number>`count(*)::int` })
    .from(publishingJobs)
    .where(and(eq(publishingJobs.workspaceId, workspaceId), gte(publishingJobs.scheduledAt, from), lt(publishingJobs.scheduledAt, to)))
    .groupBy(publishingJobs.platform, publishingJobs.status);
  const byPlatform = PLATFORMS.map((p) => {
    const get = (s: string) => rows.filter((r) => r.platform === p && r.status === s).reduce((a, r) => a + r.n, 0);
    const published = get("published");
    const failed = get("failed") + get("needs_reconnection");
    return { platform: p, published, failed, scheduled: get("scheduled") + get("queued"), cancelled: get("cancelled"), successRate: successRate(published, failed) };
  });
  const published = byPlatform.reduce((s, p) => s + p.published, 0);
  const failed = byPlatform.reduce((s, p) => s + p.failed, 0);

  const series = await db
    .select({ day: sql<string>`to_char(date_trunc('day', ${publishedPosts.publishedAt}), 'YYYY-MM-DD')`, platform: publishedPosts.platform, n: sql<number>`count(*)::int` })
    .from(publishedPosts)
    .where(and(eq(publishedPosts.workspaceId, workspaceId), gte(publishedPosts.publishedAt, from), lt(publishedPosts.publishedAt, to)))
    .groupBy(sql`1`, publishedPosts.platform)
    .orderBy(sql`1`);

  return { totals: { published, failed, successRate: successRate(published, failed) }, byPlatform, series };
}

/** Latest snapshot per (post, metric) for the window, aggregated per platform with availability. */
export async function platformMetrics(workspaceId: string, from: Date, to: Date) {
  const latest = await db.execute<{ post_id: string; platform: Platform; metric: string; value: string | null; availability: PostMetricRow["availability"]; collected_at: string; note: string | null }>(sql`
    select distinct on (pa.published_post_id, pa.metric)
      pa.published_post_id as post_id, pa.platform, pa.metric, pa.value, pa.availability, pa.collected_at, pa.note
    from ${postAnalytics} pa
    join ${publishedPosts} pp on pp.id = pa.published_post_id
    where pa.workspace_id = ${workspaceId} and pp.published_at >= ${from.toISOString()}::timestamptz and pp.published_at < ${to.toISOString()}::timestamptz
    order by pa.published_post_id, pa.metric, pa.collected_at desc
  `);
  const rows = (Array.isArray(latest) ? latest : (latest as { rows: unknown[] }).rows) as {
    post_id: string; platform: Platform; metric: string; value: string | number | null; availability: PostMetricRow["availability"]; collected_at: string | Date; note: string | null;
  }[];

  return PLATFORMS.map((platform) => {
    const pr: PostMetricRow[] = rows.filter((r) => r.platform === platform).map((r) => ({ postId: r.post_id, metric: r.metric, value: r.value === null ? null : Number(r.value), availability: r.availability }));
    const metricNames = [...new Set(pr.map((r) => r.metric))];
    const notes = [...new Set(rows.filter((r) => r.platform === platform && r.note).map((r) => r.note!))];
    const lastCollected = rows.filter((r) => r.platform === platform).map((r) => new Date(r.collected_at).getTime());
    return {
      platform,
      posts: new Set(pr.map((r) => r.postId)).size,
      metrics: metricNames.map((m) => ({ metric: m, ...sumMetric(pr, m) })),
      engagement: engagementRate(pr),
      notes,
      lastCollectedAt: lastCollected.length ? new Date(Math.max(...lastCollected)).toISOString() : null,
    };
  });
}

/** Worker: collect metrics for recent posts (≤ 30 days) not refreshed in the last 12 hours. */
export async function collectDueMetrics(limit = 50) {
  const now = Date.now();
  const due = await db
    .select({ post: publishedPosts, account: socialAccounts })
    .from(publishedPosts)
    .innerJoin(socialAccounts, eq(socialAccounts.id, publishedPosts.socialAccountId))
    .where(
      and(
        gte(publishedPosts.publishedAt, new Date(now - 30 * 86400_000)),
        or(isNull(publishedPosts.lastMetricsAt), lt(publishedPosts.lastMetricsAt, new Date(now - 12 * 3600_000))),
        eq(socialAccounts.status, "connected"),
      ),
    )
    .orderBy(asc(publishedPosts.lastMetricsAt))
    .limit(limit);
  let collected = 0;
  for (const { post, account } of due) {
    try {
      const token = await getAccessToken(account);
      const metrics = await getAdapter(post.platform).fetchMetrics({
        accessToken: token,
        externalPostId: post.externalPostId,
        grantedScopes: account.grantedScopes,
        account: { externalAccountId: account.externalAccountId, accountType: account.accountType, username: account.username, metadata: account.metadata },
      });
      const collectedAt = new Date();
      if (metrics.length) {
        await db.insert(postAnalytics).values(
          metrics.map((m) => ({ publishedPostId: post.id, workspaceId: post.workspaceId, platform: post.platform, metric: m.metric, value: m.value, availability: m.availability, note: m.note ?? null, collectedAt })),
        );
      }
      await db.update(publishedPosts).set({ lastMetricsAt: collectedAt }).where(eq(publishedPosts.id, post.id));
      collected++;
    } catch (err) {
      logger.warn({ err, postId: post.id }, "metrics collection failed");
      await db.update(publishedPosts).set({ lastMetricsAt: new Date() }).where(eq(publishedPosts.id, post.id));
    }
  }
  return collected;
}

/** Worker: refresh account-level stats (followers etc.) every 6 hours where the platform offers them. */
export async function collectAccountStats(limit = 50) {
  const cutoff = new Date(Date.now() - 6 * 3600_000).toISOString();
  const accounts = await db
    .select()
    .from(socialAccounts)
    .where(and(eq(socialAccounts.status, "connected"), or(sql`${socialAccounts.metadata}->>'statsUpdatedAt' is null`, sql`${socialAccounts.metadata}->>'statsUpdatedAt' < ${cutoff}`)))
    .limit(limit);
  let updated = 0;
  for (const account of accounts) {
    const adapter = getAdapter(account.platform);
    const patch: Record<string, unknown> = { statsUpdatedAt: new Date().toISOString() };
    if (adapter.fetchAccountStats && (account.platform !== "x" || process.env.ANALYTICS_X_ENABLED === "true")) {
      try {
        const token = await getAccessToken(account);
        patch.stats = await adapter.fetchAccountStats({
          accessToken: token,
          account: { externalAccountId: account.externalAccountId, accountType: account.accountType, username: account.username, metadata: account.metadata },
        });
        updated++;
      } catch (err) {
        logger.warn({ err, accountId: account.id }, "account stats failed");
      }
    }
    await db.update(socialAccounts).set({ metadata: sql`${socialAccounts.metadata} || ${JSON.stringify(patch)}::jsonb` }).where(eq(socialAccounts.id, account.id));
  }
  return updated;
}

/* ───────────────────────── Post-mortem (/ig-audit) ───────────────────────── */

export interface PostMortemRow {
  id: string;
  platform: Platform;
  publishedAt: string;
  title: string | null;
  format: string;
  url: string | null;
  text: string | null;
  views: number | null;
  reach: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  interactions: number;
  engagementRate: number | null;
  hookScore: number | null;
  hookVerdict: string | null;
}

/**
 * What actually happened, post by post: latest metric per post, engagement rate against
 * impressions, and the hook score the draft shipped with. Imports and posts published elsewhere
 * are included (they have no craft snapshot, so they show as "untracked").
 */
export async function postMortem(workspaceId: string, from: Date, to: Date) {
  const result = await db.execute<{
    id: string;
    platform: Platform;
    published_at: string | Date;
    title: string | null;
    format: string | null;
    url: string | null;
    text: string | null;
    craft: { hook?: { score?: number; verdict?: string } | null } | null;
    views: string | number | null;
    reach: string | number | null;
    likes: string | number | null;
    comments: string | number | null;
    shares: string | number | null;
    saves: string | number | null;
  }>(sql`
    with latest as (
      select distinct on (pa.published_post_id, pa.metric)
        pa.published_post_id, pa.metric, pa.value
      from ${postAnalytics} pa
      join ${publishedPosts} pp on pp.id = pa.published_post_id
      where pa.workspace_id = ${workspaceId}
        and pp.published_at >= ${from.toISOString()}::timestamptz
        and pp.published_at < ${to.toISOString()}::timestamptz
      order by pa.published_post_id, pa.metric, pa.collected_at desc
    )
    select
      pp.id, pp.platform, pp.published_at, pp.url, pp.text,
      ci.title, ci.format, ci.craft,
      max(l.value) filter (where l.metric = 'views') as views,
      max(l.value) filter (where l.metric = 'reach') as reach,
      max(l.value) filter (where l.metric = 'likes') as likes,
      max(l.value) filter (where l.metric = 'comments') as comments,
      max(l.value) filter (where l.metric = 'shares') as shares,
      max(l.value) filter (where l.metric = 'saves') as saves
    from ${publishedPosts} pp
    left join ${contentItems} ci on ci.id = pp.content_id
    left join latest l on l.published_post_id = pp.id
    where pp.workspace_id = ${workspaceId}
      and pp.published_at >= ${from.toISOString()}::timestamptz
      and pp.published_at < ${to.toISOString()}::timestamptz
    group by pp.id, pp.platform, pp.published_at, pp.url, pp.text, ci.title, ci.format, ci.craft
    order by pp.published_at desc
    limit 500
  `);

  const rows = (Array.isArray(result) ? result : (result as { rows: unknown[] }).rows) as Parameters<typeof Number>[0] extends never ? never : {
    id: string; platform: Platform; published_at: string | Date; title: string | null; format: string | null; url: string | null; text: string | null;
    craft: { hook?: { score?: number; verdict?: string } | null } | null;
    views: string | number | null; reach: string | number | null; likes: string | number | null; comments: string | number | null; shares: string | number | null; saves: string | number | null;
  }[];

  const num = (v: string | number | null) => (v === null ? null : Number(v));
  const posts: PostMortemRow[] = rows.map((r) => {
    const views = num(r.views);
    const reach = num(r.reach);
    const likes = num(r.likes);
    const comments = num(r.comments);
    const shares = num(r.shares);
    const saves = num(r.saves);
    const interactions = (likes ?? 0) + (comments ?? 0) + (shares ?? 0) + (saves ?? 0);
    const impressions = reach ?? views;
    return {
      id: r.id,
      platform: r.platform,
      publishedAt: new Date(r.published_at).toISOString(),
      title: r.title,
      format: r.format ?? (r.title === null ? "imported" : "post"),
      url: r.url,
      text: r.text,
      views,
      reach,
      likes,
      comments,
      shares,
      saves,
      interactions,
      engagementRate: impressions && impressions > 0 ? (interactions / impressions) * 100 : null,
      hookScore: r.craft?.hook?.score ?? null,
      hookVerdict: r.craft?.hook?.verdict ?? null,
    };
  });

  const withRate = posts.filter((p) => p.engagementRate != null);
  const avg = (list: PostMortemRow[]) => (list.length ? list.reduce((s, p) => s + (p.engagementRate ?? 0), 0) / list.length : null);

  const groupBy = <K extends string>(key: (p: PostMortemRow) => K) => {
    const map = new Map<K, PostMortemRow[]>();
    for (const p of withRate) map.set(key(p), [...(map.get(key(p)) ?? []), p]);
    return [...map.entries()]
      .map(([k, list]) => ({ key: k, count: list.length, rate: avg(list) ?? 0 }))
      .sort((a, b) => b.rate - a.rate);
  };

  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const byWeekday = groupBy((p) => weekday[new Date(p.publishedAt).getDay()] ?? "—");
  const byHour = groupBy((p) => String(new Date(p.publishedAt).getHours()).padStart(2, "0"));
  const byFormat = groupBy((p) => p.format);
  const hookBuckets = groupBy((p) => (p.hookScore == null ? "untracked" : p.hookScore >= 70 ? "strong" : p.hookScore >= 45 ? "ok" : "weak"));

  return {
    posts,
    tracked: posts.filter((p) => p.views != null || p.reach != null).length,
    totals: {
      published: posts.length,
      interactions: posts.reduce((s, p) => s + p.interactions, 0),
      avgRate: avg(withRate),
    },
    byFormat,
    byWeekday,
    bestHour: byHour[0] ?? null,
    worstHour: byHour.at(-1) ?? null,
    hookBuckets,
    top: [...withRate].sort((a, b) => (b.engagementRate ?? 0) - (a.engagementRate ?? 0)).slice(0, 5),
  };
}
