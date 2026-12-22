import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/server/db";
import { engagementItems, workspaceMembers } from "@/server/db/schema";
import { assignItem, createSavedReply, deleteSavedReply, getNote, listSavedReplies, saveNote } from "@/server/engagement/extras";
import { listInbox, inboxQuery } from "@/server/engagement/service";
import { createTestDb, seedAccount, seedUserWorkspace } from "../helpers/db";

let t: Awaited<ReturnType<typeof createTestDb>>;
let db: Database;
beforeAll(async () => {
  t = await createTestDb();
  db = t.db;
});
afterAll(async () => t.close());

async function item(workspaceId: string, accountId: string, over: Partial<typeof engagementItems.$inferInsert> = {}) {
  const [row] = await db.insert(engagementItems).values({ workspaceId, socialAccountId: accountId, platform: "instagram", externalId: crypto.randomUUID(), text: "hi", occurredAt: new Date(), authorHandle: "Fan", ...over }).returning();
  return row!;
}

describe("inbox assignment, saved replies, notes", () => {
  it("assigns only to workspace members and filters by assignee/SLA/sentiment", async () => {
    const a = await seedUserWorkspace(db);
    const b = await seedUserWorkspace(db);
    const acct = await seedAccount(db, a.workspaceId, "instagram");
    const fresh = await item(a.workspaceId, acct.id);
    const old = await item(a.workspaceId, acct.id, { occurredAt: new Date(Date.now() - 48 * 3600_000), sentiment: "negative" });
    await assignItem({ workspaceId: a.workspaceId, userId: a.userId }, old.id, a.userId);
    await expect(assignItem({ workspaceId: a.workspaceId, userId: a.userId }, fresh.id, b.userId)).rejects.toThrow(/member/);
    await expect(assignItem({ workspaceId: b.workspaceId, userId: b.userId }, fresh.id, b.userId)).rejects.toThrow(/not found/i);
    const q = (o: object) => inboxQuery.parse({ status: "all", ...o });
    expect((await listInbox(a.workspaceId, q({ assignee: "me" }), a.userId)).items.map((i) => i.id)).toEqual([old.id]);
    expect((await listInbox(a.workspaceId, q({ assignee: "unassigned" }), a.userId)).items.map((i) => i.id)).toEqual([fresh.id]);
    expect((await listInbox(a.workspaceId, q({ waitingHours: 24 }), a.userId)).items.map((i) => i.id)).toEqual([old.id]);
    expect((await listInbox(a.workspaceId, q({ sentiment: "negative" }), a.userId)).items).toHaveLength(1);
    void workspaceMembers;
  });
  it("keeps saved replies and contact notes workspace-private", async () => {
    const a = await seedUserWorkspace(db);
    const b = await seedUserWorkspace(db);
    const r = await createSavedReply({ workspaceId: a.workspaceId, userId: a.userId }, { title: "Thanks", body: "Thank you!" });
    expect(await listSavedReplies(b.workspaceId)).toHaveLength(0);
    await expect(deleteSavedReply(b.workspaceId, r.id)).rejects.toThrow();
    await saveNote({ workspaceId: a.workspaceId, userId: a.userId }, { platform: "instagram", handle: "@Fan", note: "VIP" });
    await saveNote({ workspaceId: a.workspaceId, userId: a.userId }, { platform: "instagram", handle: "fan", note: "VIP customer" });
    expect((await getNote(a.workspaceId, "instagram", "FAN")).note).toBe("VIP customer");
    expect((await getNote(b.workspaceId, "instagram", "fan")).note).toBe("");
  });
});

describe("composer presets", () => {
  it("saves, upserts and isolates presets", async () => {
    const { savePreset, listPresets, deletePreset, presetInput } = await import("@/server/content/presets");
    const a = await seedUserWorkspace(db);
    const b = await seedUserWorkspace(db);
    const ctx = { workspaceId: a.workspaceId, userId: a.userId };
    await savePreset(ctx, presetInput.parse({ kind: "hashtags", name: "Launch", hashtags: ["#launch", "saas"] }));
    const p = await savePreset(ctx, presetInput.parse({ kind: "hashtags", name: "Launch", hashtags: ["launch"] }));
    expect(await listPresets(a.workspaceId)).toHaveLength(1);
    expect(p.hashtags).toEqual(["launch"]);
    expect(() => presetInput.parse({ kind: "utm", name: "x", utm: {} })).toThrow();
    expect(await listPresets(b.workspaceId)).toHaveLength(0);
    await expect(deletePreset(b.workspaceId, p.id)).rejects.toThrow();
  });
});

describe("notification email + weekly summary", () => {
  it("emails opted-in users for failures only, once per dedupe key", async () => {
    const mailer = await import("@/server/mailer");
    const sent: string[] = [];
    const orig = process.env.RESEND_API_KEY;
    process.env.RESEND_API_KEY = "re_test";
    const { resetEnvCache } = await import("@/server/env");
    resetEnvCache();
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (_u: unknown, init: { body: string }) => {
      sent.push(JSON.parse(init.body).subject);
      return new Response("{}", { status: 200 });
    }) as typeof fetch;
    try {
      const { notify } = await import("@/server/notifications/service");
      const a = await seedUserWorkspace(db);
      expect(mailer.emailConfigured()).toBe(true);
      await notify({ workspaceId: a.workspaceId, type: "publish_failed", title: "Post failed", dedupeKey: "k1" });
      await notify({ workspaceId: a.workspaceId, type: "publish_failed", title: "Post failed", dedupeKey: "k1" });
      await notify({ workspaceId: a.workspaceId, type: "document_ready", title: "Doc ready", dedupeKey: "k2" });
      expect(sent).toEqual(["FLOWT: Post failed"]);
      const { users } = await import("@/server/db/schema");
      const { eq } = await import("drizzle-orm");
      await db.update(users).set({ emailNotifications: false }).where(eq(users.id, a.userId));
      await notify({ workspaceId: a.workspaceId, type: "publish_failed", title: "Another", dedupeKey: "k3" });
      expect(sent).toHaveLength(1);
    } finally {
      globalThis.fetch = realFetch;
      if (orig === undefined) delete process.env.RESEND_API_KEY;
      else process.env.RESEND_API_KEY = orig;
      resetEnvCache();
    }
  });
});

describe("media library", () => {
  it("filters by folder/tag/search/unused and keeps edits workspace-scoped", async () => {
    const { listMedia, updateMedia, mediaFacets } = await import("@/server/media/service");
    const { mediaAssets } = await import("@/server/db/schema");
    const a = await seedUserWorkspace(db);
    const b = await seedUserWorkspace(db);
    const mk = async (ws: string, name: string) => (await db.insert(mediaAssets).values({ workspaceId: ws, kind: "image", mimeType: "image/png", sizeBytes: 1, storageKey: `media/${ws}/${name}`, originalFilename: name, sha256: name }).returning())[0]!;
    const m1 = await mk(a.workspaceId, "launch-hero.png");
    await mk(a.workspaceId, "team.png");
    const other = await mk(b.workspaceId, "secret.png");
    await updateMedia(a.workspaceId, m1.id, { folder: "Launch", tags: ["Hero", "hero", "q4"], altText: "A rocket" });
    expect((await listMedia(a.workspaceId, { folder: "Launch" })).map((m) => m.originalFilename)).toEqual(["launch-hero.png"]);
    expect((await listMedia(a.workspaceId, { tag: "q4" })).length).toBe(1);
    expect((await listMedia(a.workspaceId, { q: "rocket" })).length).toBe(1);
    expect((await listMedia(a.workspaceId, { q: "100%_" })).length).toBe(0);
    expect((await listMedia(a.workspaceId, { folder: "__none" })).map((m) => m.originalFilename)).toEqual(["team.png"]);
    expect((await listMedia(a.workspaceId, { unused: true })).length).toBe(2);
    expect(await mediaFacets(a.workspaceId)).toEqual({ folders: ["Launch"], tags: ["hero", "q4"] });
    await expect(updateMedia(a.workspaceId, other.id, { folder: "x" })).rejects.toThrow(/not found/i);
  });
  it("computes crop rectangles", async () => {
    const { cropRect } = await import("@/components/media/media-library");
    expect(cropRect(2000, 1000, 1)).toEqual({ x: 500, y: 0, w: 1000, h: 1000 });
    expect(cropRect(1000, 2000, 4 / 5, 0.5, 0)).toEqual({ x: 0, y: 0, w: 1000, h: 1250 });
  });
});

describe("link in bio", () => {
  it("validates, hides drafts, blocks slug theft and unsafe urls", async () => {
    const { saveBio, getPublicBio, bioInput } = await import("@/server/bio/service");
    const a = await seedUserWorkspace(db);
    const b = await seedUserWorkspace(db);
    const base = { title: "Acme", bio: "", links: [{ label: "Site", url: "https://acme.test" }], published: false };
    expect(bioInput.safeParse({ ...base, slug: "admin" }).success).toBe(false);
    expect(bioInput.safeParse({ ...base, slug: "ok-name", links: [{ label: "x", url: "javascript:alert(1)" }] }).success).toBe(false);
    await saveBio({ workspaceId: a.workspaceId, userId: a.userId }, bioInput.parse({ ...base, slug: "acme-co" }));
    expect(await getPublicBio("acme-co")).toBeNull();
    await saveBio({ workspaceId: a.workspaceId, userId: a.userId }, bioInput.parse({ ...base, slug: "acme-co", published: true }));
    expect((await getPublicBio("ACME-co"))?.title).toBe("Acme");
    await expect(saveBio({ workspaceId: b.workspaceId, userId: b.userId }, bioInput.parse({ ...base, slug: "acme-co" }))).rejects.toThrow(/taken/i);
  });
});
