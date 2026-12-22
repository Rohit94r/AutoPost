import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createContent } from "@/server/content/service";
import { reviewContent, setRequireApproval } from "@/server/content/review";
import type { Database } from "@/server/db";
import { contentItems, feedItems, feedSources, publishingJobs, recycleRuns, workspaces } from "@/server/db/schema";
import { parseFeed, runFeed } from "@/server/planning/feeds";
import { createRule, runRule } from "@/server/planning/recycle";
import { addSlots, nextFreeSlots, upcomingSlotTimes } from "@/server/planning/slots";
import { createPublishingJobs } from "@/server/publishing/service";
import { createTestDb, seedAccount, seedUserWorkspace } from "../helpers/db";

let t: Awaited<ReturnType<typeof createTestDb>>;
let db: Database;
beforeAll(async () => {
  t = await createTestDb();
  db = t.db;
});
afterAll(async () => t.close());

const NOW = new Date("2026-12-21T08:00:00Z"); // Monday

describe("slot math", () => {
  it("returns upcoming slots in order, skipping past and taken times", () => {
    const slots = [
      { dayOfWeek: 1, timeLocal: "10:00", timezone: "UTC" },
      { dayOfWeek: 3, timeLocal: "10:00", timezone: "UTC" },
    ];
    const taken = new Set([Math.floor(new Date("2026-12-21T10:00:00Z").getTime() / 60_000)]);
    const out = upcomingSlotTimes(slots, NOW, 3, taken).map((d) => d.toISOString());
    expect(out).toEqual(["2026-12-23T10:00:00.000Z", "2026-12-28T10:00:00.000Z", "2026-12-30T10:00:00.000Z"]);
  });
  it("is time-zone correct", () => {
    const out = upcomingSlotTimes([{ dayOfWeek: 2, timeLocal: "09:00", timezone: "Asia/Kolkata" }], NOW, 1);
    expect(out[0]!.toISOString()).toBe("2026-12-22T03:30:00.000Z");
  });
});

async function setup() {
  const { userId, workspaceId } = await seedUserWorkspace(db);
  const account = await seedAccount(db, workspaceId, "linkedin");
  const content = await createContent({ workspaceId, userId }, { title: "Post", body: "Hello", hashtags: [], tags: ["evergreen"], aiGenerated: false, isTemplate: false, mediaIds: [], variants: [{ platform: "linkedin", body: "Hello", hashtags: [], includeMedia: true, aiGenerated: false }] });
  return { userId, workspaceId, account, content };
}

describe("add to next slot", () => {
  it("schedules into the next free slot and never double-books", async () => {
    const { userId, workspaceId, account, content } = await setup();
    await addSlots({ workspaceId, userId }, { socialAccountId: account.id, days: [1, 2, 3, 4, 5, 6, 7], times: ["10:00"], timezone: "UTC" });
    const ctx = { workspaceId, userId, correlationId: "c1" };
    const a = await createPublishingJobs(ctx, { contentId: content.id, targets: [{ socialAccountId: account.id }], mode: "next_slot", timezone: "UTC" }, NOW);
    expect(a.jobs[0]!.scheduledAt.toISOString()).toBe("2026-12-21T10:00:00.000Z");
    const next = await nextFreeSlots(workspaceId, [account.id], 1, NOW);
    expect(next[0]!.toISOString()).toBe("2026-12-22T10:00:00.000Z");
  });
  it("refuses foreign accounts and missing slots", async () => {
    const a = await setup();
    const b = await setup();
    await expect(nextFreeSlots(a.workspaceId, [b.account.id], 1, NOW)).rejects.toThrow(/No posting slots/);
  });
});

describe("approval workflow", () => {
  it("blocks publishing unapproved content when approval is required", async () => {
    const { userId, workspaceId, account, content } = await setup();
    await setRequireApproval({ workspaceId, userId }, true);
    const ctx = { workspaceId, userId, correlationId: "c2" };
    const input = { contentId: content.id, targets: [{ socialAccountId: account.id }], mode: "now" as const, timezone: "UTC" };
    await expect(createPublishingJobs(ctx, input, NOW)).rejects.toMatchObject({ code: "approval_required" });
    await reviewContent({ workspaceId, userId, isAdmin: false }, content.id, { action: "submit" });
    await expect(reviewContent({ workspaceId, userId, isAdmin: false }, content.id, { action: "approve" })).rejects.toThrow(/admin/);
    await reviewContent({ workspaceId, userId, isAdmin: true }, content.id, { action: "approve" });
    const res = await createPublishingJobs(ctx, input, NOW);
    expect(res.jobs).toHaveLength(1);
  });
});

describe("feed import", () => {
  const xml = `<rss><channel><item><title>First &amp; best</title><link>https://example.com/a</link><guid>a</guid><description><![CDATA[<p>Hello</p>]]></description></item><item><title>Second</title><link>https://example.com/b</link></item></channel></rss>`;
  it("parses RSS and Atom", () => {
    const e = parseFeed(xml);
    expect(e).toMatchObject([{ guid: "a", title: "First & best", summary: "Hello" }, { guid: "https://example.com/b", title: "Second" }]);
    expect(parseFeed(`<feed><entry><title>T</title><id>x1</id><link href="https://e.com/t"/></entry></feed>`)[0]).toMatchObject({ guid: "x1", link: "https://e.com/t" });
  });
  it("creates review drafts once and dedupes repeated runs", async () => {
    const { userId, workspaceId, account } = await setup();
    const [src] = await db.insert(feedSources).values({ workspaceId, createdBy: userId, name: "Blog", url: "https://example.com/feed", socialAccountIds: [account.id], useAi: false }).returning();
    const fetchEntries = async () => parseFeed(xml);
    const first = await runFeed(src!, { fetchEntries });
    expect(first.created).toBe(2);
    const again = await runFeed((await db.select().from(feedSources).where(eq(feedSources.id, src!.id)))[0]!, { fetchEntries });
    expect(again).toMatchObject({ created: 0, skipped: 2 });
    const drafts = await db.select().from(contentItems).where(eq(contentItems.workspaceId, workspaceId));
    expect(drafts.filter((d) => d.tags.includes("from-feed")).every((d) => d.status === "needs_review")).toBe(true);
    expect(await db.select().from(feedItems).where(eq(feedItems.sourceId, src!.id))).toHaveLength(2);
  });
});

describe("evergreen recycling", () => {
  it("requeues old published posts within repeat limits", async () => {
    const { userId, workspaceId, account, content } = await setup();
    await addSlots({ workspaceId, userId }, { socialAccountId: account.id, days: [1, 2, 3, 4, 5, 6, 7], times: ["12:00"], timezone: "UTC" });
    const [variant] = await db.select().from((await import("@/server/db/schema")).contentVariants).where(eq((await import("@/server/db/schema")).contentVariants.contentId, content.id));
    await db.insert(publishingJobs).values({ workspaceId, contentId: content.id, variantId: variant!.id, socialAccountId: account.id, platform: "linkedin", scheduledAt: new Date("2026-09-01T10:00:00Z"), status: "published", completedAt: new Date("2026-09-01T10:00:00Z"), correlationId: "old" });
    const rule = await createRule({ workspaceId, userId }, { name: "Evergreen", socialAccountId: account.id, minAgeDays: 30, maxRepeats: 1, tag: "evergreen" });
    expect((await runRule(rule, NOW)).recycled).toBe(1);
    expect((await runRule(rule, NOW)).recycled).toBe(0); // max repeats
    expect(await db.select().from(recycleRuns).where(eq(recycleRuns.ruleId, rule.id))).toHaveLength(1);
    const young = await createRule({ workspaceId, userId }, { name: "Too soon", socialAccountId: account.id, minAgeDays: 400, maxRepeats: 3 });
    expect((await runRule(young, NOW)).recycled).toBe(0);
    void workspaces;
  });
});

describe("best times", () => {
  it("needs enough history and ranks by own average interactions", async () => {
    const { rankTimes } = await import("@/server/planning/insights");
    const post = (iso: string, interactions: number) => ({ publishedAt: new Date(iso), interactions });
    expect(rankTimes([post("2026-12-21T10:00:00Z", 5)], "UTC")).toEqual([]);
    const posts = [
      ...[0, 7, 14].map((d) => post(`2026-12-${String(1 + d).padStart(2, "0")}T09:00:00Z`, 30)), // Tuesdays 09:00
      ...[1, 8, 15].map((d) => post(`2026-12-${String(1 + d).padStart(2, "0")}T18:00:00Z`, 5)), // Wednesdays 18:00
      post("2026-12-04T12:00:00Z", 100), // single post bucket is ignored (needs 2)
      post("2026-12-05T12:00:00Z", 1),
      post("2026-12-06T12:00:00Z", 1),
    ];
    const ranked = rankTimes(posts, "UTC");
    expect(ranked[0]).toMatchObject({ weekday: 2, hour: 9, posts: 3, avgInteractions: 30 });
    expect(ranked.every((b) => b.posts >= 2)).toBe(true);
  });
});

describe("best times query", () => {
  it("runs against the real schema and reports an honest empty state", async () => {
    const { bestTimes } = await import("@/server/planning/insights");
    const { workspaceId } = await seedUserWorkspace(db);
    expect(await bestTimes(workspaceId, "UTC")).toMatchObject({ sample: 0, buckets: [], estimate: true });
  });
});

describe("CSV import", () => {
  it("parses quoted CSV and creates review drafts, reporting bad rows", async () => {
    const { parseCsv, importCsvDrafts } = await import("@/server/content/csv-import");
    expect(parseCsv('text,link\n"Hello, ""world""",https://e.com\n')).toEqual([["text", "link"], ['Hello, "world"', "https://e.com"]]);
    const { userId, workspaceId, account } = await setup();
    const long = "x".repeat(3001);
    const res = await importCsvDrafts({ workspaceId, userId }, { socialAccountId: account.id, csv: `text,hashtags\nFirst post,#a #b\n,#c\n${long},\nThird,\n` });
    expect(res).toMatchObject({ created: 2, failed: 2 });
    const rows = await db.select().from(contentItems).where(eq(contentItems.workspaceId, workspaceId));
    expect(rows.filter((r) => r.tags.includes("imported")).every((r) => r.status === "needs_review")).toBe(true);
    const other = await setup();
    await expect(importCsvDrafts({ workspaceId, userId }, { socialAccountId: other.account.id, csv: "text\nx" })).rejects.toThrow(/connected accounts/);
  });
});
