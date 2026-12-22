import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { platformLimits, type Platform } from "@/lib/platforms";
import { adaptToPlatforms } from "@/server/ai/content-generator";
import { resolveVoice } from "@/server/ai/request-context";
import { audit } from "@/server/audit";
import { createContent } from "@/server/content/service";
import { db } from "@/server/db";
import { contentItems, feedItems, feedSources, socialAccounts } from "@/server/db/schema";
import { badRequest, notFound } from "@/server/errors";
import { logger } from "@/server/logger";
import { assertPublicHttpsUrl, platformFetch } from "@/server/platforms/http";
import { createPublishingJobs } from "@/server/publishing/service";

export const feedInput = z.object({
  name: z.string().trim().min(1).max(100),
  url: z.string().trim().url().max(2000),
  socialAccountIds: z.array(z.string().uuid()).min(1).max(10),
  mode: z.enum(["review", "auto_schedule"]).default("review"),
  useAi: z.boolean().default(true),
});
export const feedPatch = z.object({ active: z.boolean().optional(), mode: z.enum(["review", "auto_schedule"]).optional(), useAi: z.boolean().optional(), name: z.string().trim().min(1).max(100).optional() });

export interface ParsedEntry {
  guid: string;
  title: string;
  link: string | null;
  summary: string;
}

const MAX_BYTES = 2_000_000;
const FIRST_RUN_LIMIT = 3;
const PER_RUN_LIMIT = 10;

const decode = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&");
const strip = (s: string) => decode(s).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const tag = (block: string, name: string) => block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"))?.[1];

/** Minimal RSS 2.0 / Atom parser (no DTD, no entity expansion, so no XXE). Pure; unit-tested. */
export function parseFeed(xml: string): ParsedEntry[] {
  const blocks = [...xml.matchAll(/<(item|entry)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi)].map((m) => m[2]!);
  const entries: ParsedEntry[] = [];
  for (const b of blocks) {
    const title = strip(tag(b, "title") ?? "");
    const atomLink = b.match(/<link[^>]*\bhref=["']([^"']+)["'][^>]*>/i)?.[1];
    const link = strip(tag(b, "link") ?? "") || (atomLink ? decode(atomLink) : "") || null;
    const guid = strip(tag(b, "guid") ?? tag(b, "id") ?? "") || link || title;
    if (!guid || !title) continue;
    const summary = strip(tag(b, "description") ?? tag(b, "summary") ?? tag(b, "content") ?? "").slice(0, 600);
    entries.push({ guid, title, link: link && /^https?:\/\//i.test(link) ? link : null, summary });
  }
  return entries;
}

export async function fetchFeed(url: string): Promise<ParsedEntry[]> {
  await assertPublicHttpsUrl(url);
  const res = await platformFetch(url, { headers: { Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9", "User-Agent": "FLOWT-feed-reader" } }, { userHost: true, maxRedirects: 3, timeoutMs: 10_000 });
  if (!res.ok) throw badRequest(`The feed returned HTTP ${res.status}.`);
  const text = await res.text();
  if (text.length > MAX_BYTES) throw badRequest("That feed is too large.");
  const entries = parseFeed(text);
  if (!entries.length) throw badRequest("No posts found. Is this an RSS or Atom feed URL?");
  return entries;
}

async function accountsOf(workspaceId: string, ids: string[]) {
  if (!ids.length) return [];
  return db.select().from(socialAccounts).where(and(eq(socialAccounts.workspaceId, workspaceId), inArray(socialAccounts.id, ids), eq(socialAccounts.status, "connected")));
}

export async function listFeeds(workspaceId: string) {
  return db.select().from(feedSources).where(eq(feedSources.workspaceId, workspaceId)).orderBy(feedSources.createdAt);
}

export async function createFeed(ctx: { workspaceId: string; userId: string }, input: z.infer<typeof feedInput>) {
  await assertPublicHttpsUrl(input.url).catch((e) => {
    throw badRequest(e instanceof Error ? e.message : "Invalid feed URL");
  });
  const accounts = await accountsOf(ctx.workspaceId, input.socialAccountIds);
  if (accounts.length !== input.socialAccountIds.length) throw badRequest("One or more accounts aren't connected to this workspace.");
  const [row] = await db
    .insert(feedSources)
    .values({ workspaceId: ctx.workspaceId, createdBy: ctx.userId, name: input.name, url: input.url, socialAccountIds: input.socialAccountIds, mode: input.mode, useAi: input.useAi })
    .onConflictDoNothing()
    .returning();
  if (!row) throw badRequest("That feed is already added.");
  await audit({ workspaceId: ctx.workspaceId, actorUserId: ctx.userId, action: "feed.created", targetType: "feed_source", targetId: row.id, metadata: { mode: row.mode } });
  return row;
}

export async function updateFeed(ctx: { workspaceId: string; userId: string }, id: string, patch: z.infer<typeof feedPatch>) {
  const [row] = await db.update(feedSources).set(patch).where(and(eq(feedSources.id, id), eq(feedSources.workspaceId, ctx.workspaceId))).returning();
  if (!row) throw notFound("Feed");
  await audit({ workspaceId: ctx.workspaceId, actorUserId: ctx.userId, action: "feed.updated", targetType: "feed_source", targetId: id, metadata: patch });
  return row;
}

export async function deleteFeed(ctx: { workspaceId: string; userId: string }, id: string) {
  const res = await db.delete(feedSources).where(and(eq(feedSources.id, id), eq(feedSources.workspaceId, ctx.workspaceId))).returning({ id: feedSources.id });
  if (!res.length) throw notFound("Feed");
  await audit({ workspaceId: ctx.workspaceId, actorUserId: ctx.userId, action: "feed.deleted", targetType: "feed_source", targetId: id });
}

function plainVariant(platform: Platform, e: ParsedEntry) {
  const max = platformLimits(platform).maxChars;
  const tail = e.link ? `\n\n${e.link}` : "";
  const room = Math.max(40, max - tail.length - 1);
  const head = e.summary && e.title.length < room - 40 ? `${e.title}\n\n${e.summary}` : e.title;
  const trimmed = head.length > room ? `${head.slice(0, room - 1).trimEnd()}…` : head;
  return { platform, body: `${trimmed}${tail}`, hashtags: [] as string[] };
}

/** Pull one source: new entries (deduped by GUID) become review-first drafts. Idempotent and safe to overlap. */
export async function runFeed(source: typeof feedSources.$inferSelect, deps: { fetchEntries?: (url: string) => Promise<ParsedEntry[]> } = {}) {
  const userId = source.createdBy;
  if (!userId) return { created: 0, skipped: 0, error: "Feed has no owner" };
  let entries: ParsedEntry[];
  try {
    entries = await (deps.fetchEntries ?? fetchFeed)(source.url);
  } catch (err) {
    const message = err instanceof Error ? err.message.slice(0, 300) : "Fetch failed";
    await db.update(feedSources).set({ lastFetchedAt: new Date(), lastError: message }).where(eq(feedSources.id, source.id));
    return { created: 0, skipped: 0, error: message };
  }
  const accounts = await accountsOf(source.workspaceId, source.socialAccountIds);
  const platforms = [...new Set(accounts.map((a) => a.platform))] as Platform[];
  const firstRun = !source.lastFetchedAt;
  const limit = firstRun ? FIRST_RUN_LIMIT : PER_RUN_LIMIT;
  let created = 0;
  let skipped = 0;
  for (const entry of entries.slice(0, limit)) {
    // Claim the GUID first: the unique index makes this the dedupe + overlap guard.
    const [claim] = await db.insert(feedItems).values({ sourceId: source.id, workspaceId: source.workspaceId, guid: entry.guid.slice(0, 500), link: entry.link, title: entry.title.slice(0, 300) }).onConflictDoNothing().returning();
    if (!claim) {
      skipped++;
      continue;
    }
    if (!platforms.length) continue;
    try {
      let variants = platforms.map((p) => plainVariant(p, entry));
      let aiGenerated = false;
      if (source.useAi) {
        try {
          const { controls, voice } = await resolveVoice(source.workspaceId, { controls: {} });
          const text = [entry.title, entry.summary, entry.link].filter(Boolean).join("\n\n");
          const res = await adaptToPlatforms({ workspaceId: source.workspaceId, userId, correlationId: `feed-${source.id}` }, { text, platforms, controls, voice });
          variants = res.variants.map((v) => ({ platform: v.platform, body: v.text || plainVariant(v.platform, entry).body, hashtags: v.hashtags }));
          aiGenerated = true;
        } catch (err) {
          logger.info({ err, feedId: source.id }, "feed AI draft unavailable; using plain draft");
        }
      }
      const content = await createContent(
        { workspaceId: source.workspaceId, userId },
        { title: entry.title.slice(0, 200), body: variants[0]?.body ?? entry.title, linkUrl: entry.link, hashtags: [], tags: ["from-feed"], campaign: source.name.slice(0, 100), aiGenerated, isTemplate: false, mediaIds: [], variants: variants.map((v) => ({ ...v, includeMedia: true, aiGenerated })) },
      );
      await db.update(feedItems).set({ contentId: content.id }).where(eq(feedItems.id, claim.id));
      let status: "needs_review" | "scheduled" = "needs_review";
      if (source.mode === "auto_schedule") {
        try {
          await createPublishingJobs({ workspaceId: source.workspaceId, userId, correlationId: `feed-${source.id}` }, { contentId: content.id, targets: accounts.map((a) => ({ socialAccountId: a.id })), mode: "next_slot", timezone: "UTC" });
          status = "scheduled";
        } catch (err) {
          logger.info({ err, feedId: source.id }, "auto-schedule failed; left for review");
        }
      }
      if (status === "needs_review") await db.update(contentItems).set({ status: "needs_review" }).where(eq(contentItems.id, content.id));
      await audit({ workspaceId: source.workspaceId, actorUserId: userId, action: "feed.imported", targetType: "content", targetId: content.id, metadata: { feedId: source.id, status } });
      created++;
    } catch (err) {
      logger.warn({ err, feedId: source.id }, "feed entry import failed");
    }
  }
  await db.update(feedSources).set({ lastFetchedAt: new Date(), lastError: null }).where(eq(feedSources.id, source.id));
  return { created, skipped };
}

/** Scheduler task: pull every active source. */
export async function runDueFeeds() {
  const sources = await db.select().from(feedSources).where(eq(feedSources.active, true)).limit(50);
  let created = 0;
  for (const s of sources) created += (await runFeed(s)).created;
  return { sources: sources.length, created };
}
