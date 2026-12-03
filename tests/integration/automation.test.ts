import { and, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createContent } from "@/server/content/service";
import type { Database } from "@/server/db";
import { directMessages, engagementItems, mediaAssets, notifications, publishingJobs } from "@/server/db/schema";
import { ruleInput, saveRule } from "@/server/engagement/service";
import { resetEnvCache } from "@/server/env";
import { ingestInstagramWebhook, runWebhookTasks } from "@/server/meta/webhooks";
import { getThread, listThreads, sendDraft, sendDueFollowUps, sendManualMessage } from "@/server/messaging/service";
import { setAdaptersForTesting } from "@/server/platforms/registry";
import type { MessageRecipient, PlatformAdapter, PublishInput } from "@/server/platforms/types";
import { executePublishingJob } from "@/server/publishing/executor";
import { createPublishingJobs } from "@/server/publishing/service";
import { feedMedia, loadFeed, toJsonFeed, toRss } from "@/server/website/feed";
import { createTestDb, seedAccount, seedUserWorkspace } from "../helpers/db";

let t: Awaited<ReturnType<typeof createTestDb>>;
let db: Database;
beforeAll(async () => {
  t = await createTestDb();
  db = t.db;
});
afterAll(async () => t.close());
afterEach(() => setAdaptersForTesting(undefined));

const HOUR = 3600_000;
const MSG_SCOPES = ["instagram_business_basic", "instagram_business_content_publish", "instagram_business_manage_comments", "instagram_business_manage_messages"];

function baseAdapter(platform: PlatformAdapter["platform"]): PlatformAdapter {
  return {
    platform,
    usesPkce: false,
    isConfigured: () => true,
    requestedScopes: () => [],
    requiredPublishScopes: () => [],
    buildAuthorizeUrl: () => "",
    exchangeCode: async () => ({ accessToken: "", scopes: [] }),
    canRefresh: () => false,
    refresh: async () => ({ accessToken: "", scopes: [] }),
    fetchAccounts: async () => [],
    revoke: async () => ({ revoked: false }),
    publish: async () => ({ externalPostId: "x", url: null }),
    fetchMetrics: async () => [],
  };
}

/** Instagram double that records every DM and answers like the Send API. */
function fakeInstagram(sent: { to: MessageRecipient; text: string }[]) {
  return {
    ...baseAdapter("instagram"),
    sendDirectMessage: async ({ to, text }: { to: MessageRecipient; text: string }) => {
      sent.push({ to, text });
      return { externalId: `mid-out-${sent.length}`, recipientId: "commentId" in to ? `igsid-of-${to.commentId}` : to.userId };
    },
  } satisfies PlatformAdapter;
}

async function igSetup(mode: "auto" | "draft" = "auto", igId = `ig-${Math.random().toString(36).slice(2)}`) {
  const ws = await seedUserWorkspace(db);
  const account = await seedAccount(db, ws.workspaceId, "instagram", { externalAccountId: igId, username: "brand", grantedScopes: MSG_SCOPES });
  const rule = await saveRule(
    ws,
    ruleInput.parse({
      name: "Guide",
      trigger: "keywords",
      keywords: ["guide"],
      mode,
      delivery: { keyword: "guide", message: "{name}, here it is: {link}", link: "https://me.dev/guide", withinHours: 24 },
      followUps: [{ delayHours: 2, text: "Did the guide help?" }],
    }),
  );
  return { ws, account, rule, igId };
}

const commentEvent = (igId: string, id: string, text: string, from = { id: "u1", username: "ana" }) => ({
  object: "instagram",
  entry: [{ id: igId, time: Math.floor(Date.now() / 1000), changes: [{ field: "comments", value: { id, text, from, media: { id: "media-1" } } }] }],
});
const dmEvent = (igId: string, mid: string, from: string, text: string, opts: { echo?: boolean; at?: number } = {}) => ({
  object: "instagram",
  entry: [
    {
      id: igId,
      time: Date.now(),
      messaging: [{ sender: { id: opts.echo ? igId : from }, recipient: { id: opts.echo ? from : igId }, timestamp: opts.at ?? Date.now(), message: { mid, text, is_echo: opts.echo } }],
    },
  ],
});

describe("Instagram webhook → keyword DMs", () => {
  it("answers a keyword comment with one private reply, idempotently", async () => {
    const sent: { to: MessageRecipient; text: string }[] = [];
    setAdaptersForTesting({ instagram: fakeInstagram(sent) });
    const { account, igId } = await igSetup();

    const first = await ingestInstagramWebhook(commentEvent(igId, "cm-1", "GUIDE please 🙏"));
    expect(first.comments).toBe(1);
    await runWebhookTasks(first.tasks);
    expect(sent).toEqual([{ to: { commentId: "cm-1" }, text: "ana, here it is: https://me.dev/guide" }]);

    // Delivered twice by Meta: stored once, answered once.
    const again = await ingestInstagramWebhook(commentEvent(igId, "cm-1", "GUIDE please 🙏"));
    await runWebhookTasks(again.tasks);
    expect(again.comments).toBe(0);
    expect(sent).toHaveLength(1);

    const [item] = await db.select().from(engagementItems).where(and(eq(engagementItems.socialAccountId, account.id), eq(engagementItems.externalId, "cm-1")));
    expect(item).toMatchObject({ kind: "comment", authorHandle: "ana", postExternalId: "media-1" });
    const rows = await db.select().from(directMessages).where(eq(directMessages.socialAccountId, account.id));
    expect(rows.find((r) => r.kind === "private_reply")).toMatchObject({ status: "sent", contactExternalId: "igsid-of-cm-1", commentExternalId: "cm-1" });
    // The follow-up waits; nobody messaged, so Instagram's window never opened and it's cancelled.
    expect(rows.find((r) => r.kind === "follow_up")?.status).toBe("scheduled");
    const r = await sendDueFollowUps(new Date(Date.now() + 3 * HOUR));
    expect(r).toMatchObject({ sent: 0, cancelled: 1 });
    expect(sent).toHaveLength(1);
  });

  it("ignores comments without the keyword and the account's own comments", async () => {
    const sent: { to: MessageRecipient; text: string }[] = [];
    setAdaptersForTesting({ instagram: fakeInstagram(sent) });
    const { igId } = await igSetup();
    await runWebhookTasks((await ingestInstagramWebhook(commentEvent(igId, "cm-2", "Love the guidelines"))).tasks);
    await runWebhookTasks((await ingestInstagramWebhook(commentEvent(igId, "cm-3", "guide", { id: igId, username: "brand" }))).tasks);
    expect(sent).toHaveLength(0);
  });

  it("delivers on a DM keyword, then follows up only inside the window and only without a reply", async () => {
    const sent: { to: MessageRecipient; text: string }[] = [];
    setAdaptersForTesting({ instagram: fakeInstagram(sent) });
    const { ws, account, igId } = await igSetup();

    const ev = await ingestInstagramWebhook(dmEvent(igId, "mid-1", "igsid-bo", "guide"));
    expect(ev.messages).toBe(1);
    await runWebhookTasks(ev.tasks);
    expect(sent).toEqual([{ to: { userId: "igsid-bo" }, text: "here it is: https://me.dev/guide" }]);

    // Our own send coming back as an echo is stored as outgoing and triggers nothing.
    const echo = await ingestInstagramWebhook(dmEvent(igId, "mid-echo", "igsid-bo", "hello from the app", { echo: true }));
    await runWebhookTasks(echo.tasks);
    expect(sent).toHaveLength(1);

    const due = await sendDueFollowUps(new Date(Date.now() + 3 * HOUR));
    expect(due).toMatchObject({ sent: 1, cancelled: 0 });
    expect(sent[1]).toEqual({ to: { userId: "igsid-bo" }, text: "Did the guide help?" });

    // Someone who replied after the delivery gets no automatic follow-up.
    await runWebhookTasks((await ingestInstagramWebhook(dmEvent(igId, "mid-2", "igsid-cy", "GUIDE"))).tasks);
    await ingestInstagramWebhook(dmEvent(igId, "mid-3", "igsid-cy", "thanks!", { at: Date.now() + 1000 }));
    const second = await sendDueFollowUps(new Date(Date.now() + 3 * HOUR));
    expect(second).toMatchObject({ sent: 0, cancelled: 1 });

    // The inbox shows both conversations, and a manual reply works inside the window.
    const threads = await listThreads(ws.workspaceId);
    expect(threads.map((th) => th.contact).sort()).toEqual(["igsid-bo", "igsid-cy"]);
    expect(threads.every((th) => th.windowOpenUntil)).toBe(true);
    await sendManualMessage({ ...ws }, { accountId: account.id, contactExternalId: "igsid-cy", text: "Glad it helped" });
    const thread = await getThread(ws.workspaceId, account.id, "igsid-cy");
    expect(thread.messages.map((m) => `${m.direction}:${m.kind}`).sort()).toEqual(["in:message", "in:message", "out:delivery", "out:follow_up", "out:manual"]);
    expect(thread.messages[0]).toMatchObject({ direction: "in", text: "GUIDE" });
    expect(thread.messages.find((m) => m.kind === "follow_up")?.status).toBe("cancelled");
  });

  it("refuses manual messages outside the 24-hour window", async () => {
    setAdaptersForTesting({ instagram: fakeInstagram([]) });
    const { ws, account, igId } = await igSetup();
    await ingestInstagramWebhook(dmEvent(igId, "old-1", "igsid-old", "hi", { at: Date.now() - 30 * HOUR }));
    await expect(sendManualMessage(ws, { accountId: account.id, contactExternalId: "igsid-old", text: "late" })).rejects.toMatchObject({ status: 409 });
  });

  it("draft rules wait for approval", async () => {
    const sent: { to: MessageRecipient; text: string }[] = [];
    setAdaptersForTesting({ instagram: fakeInstagram(sent) });
    const { ws, account, igId } = await igSetup("draft");
    await runWebhookTasks((await ingestInstagramWebhook(commentEvent(igId, "cm-9", "guide"))).tasks);
    expect(sent).toHaveLength(0);
    const [draft] = await db.select().from(directMessages).where(and(eq(directMessages.socialAccountId, account.id), eq(directMessages.status, "draft")));
    expect(draft).toMatchObject({ kind: "private_reply", commentExternalId: "cm-9" });
    await sendDraft(ws, draft!.id);
    expect(sent).toEqual([{ to: { commentId: "cm-9" }, text: "ana, here it is: https://me.dev/guide" }]);
    await expect(sendDraft(ws, draft!.id)).rejects.toMatchObject({ status: 409 });
  });

  it("sends nothing without the messaging permission", async () => {
    const sent: { to: MessageRecipient; text: string }[] = [];
    setAdaptersForTesting({ instagram: fakeInstagram(sent) });
    const { account, igId } = await igSetup();
    await db.update((await import("@/server/db/schema")).socialAccounts).set({ grantedScopes: ["instagram_business_basic"] }).where(eq((await import("@/server/db/schema")).socialAccounts.id, account.id));
    await runWebhookTasks((await ingestInstagramWebhook(commentEvent(igId, "cm-10", "guide"))).tasks);
    expect(sent).toHaveLength(0);
  });
});

describe("publishing options and warnings", () => {
  it("passes the version's options to the platform and records post-publish warnings", async () => {
    const ws = await seedUserWorkspace(db);
    const acct = await seedAccount(db, ws.workspaceId, "linkedin");
    let got: PublishInput | null = null;
    setAdaptersForTesting({
      linkedin: { ...baseAdapter("linkedin"), publish: async (i) => ((got = i), { externalPostId: "urn:li:share:1", url: null, warnings: ["The first comment wasn't posted: denied"] }) },
    });
    const content = await createContent(ws, {
      title: "Launch",
      body: "Body",
      hashtags: [],
      tags: [],
      aiGenerated: false,
      isTemplate: false,
      mediaIds: [],
      variants: [{ platform: "linkedin", body: "Hello", hashtags: [], includeMedia: true, aiGenerated: false, options: { firstComment: "More in the comments" } }],
    });
    const { jobs } = await createPublishingJobs({ ...ws, correlationId: crypto.randomUUID() }, { contentId: content.id, targets: [{ socialAccountId: acct.id }], mode: "now", timezone: "UTC" });
    expect(await executePublishingJob(jobs[0]!.id, { workerId: "t" })).toMatchObject({ state: "published" });
    expect(got!.options).toEqual({ firstComment: "More in the comments" });
    const [job] = await db.select().from(publishingJobs).where(eq(publishingJobs.id, jobs[0]!.id));
    expect(job).toMatchObject({ status: "published", lastErrorCode: "published_with_warnings" });
    expect(job!.payloadSnapshot?.options).toEqual({ firstComment: "More in the comments" });
    const notes = await db.select().from(notifications).where(eq(notifications.workspaceId, ws.workspaceId));
    expect(notes.some((n) => /with a problem/.test(n.title))).toBe(true);
  });

  it("rejects an Instagram story with two files before anything is created", async () => {
    const ws = await seedUserWorkspace(db);
    const acct = await seedAccount(db, ws.workspaceId, "instagram");
    const ids: string[] = [];
    for (const n of [1, 2]) {
      const [m] = await db
        .insert(mediaAssets)
        .values({ workspaceId: ws.workspaceId, kind: "image", mimeType: "image/jpeg", sizeBytes: 3, storageKey: `media/${ws.workspaceId}/s${n}.jpg`, originalFilename: `s${n}.jpg`, sha256: `s${n}` })
        .returning();
      ids.push(m!.id);
    }
    const content = await createContent(ws, {
      title: "Story",
      body: "",
      hashtags: [],
      tags: [],
      aiGenerated: false,
      isTemplate: false,
      mediaIds: ids,
      variants: [{ platform: "instagram", body: "", hashtags: [], includeMedia: true, aiGenerated: false, options: { igFormat: "story" } }],
    });
    await expect(createPublishingJobs({ ...ws, correlationId: crypto.randomUUID() }, { contentId: content.id, targets: [{ socialAccountId: acct.id }], mode: "now", timezone: "UTC" })).rejects.toMatchObject({
      code: "preflight_failed",
    });
  });
});

describe("website feed", () => {
  it("publishes feed-only and serves the post as JSON Feed and RSS with permanent media", async () => {
    const ws = await seedUserWorkspace(db);
    const feedKey = "f".repeat(24);
    const acct = await seedAccount(db, ws.workspaceId, "webhook", {
      accountType: "website",
      tokenExpiresAt: null,
      metadata: { feedKey, siteUrl: "https://me.dev", postUrlTemplate: "https://me.dev/blog/{slug}" },
    });
    const key = `media/${ws.workspaceId}/cover.jpg`;
    t.mem.set(key, Buffer.from([255, 216, 255]));
    const [m] = await db
      .insert(mediaAssets)
      .values({ workspaceId: ws.workspaceId, kind: "image", mimeType: "image/jpeg", sizeBytes: 3, storageKey: key, originalFilename: "cover.jpg", sha256: "c", altText: "Cover" })
      .returning();
    const content = await createContent(ws, {
      title: "Internal label",
      body: "",
      hashtags: [],
      tags: [],
      aiGenerated: false,
      isTemplate: false,
      mediaIds: [m!.id],
      variants: [{ platform: "webhook", body: "First paragraph.\n\nSecond one #ship", hashtags: [], includeMedia: true, aiGenerated: false, options: { title: "Hello world" } }],
    });
    const { jobs } = await createPublishingJobs({ ...ws, correlationId: crypto.randomUUID() }, { contentId: content.id, targets: [{ socialAccountId: acct.id }], mode: "now", timezone: "UTC" });
    const res = await executePublishingJob(jobs[0]!.id, { workerId: "t" });
    const slug = `hello-world-${jobs[0]!.id.replace(/-/g, "").slice(0, 6)}`;
    expect(res).toMatchObject({ state: "published", url: `https://me.dev/blog/${slug}` });

    const feed = (await loadFeed(feedKey))!;
    expect(feed.items).toHaveLength(1);
    expect(feed.items[0]).toMatchObject({ title: "Hello world", slug, tags: ["ship"], html: "<p>First paragraph.</p>\n<p>Second one #ship</p>" });
    expect(feed.items[0]!.media[0]).toMatchObject({ id: m!.id, altText: "Cover", url: expect.stringContaining(`/api/public/site/${feedKey}/media/${m!.id}`) });
    const json = toJsonFeed(feed);
    expect(json).toMatchObject({ version: "https://jsonfeed.org/version/1.1", home_page_url: "https://me.dev", items: [{ title: "Hello world", url: `https://me.dev/blog/${slug}` }] });
    const rss = toRss(feed);
    expect(rss).toContain("<title>Hello world</title>");
    expect(rss).toContain('<enclosure url="');

    expect((await feedMedia(feedKey, m!.id))?.id).toBe(m!.id);
    expect(await feedMedia(feedKey, crypto.randomUUID())).toBeNull();
    expect(await feedMedia("g".repeat(24), m!.id)).toBeNull();
    expect(await loadFeed("nope")).toBeNull();
  });
});

resetEnvCache();

describe("keyword DMs only go to people who asked after the rule existed", () => {
  it("never DMs comments made before the rule was created", async () => {
    const sent: { to: MessageRecipient; text: string }[] = [];
    setAdaptersForTesting({ instagram: fakeInstagram(sent) });
    const { igId } = await igSetup();
    const old = { object: "instagram", entry: [{ id: igId, time: Math.floor((Date.now() - 2 * HOUR) / 1000), changes: [{ field: "comments", value: { id: "cm-old", text: "guide", from: { id: "u9", username: "zed" }, media: { id: "media-1" } } }] }] };
    await runWebhookTasks((await ingestInstagramWebhook(old)).tasks);
    expect(sent).toHaveLength(0);
  });
});
