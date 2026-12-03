import "server-only";
import { and, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/server/db";
import { mediaAssets, publishedPosts, publishingJobs, socialAccounts } from "@/server/db/schema";
import { excerptOf, feedUrls, hashtagsOf, newFeedKey, websiteSlug, websiteTitle } from "@/server/platforms/webhook";
import { textToHtml } from "@/server/platforms/wordpress";

/**
 * The public feed of a "Your website" connection: every post published to it, as JSON Feed 1.1 or
 * RSS 2.0, with permanent media links. A personal site (Next.js, Astro, Hugo, plain JS…) reads this
 * at build time or in the browser, so it needs no server code of its own.
 */

const FEED_KEY = /^[A-Za-z0-9_-]{16,64}$/;

export async function accountForFeed(feedKey: string) {
  if (!FEED_KEY.test(feedKey)) return null;
  const [account] = await db
    .select()
    .from(socialAccounts)
    .where(and(eq(socialAccounts.platform, "webhook"), ne(socialAccounts.status, "disconnected"), sql`${socialAccounts.metadata}->>'feedKey' = ${feedKey}`));
  return account ?? null;
}

/** Older website connections were made before feeds existed: give them a key on first use. */
export async function ensureFeedKey(accountId: string) {
  const [row] = await db.select({ metadata: socialAccounts.metadata, platform: socialAccounts.platform }).from(socialAccounts).where(eq(socialAccounts.id, accountId));
  if (!row || row.platform !== "webhook") return null;
  const existing = row.metadata?.feedKey;
  if (typeof existing === "string" && FEED_KEY.test(existing)) return existing;
  const key = newFeedKey();
  await db
    .update(socialAccounts)
    .set({ metadata: sql`${socialAccounts.metadata} || ${JSON.stringify({ feedKey: key })}::jsonb` })
    .where(eq(socialAccounts.id, accountId));
  return key;
}

export interface FeedItem {
  id: string;
  slug: string;
  title: string;
  url: string | null;
  text: string;
  html: string;
  excerpt: string;
  tags: string[];
  link: string | null;
  publishedAt: Date;
  media: { id: string; url: string; kind: "image" | "video"; mimeType: string; sizeBytes: number; width: number | null; height: number | null; altText: string | null }[];
}

export async function loadFeed(feedKey: string, limit = 50) {
  const account = await accountForFeed(feedKey);
  if (!account) return null;
  const rows = await db
    .select({ post: publishedPosts, job: { id: publishingJobs.id, snapshot: publishingJobs.payloadSnapshot } })
    .from(publishedPosts)
    .innerJoin(publishingJobs, eq(publishingJobs.id, publishedPosts.jobId))
    .where(eq(publishedPosts.socialAccountId, account.id))
    .orderBy(desc(publishedPosts.publishedAt))
    .limit(Math.min(Math.max(limit, 1), 100));
  const mediaIds = [...new Set(rows.flatMap((r) => r.job.snapshot?.mediaIds ?? []))];
  const media = mediaIds.length
    ? await db.select().from(mediaAssets).where(and(inArray(mediaAssets.id, mediaIds), isNull(mediaAssets.deletedAt)))
    : [];
  const urls = feedUrls(feedKey);
  const items: FeedItem[] = rows.map(({ post, job }) => {
    const text = job.snapshot?.text ?? post.text ?? "";
    const title = websiteTitle(job.snapshot?.title, text);
    return {
      id: post.id,
      slug: websiteSlug(title, job.id),
      title,
      url: post.url,
      text,
      html: textToHtml(text),
      excerpt: excerptOf(text),
      tags: hashtagsOf(text),
      link: job.snapshot?.linkUrl ?? null,
      publishedAt: post.publishedAt,
      media: (job.snapshot?.mediaIds ?? []).flatMap((id) => {
        const m = media.find((x) => x.id === id);
        return m ? [{ id, url: urls.media(id), kind: m.kind, mimeType: m.mimeType, sizeBytes: m.sizeBytes, width: m.width, height: m.height, altText: m.altText }] : [];
      }),
    };
  });
  const siteUrl = typeof account.metadata?.siteUrl === "string" ? (account.metadata.siteUrl as string) : null;
  return { account: { name: account.displayName, siteUrl }, urls, items };
}

export function toJsonFeed(feed: NonNullable<Awaited<ReturnType<typeof loadFeed>>>) {
  return {
    version: "https://jsonfeed.org/version/1.1",
    title: feed.account.name,
    home_page_url: feed.account.siteUrl ?? undefined,
    feed_url: feed.urls.json,
    items: feed.items.map((i) => ({
      id: i.id,
      url: i.url ?? undefined,
      external_url: i.link ?? undefined,
      title: i.title,
      content_text: i.text,
      content_html: i.html,
      summary: i.excerpt,
      image: i.media.find((m) => m.kind === "image")?.url,
      date_published: i.publishedAt.toISOString(),
      tags: i.tags.length ? i.tags : undefined,
      attachments: i.media.length ? i.media.map((m) => ({ url: m.url, mime_type: m.mimeType, size_in_bytes: m.sizeBytes })) : undefined,
      // Everything a site needs to render the post its own way.
      _flowt: { slug: i.slug, media: i.media },
    })),
  };
}

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const cdata = (s: string) => `<![CDATA[${s.replaceAll("]]>", "]]]]><![CDATA[>")}]]>`;

export function toRss(feed: NonNullable<Awaited<ReturnType<typeof loadFeed>>>) {
  const items = feed.items
    .map((i) => {
      const enclosure = i.media[0] ? `\n      <enclosure url="${xml(i.media[0].url)}" length="${i.media[0].sizeBytes}" type="${xml(i.media[0].mimeType)}" />` : "";
      return `    <item>
      <title>${xml(i.title)}</title>${i.url ? `\n      <link>${xml(i.url)}</link>` : ""}
      <guid isPermaLink="false">${xml(i.id)}</guid>
      <pubDate>${i.publishedAt.toUTCString()}</pubDate>
      <description>${cdata(i.html)}</description>${i.tags.map((t) => `\n      <category>${xml(t)}</category>`).join("")}${enclosure}
    </item>`;
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${xml(feed.account.name)}</title>
    <link>${xml(feed.account.siteUrl ?? feed.urls.json)}</link>
    <description>${xml(`Posts from ${feed.account.name}`)}</description>
    <atom:link href="${xml(feed.urls.rss)}" rel="self" type="application/rss+xml" />
${items}
  </channel>
</rss>
`;
}

/** A media file of a post on this feed (published, or being published right now). */
export async function feedMedia(feedKey: string, mediaId: string) {
  const account = await accountForFeed(feedKey);
  if (!account || !/^[0-9a-f-]{36}$/i.test(mediaId)) return null;
  const [job] = await db
    .select({ id: publishingJobs.id })
    .from(publishingJobs)
    .where(
      and(
        eq(publishingJobs.socialAccountId, account.id),
        inArray(publishingJobs.status, ["processing", "published"]),
        sql`${publishingJobs.payloadSnapshot}->'mediaIds' @> jsonb_build_array(${mediaId}::text)`,
      ),
    )
    .limit(1);
  if (!job) return null;
  const [media] = await db.select().from(mediaAssets).where(and(eq(mediaAssets.id, mediaId), isNull(mediaAssets.deletedAt)));
  return media ?? null;
}
