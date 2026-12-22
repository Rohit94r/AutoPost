import "server-only";
import { sql } from "drizzle-orm";
import { formatInTimeZone } from "date-fns-tz";
import { db } from "@/server/db";

export interface TimedPost {
  publishedAt: Date;
  interactions: number;
}
export interface TimeBucket {
  weekday: number; // 1 = Monday … 7 = Sunday
  hour: number;
  posts: number;
  avgInteractions: number;
}

export const MIN_POSTS_TOTAL = 8;
export const MIN_POSTS_PER_BUCKET = 2;

/**
 * Ranks weekday+hour buckets by the average interactions of YOUR OWN published posts (pure). Returns
 * an empty list until there is enough history; the UI labels the result an estimate, not a promise.
 */
export function rankTimes(posts: TimedPost[], tz: string, top = 5): TimeBucket[] {
  if (posts.length < MIN_POSTS_TOTAL) return [];
  const buckets = new Map<string, { weekday: number; hour: number; total: number; n: number }>();
  for (const p of posts) {
    const weekday = Number(formatInTimeZone(p.publishedAt, tz, "i"));
    const hour = Number(formatInTimeZone(p.publishedAt, tz, "H"));
    const key = `${weekday}-${hour}`;
    const b = buckets.get(key) ?? { weekday, hour, total: 0, n: 0 };
    b.total += p.interactions;
    b.n += 1;
    buckets.set(key, b);
  }
  return [...buckets.values()]
    .filter((b) => b.n >= MIN_POSTS_PER_BUCKET)
    .map((b) => ({ weekday: b.weekday, hour: b.hour, posts: b.n, avgInteractions: Math.round((b.total / b.n) * 10) / 10 }))
    .sort((a, b) => b.avgInteractions - a.avgInteractions || b.posts - a.posts)
    .slice(0, top);
}

/** Latest available interaction counts per published post. */
export async function bestTimes(workspaceId: string, timezone: string) {
  const rows = await db.execute<{ published_at: string; interactions: string }>(sql`
    select pp.published_at, coalesce(sum(m.value), 0) as interactions
    from published_posts pp
    left join lateral (
      select distinct on (pa.metric) pa.metric, pa.value
      from post_analytics pa
      where pa.published_post_id = pp.id and pa.availability = 'available'
        and pa.metric in ('likes','reactions','comments','shares','reposts','replies','quotes','saved','bookmarks')
      order by pa.metric, pa.collected_at desc
    ) m on true
    where pp.workspace_id = ${workspaceId} and pp.source = 'flowt'
    group by pp.id, pp.published_at
  `);
  const list = (Array.isArray(rows) ? rows : (rows as { rows: typeof rows }).rows) as { published_at: string; interactions: string }[];
  const posts = list.map((r) => ({ publishedAt: new Date(r.published_at), interactions: Number(r.interactions) }));
  return { sample: posts.length, needed: MIN_POSTS_TOTAL, buckets: rankTimes(posts, timezone), estimate: true as const };
}
