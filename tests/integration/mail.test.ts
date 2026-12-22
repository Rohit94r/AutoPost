import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { mailSettingsSchema, type MailSettings } from "@/lib/mail";
import { ModelRegistry, setRegistryForTesting } from "@/server/ai/registry";
import type { AIProvider } from "@/server/ai/types";
import { encrypt } from "@/server/crypto";
import type { Database } from "@/server/db";
import { emailMessages, mailboxes } from "@/server/db/schema";
import { fromBase64Url } from "@/server/mail/parse";
import { approveMessage, disconnectMailbox, dismissMessage, listMailboxes, listMessages, messagesQuery, previewReply, runMailAutoReply, runMailbox, syncMailbox, updateMailbox } from "@/server/mail/service";
import { setPlatformFetchForTesting } from "@/server/platforms/http";
import { createTestDb, seedUserWorkspace } from "../helpers/db";

process.env.GOOGLE_CLIENT_ID = "test-client";
process.env.GOOGLE_CLIENT_SECRET = "test-secret";

let t: Awaited<ReturnType<typeof createTestDb>>;
let db: Database;
beforeAll(async () => {
  t = await createTestDb();
  db = t.db;
});
afterAll(async () => t.close());

/* ───────────────────────── Fakes ───────────────────────── */

interface FakeMail {
  id: string;
  threadId?: string;
  from?: string;
  subject?: string;
  body?: string;
  at?: number;
  headers?: Record<string, string>;
  labels?: string[];
}

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64url");
let inbox: FakeMail[] = [];
let sent: { raw: string; threadId: string }[] = [];
let sentInThread: Record<string, number> = {};
let sendStatus: "ok" | "500" | "network" = "ok";
let revoked = 0;

function gmailJson(m: FakeMail) {
  return {
    id: m.id,
    threadId: m.threadId ?? `t-${m.id}`,
    labelIds: m.labels ?? ["INBOX"],
    internalDate: String(m.at ?? Date.now()),
    payload: {
      headers: [
        { name: "From", value: m.from ?? "Jane Doe <jane@customer.com>" },
        { name: "Subject", value: m.subject ?? "Opening hours?" },
        { name: "Message-ID", value: `<${m.id}@customer.com>` },
        ...Object.entries(m.headers ?? {}).map(([name, value]) => ({ name, value })),
      ],
      mimeType: "text/plain",
      body: { data: b64(m.body ?? "Hi, when are you open on Saturdays?") },
    },
  };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function installFakeGoogle() {
  setPlatformFetchForTesting(async (input, init) => {
    const url = new URL(String(input));
    const path = url.pathname;
    if (url.host === "oauth2.googleapis.com" && path === "/revoke") {
      revoked++;
      return json({});
    }
    if (path.endsWith("/messages/send")) {
      if (sendStatus === "network") throw new Error("socket hang up");
      if (sendStatus === "500") return json({ error: { message: "backend error" } }, 500);
      const body = JSON.parse(String(init?.body)) as { raw: string; threadId: string };
      sent.push({ raw: fromBase64Url(body.raw), threadId: body.threadId });
      return json({ id: `sent-${sent.length}`, threadId: body.threadId });
    }
    if (path.includes("/threads/")) {
      const id = decodeURIComponent(path.split("/threads/")[1]!);
      const n = sentInThread[id] ?? 0;
      return json({ messages: n ? [{ labelIds: ["SENT"], internalDate: String(Date.now() + 1000) }] : [] });
    }
    if (path.endsWith("/messages")) {
      // Like Gmail: newest first, honours `after:`, paged.
      const after = Number(url.searchParams.get("q")?.match(/after:(\d+)/)?.[1] ?? 0) * 1000;
      const size = Number(url.searchParams.get("maxResults") ?? 100);
      const start = Number(url.searchParams.get("pageToken") ?? 0);
      const all = inbox.filter((m) => (m.at ?? Date.now()) >= after).sort((a, b) => (b.at ?? Date.now()) - (a.at ?? Date.now()));
      return json({ messages: all.slice(start, start + size).map((m) => ({ id: m.id })), ...(start + size < all.length ? { nextPageToken: String(start + size) } : {}) });
    }
    const m = path.match(/\/messages\/([^/]+)$/);
    if (m) {
      const mail = inbox.find((x) => x.id === decodeURIComponent(m[1]!));
      return mail ? json(gmailJson(mail)) : json({ error: { message: "not found" } }, 404);
    }
    return json({ error: { message: `unexpected ${path}` } }, 500);
  });
}

let aiCalls = 0;
let aiDecision: Record<string, unknown> = {};
function installFakeAI() {
  const p: AIProvider = {
    id: "groq",
    supportsFiles: false,
    isConfigured: () => true,
    generate: async (r) => {
      aiCalls++;
      const out = { shouldReply: true, category: "question", sentiment: "question", needsHuman: false, reply: "We're open Saturdays 10 to 4.", reason: "test", ...aiDecision };
      return { text: JSON.stringify(out), model: r.model, inputTokens: 1, outputTokens: 1, providerRequestId: null, finishReason: "stop" };
    },
  };
  setRegistryForTesting(new ModelRegistry({ groq: p, gemini: { ...p, id: "gemini", isConfigured: () => false } }));
}

async function seedMailbox(workspaceId: string, over: Partial<MailSettings> = {}, row: Partial<typeof mailboxes.$inferInsert> = {}) {
  const hourAgo = new Date(Date.now() - 3600_000);
  const [box] = await db
    .insert(mailboxes)
    .values({
      workspaceId,
      email: `shop-${Math.random().toString(36).slice(2, 8)}@acme.test`,
      displayName: "Shop",
      accessTokenEnc: encrypt("access"),
      refreshTokenEnc: encrypt("refresh"),
      tokenExpiresAt: new Date(Date.now() + 3600_000),
      scopes: [],
      listenFrom: hourAgo,
      syncCursor: hourAgo,
      settings: mailSettingsSchema.parse({ enabled: true, delayMinutes: 0, signature: "Sam\nAcme", ...over }),
      ...row,
    })
    .returning();
  return box!;
}

/** The plain-text body of a sent message (decoded, LF line endings). */
const bodyOf = (raw: string) => Buffer.from(raw.split("\r\n\r\n")[1]!.replace(/\r\n/g, ""), "base64").toString("utf8").replace(/\r\n/g, "\n");
const reload = async (id: string) => (await db.select().from(mailboxes).where(eq(mailboxes.id, id)))[0]!;
const messageOf = async (externalId: string) => (await db.select().from(emailMessages).where(eq(emailMessages.externalId, externalId)))[0]!;

beforeEach(() => {
  inbox = [];
  sent = [];
  sentInThread = {};
  sendStatus = "ok";
  revoked = 0;
  aiCalls = 0;
  aiDecision = {};
  installFakeGoogle();
  installFakeAI();
});
afterEach(() => {
  setPlatformFetchForTesting(undefined);
  setRegistryForTesting(undefined);
});

/* ───────────────────────── Tests ───────────────────────── */

describe("mail auto-reply pipeline", () => {
  it("auto mode sends a threaded, personalised reply marked as automatic", async () => {
    const ws = await seedUserWorkspace(db);
    const box = await seedMailbox(ws.workspaceId, { mode: "auto" });
    inbox = [{ id: "a1", threadId: "thread-a" }];
    const r = await runMailbox(box);
    expect(r).toMatchObject({ synced: 1, handled: 1 });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.threadId).toBe("thread-a");
    const head = sent[0]!.raw.split("\r\n\r\n")[0]!;
    expect(head).toContain("To: jane@customer.com");
    expect(head).toContain("Subject: Re: Opening hours?");
    expect(head).toContain("In-Reply-To: <a1@customer.com>");
    expect(head).toContain("Auto-Submitted: auto-replied");
    const body = bodyOf(sent[0]!.raw);
    expect(body).toBe("Hi Jane,\n\nWe're open Saturdays 10 to 4.\n\nBest regards,\nSam\nAcme");
    expect(await messageOf("a1")).toMatchObject({ status: "replied", repliedBy: "auto", category: "question" });
  });

  it("approve-first mode prepares a draft and sends nothing until a person approves", async () => {
    const ws = await seedUserWorkspace(db);
    const box = await seedMailbox(ws.workspaceId, { mode: "draft" });
    inbox = [{ id: "d1" }];
    await runMailbox(box);
    expect(sent).toHaveLength(0);
    const m = await messageOf("d1");
    expect(m.status).toBe("draft");
    expect(m.draftBody).toContain("We're open Saturdays");

    const ctx = { workspaceId: ws.workspaceId, userId: ws.userId };
    await approveMessage(ctx, m.id, "Hi Jane,\n\nWe open at 9. See you!");
    expect(sent).toHaveLength(1);
    const head = sent[0]!.raw.split("\r\n\r\n")[0]!;
    expect(head).not.toContain("Auto-Submitted"); // a human approved it
    expect(bodyOf(sent[0]!.raw)).toBe("Hi Jane,\n\nWe open at 9. See you!");
    expect(await messageOf("d1")).toMatchObject({ status: "replied", repliedBy: "user", draftBody: null });
    await expect(approveMessage(ctx, m.id)).rejects.toMatchObject({ status: 409 }); // never twice
    expect(sent).toHaveLength(1);
  });

  it("skips newsletters and bots without calling the AI", async () => {
    const ws = await seedUserWorkspace(db);
    const box = await seedMailbox(ws.workspaceId, { mode: "auto" });
    inbox = [
      { id: "n1", headers: { "List-Unsubscribe": "<mailto:u@x.com>" } },
      { id: "n2", from: "noreply@service.com" },
      { id: "n3", headers: { "Auto-Submitted": "auto-replied" } },
      { id: "n4", labels: ["INBOX", "CATEGORY_PROMOTIONS"] },
    ];
    await runMailbox(box);
    expect(aiCalls).toBe(0);
    expect(sent).toHaveLength(0);
    for (const id of ["n1", "n2", "n3", "n4"]) expect((await messageOf(id)).status).toBe("skipped");
  });

  it("only one automatic reply per conversation and per sender per day", async () => {
    const ws = await seedUserWorkspace(db);
    const box = await seedMailbox(ws.workspaceId, { mode: "auto" });
    inbox = [{ id: "c1", threadId: "same" }];
    await runMailbox(box);
    inbox = [{ id: "c1", threadId: "same" }, { id: "c2", threadId: "same", body: "Also, do you ship abroad?" }, { id: "c3", threadId: "other", body: "Different thread, same person" }];
    await runMailbox(await reload(box.id));
    expect(sent).toHaveLength(1);
    expect(await messageOf("c2")).toMatchObject({ status: "skipped", reason: "This conversation was already answered." });
    expect((await messageOf("c3")).reason).toBe("Already replied to this sender today.");
  });

  it("doesn't pile on when you already replied from Gmail", async () => {
    const ws = await seedUserWorkspace(db);
    const box = await seedMailbox(ws.workspaceId, { mode: "auto" });
    sentInThread["mine"] = 1;
    inbox = [{ id: "h1", threadId: "mine" }];
    await runMailbox(box);
    expect(sent).toHaveLength(0);
    expect((await messageOf("h1")).status).toBe("skipped");
  });

  it("holds risky, unsure and upset emails for a person even in automatic mode", async () => {
    const ws = await seedUserWorkspace(db);
    const box = await seedMailbox(ws.workspaceId, { mode: "auto", perSenderPerDay: 5 });
    inbox = [{ id: "r1", from: "a@x.com", body: "I want a refund for my order" }];
    await runMailbox(box);
    expect((await messageOf("r1")).status).toBe("draft");

    aiDecision = { needsHuman: true };
    inbox = [{ id: "r2", from: "b@x.com", body: "Do you do custom engraving?" }];
    await runMailbox(await reload(box.id));
    expect(await messageOf("r2")).toMatchObject({ status: "draft" });

    aiDecision = { sentiment: "negative" };
    inbox = [{ id: "r3", from: "c@x.com", body: "Your service has been disappointing" }];
    await runMailbox(await reload(box.id));
    expect((await messageOf("r3")).reason).toMatch(/upset/);
    expect(sent).toHaveLength(0);
  });

  it("never answers spam or abuse", async () => {
    const ws = await seedUserWorkspace(db);
    const box = await seedMailbox(ws.workspaceId, { mode: "auto" });
    aiDecision = { shouldReply: false, category: "spam", sentiment: "spam", reply: "", reason: "phishing" };
    inbox = [{ id: "s1", from: "x@y.com", body: "You won a prize, click here" }];
    await runMailbox(box);
    expect(await messageOf("s1")).toMatchObject({ status: "skipped", reason: "phishing" });
    expect(sent).toHaveLength(0);
  });

  it("never answers mail from before it was switched on", async () => {
    const ws = await seedUserWorkspace(db);
    const box = await seedMailbox(ws.workspaceId, { mode: "auto" }, { listenFrom: new Date(Date.now() - 60_000), syncCursor: new Date(Date.now() - 60_000) });
    inbox = [{ id: "old1", at: Date.now() - 2 * 3600_000 }];
    const r = await runMailbox(box);
    expect(r.synced).toBe(0);
    expect(sent).toHaveLength(0);
    expect(await db.select().from(emailMessages).where(eq(emailMessages.mailboxId, box.id))).toHaveLength(0);
  });

  it("waits for the reply delay and for business hours", async () => {
    const ws = await seedUserWorkspace(db);
    const delayed = await seedMailbox(ws.workspaceId, { mode: "auto", delayMinutes: 30 });
    inbox = [{ id: "w1" }];
    await runMailbox(delayed);
    expect((await messageOf("w1")).status).toBe("received"); // not due yet
    expect(sent).toHaveLength(0);

    const closed = await seedMailbox(ws.workspaceId, { mode: "auto", businessHours: { enabled: true, timezone: "UTC", days: [0, 1, 2, 3, 4, 5, 6], start: "00:00", end: "00:00" } });
    inbox = [{ id: "w2" }];
    await runMailbox(closed);
    expect((await messageOf("w2")).status).toBe("received"); // closed all day
    expect(sent).toHaveLength(0);
  });

  it("retries a failing send later and never resends an unconfirmed one", async () => {
    const ws = await seedUserWorkspace(db);
    const box = await seedMailbox(ws.workspaceId, { mode: "auto", perSenderPerDay: 5 });
    sendStatus = "500";
    inbox = [{ id: "e1", from: "p@x.com" }];
    await runMailbox(box);
    expect(await messageOf("e1")).toMatchObject({ status: "received", attempts: 1 });

    sendStatus = "network";
    inbox = [{ id: "e2", from: "q@x.com" }];
    await runMailbox(await reload(box.id));
    expect(await messageOf("e2")).toMatchObject({ status: "failed" });
    expect((await messageOf("e2")).reason).toMatch(/Sent folder/);
    expect(sent).toHaveLength(0);
  });

  it("sync is idempotent", async () => {
    const ws = await seedUserWorkspace(db);
    const box = await seedMailbox(ws.workspaceId, { mode: "draft" });
    inbox = [{ id: "i1" }];
    await runMailbox(box);
    await runMailbox(await reload(box.id));
    expect(await db.select().from(emailMessages).where(eq(emailMessages.mailboxId, box.id))).toHaveLength(1);
    expect(aiCalls).toBe(1);
  });

  it("a backlog bigger than one batch or page is read over several runs, losing nothing", async () => {
    const ws = await seedUserWorkspace(db);
    const box = await seedMailbox(ws.workspaceId, { mode: "draft" });
    const start = Date.now() - 50 * 60_000;
    inbox = Array.from({ length: 130 }, (_, i) => ({ id: `bk${i}`, from: `p${i}@customer.com`, at: start + i * 20_000 }));
    for (let i = 0; i < 6; i++) await syncMailbox(await reload(box.id));
    const rows = await db.select({ id: emailMessages.externalId }).from(emailMessages).where(eq(emailMessages.mailboxId, box.id));
    expect(new Set(rows.map((r) => r.id)).size).toBe(130);
  });

  it("the scheduler picks up enabled connected mailboxes only", async () => {
    const ws = await seedUserWorkspace(db);
    await seedMailbox(ws.workspaceId, { mode: "auto" });
    await seedMailbox(ws.workspaceId, { enabled: false });
    await seedMailbox(ws.workspaceId, { mode: "auto" }, { status: "needs_reconnect" });
    inbox = [{ id: "sch1" }];
    const r = await runMailAutoReply();
    expect(r.mailboxes).toBeGreaterThanOrEqual(1);
    expect(r.handled).toBeGreaterThanOrEqual(1);
    expect(sent.length).toBe(1);
    // A second immediate run is a no-op (claimed within the last 90 seconds).
    expect((await runMailAutoReply()).mailboxes).toBe(0);
  });
});

describe("mailbox management", () => {
  it("a settings change keeps every other setting", async () => {
    const ws = await seedUserWorkspace(db);
    const box = await seedMailbox(ws.workspaceId, { mode: "auto", tone: "formal", signature: "Sam", dailyLimit: 7 });
    const ctx = { workspaceId: ws.workspaceId, userId: ws.userId };
    const v = await updateMailbox(ctx, box.id, { settings: { tone: "warm", businessHours: { enabled: true, timezone: "Asia/Kolkata" } } });
    expect(v.settings).toMatchObject({ enabled: true, mode: "auto", tone: "warm", signature: "Sam", dailyLimit: 7, businessHours: { enabled: true, timezone: "Asia/Kolkata", start: "09:00" } });
    await expect(updateMailbox(ctx, box.id, { settings: { businessHours: { timezone: "Mars/Base" } } })).rejects.toMatchObject({ status: 400 });
    await expect(updateMailbox(ctx, box.id, { settings: { brandProfileId: "00000000-0000-4000-8000-000000000000" } })).rejects.toMatchObject({ status: 404 });
  });

  it("switching on starts listening from now, and a reconnect-needed mailbox can't resume", async () => {
    const ws = await seedUserWorkspace(db);
    const box = await seedMailbox(ws.workspaceId, { enabled: false }, { listenFrom: new Date(Date.now() - 5 * 86400_000) });
    const ctx = { workspaceId: ws.workspaceId, userId: ws.userId };
    await updateMailbox(ctx, box.id, { settings: { enabled: true } });
    expect(Date.now() - (await reload(box.id)).listenFrom.getTime()).toBeLessThan(10_000);
    const broken = await seedMailbox(ws.workspaceId, {}, { status: "needs_reconnect" });
    await expect(updateMailbox(ctx, broken.id, { status: "connected" })).rejects.toMatchObject({ status: 409 });
  });

  it("never exposes tokens and isolates workspaces", async () => {
    const a = await seedUserWorkspace(db);
    const b = await seedUserWorkspace(db);
    const box = await seedMailbox(a.workspaceId, { mode: "draft" });
    inbox = [{ id: "iso1" }];
    await runMailbox(box);
    const views = await listMailboxes(a.workspaceId);
    expect(JSON.stringify(views)).not.toMatch(/accessTokenEnc|refreshTokenEnc|access_token/);
    expect(await listMailboxes(b.workspaceId)).toEqual([]);
    const m = await messageOf("iso1");
    const other = { workspaceId: b.workspaceId, userId: b.userId };
    await expect(approveMessage(other, m.id, "hijack")).rejects.toMatchObject({ status: 404 });
    await expect(dismissMessage(other, m.id)).rejects.toMatchObject({ status: 404 });
    await expect(updateMailbox(other, box.id, { settings: { tone: "formal" } })).rejects.toMatchObject({ status: 404 });
    await expect(disconnectMailbox(other, box.id)).rejects.toMatchObject({ status: 404 });
    expect((await listMessages(b.workspaceId, messagesQuery.parse({}))).total).toBe(0);
    const mine = await listMessages(a.workspaceId, messagesQuery.parse({ status: "draft" }));
    expect(mine.items.map((i) => i.id)).toEqual([m.id]);
  });

  it("previews without sending or saving anything", async () => {
    const ws = await seedUserWorkspace(db);
    const box = await seedMailbox(ws.workspaceId, { mode: "auto" });
    const ctx = { workspaceId: ws.workspaceId, userId: ws.userId };
    const p = await previewReply(ctx, box.id, { email: { fromName: "Alex Morgan", fromEmail: "alex@example.com", subject: "Hours?", body: "When are you open?" } });
    expect(p.outcome).toBe("send");
    expect(p.reply).toContain("Hi Alex,");
    const q = await previewReply(ctx, box.id, { settings: { mode: "draft" }, email: { fromName: "Alex", fromEmail: "alex@example.com", subject: "Hours?", body: "When are you open?" } });
    expect(q.outcome).toBe("approve");
    const blocked = await previewReply(ctx, box.id, { settings: { blockedSenders: ["@example.com"] }, email: { fromName: "Alex", fromEmail: "alex@example.com", subject: "Hours?", body: "When are you open?" } });
    expect(blocked.outcome).toBe("skip");
    expect(sent).toHaveLength(0);
    expect(await db.select().from(emailMessages).where(eq(emailMessages.mailboxId, box.id))).toHaveLength(0);
    expect((await reload(box.id)).settings.mode).toBe("auto");
  });

  it("disconnect revokes the grant and removes the mailbox with its mail", async () => {
    const ws = await seedUserWorkspace(db);
    const box = await seedMailbox(ws.workspaceId, { mode: "draft" });
    inbox = [{ id: "del1" }];
    await runMailbox(box);
    await disconnectMailbox({ workspaceId: ws.workspaceId, userId: ws.userId }, box.id);
    expect(revoked).toBe(1);
    expect(await listMailboxes(ws.workspaceId)).toEqual([]);
    expect(await db.select().from(emailMessages).where(eq(emailMessages.mailboxId, box.id))).toHaveLength(0);
  });
});
