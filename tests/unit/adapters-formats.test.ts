import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { resetEnvCache } from "@/server/env";
import { setDnsLookupForTesting, setPlatformFetchForTesting } from "@/server/platforms/http";
import { InstagramAdapter } from "@/server/platforms/instagram";
import { LinkedInAdapter } from "@/server/platforms/linkedin";
import type { PreparedMedia } from "@/server/platforms/types";
import { WebhookAdapter } from "@/server/platforms/webhook";
import { XAdapter } from "@/server/platforms/x";

type Call = { url: string; init: RequestInit };
function mockFetch(routes: ((c: Call) => Response | undefined)[]) {
  const calls: Call[] = [];
  setPlatformFetchForTesting(async (input, init) => {
    const c = { url: String(input), init: init ?? {} };
    calls.push(c);
    for (const r of routes) {
      const res = r(c);
      if (res) return res;
    }
    throw new Error(`unmocked ${c.url}`);
  });
  return calls;
}
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
const form = (c: Call) => new URLSearchParams(String(c.init.body));
const media = (id: string, kind: "image" | "video" = "image"): PreparedMedia => ({
  id,
  kind,
  mimeType: kind === "image" ? "image/jpeg" : "video/mp4",
  sizeBytes: 3,
  width: 10,
  height: 10,
  altText: null,
  load: async () => Buffer.from([1, 2, 3]),
  publicUrl: async () => `https://media.example.test/${id}`,
});

beforeAll(() => {
  Object.assign(process.env, { LINKEDIN_CLIENT_ID: "li", LINKEDIN_CLIENT_SECRET: "s", INSTAGRAM_APP_ID: "ig", INSTAGRAM_APP_SECRET: "s", X_CLIENT_ID: "x", X_CLIENT_SECRET: "s" });
  resetEnvCache();
});
afterEach(() => {
  setPlatformFetchForTesting(undefined);
  setDnsLookupForTesting(undefined);
});

describe("Instagram formats", () => {
  const acct = { externalAccountId: "1789", accountType: "business", metadata: {} };
  const base = [
    (c: Call) => (c.url.includes("content_publishing_limit") ? json({ data: [] }) : undefined),
    (c: Call) => (c.url.includes("?fields=status_code") ? json({ status_code: "FINISHED" }) : undefined),
    (c: Call) => (c.url.endsWith("/media_publish") ? json({ id: "media1" }) : undefined),
    (c: Call) => (c.url.includes("fields=permalink") ? json({ permalink: "https://www.instagram.com/p/x/" }) : undefined),
  ];

  it("publishes a carousel: one container per file, then the carousel, then a first comment", async () => {
    let n = 0;
    const calls = mockFetch([
      ...base,
      (c) => (c.url.endsWith("/1789/media") ? json({ id: `c${++n}` }) : undefined),
      (c) => (c.url.endsWith("/media1/comments") ? json({ id: "cm1" }) : undefined),
    ]);
    const res = await new InstagramAdapter().publish({ accessToken: "t", account: acct, text: "Swipe", media: [media("a"), media("b", "video")], options: { firstComment: "#build #ship" } });
    expect(res).toMatchObject({ externalPostId: "media1", warnings: [] });
    const creates = calls.filter((c) => c.url.endsWith("/1789/media")).map(form);
    expect(creates[0]!.get("is_carousel_item")).toBe("true");
    expect(creates[1]!.get("media_type")).toBe("VIDEO");
    expect(creates[2]!.get("media_type")).toBe("CAROUSEL");
    expect(creates[2]!.get("children")).toBe("c1,c2");
    expect(creates[2]!.get("caption")).toBe("Swipe");
    expect(form(calls.find((c) => c.url.endsWith("/media1/comments"))!).get("message")).toBe("#build #ship");
  });

  it("publishes a story without a caption and never comments on it", async () => {
    const calls = mockFetch([...base, (c) => (c.url.endsWith("/1789/media") ? json({ id: "s1" }) : undefined)]);
    await new InstagramAdapter().publish({ accessToken: "t", account: acct, text: "ignored", media: [media("a")], options: { igFormat: "story", firstComment: "nope" } });
    const create = form(calls.find((c) => c.url.endsWith("/1789/media"))!);
    expect(create.get("media_type")).toBe("STORIES");
    expect(create.get("caption")).toBeNull();
    expect(calls.some((c) => c.url.includes("/comments"))).toBe(false);
  });

  it("keeps the post when the first comment fails", async () => {
    mockFetch([...base, (c) => (c.url.endsWith("/1789/media") ? json({ id: "c1" }) : undefined), (c) => (c.url.endsWith("/comments") ? json({ error: { message: "nope", code: 10 } }, 403) : undefined)]);
    const res = await new InstagramAdapter().publish({ accessToken: "t", account: acct, text: "Hi", media: [media("a")], options: { firstComment: "hello" } });
    expect(res.externalPostId).toBe("media1");
    expect(res.warnings?.[0]).toMatch(/first comment/);
  });

  it("sends a private reply to a comment and maps the 24-hour window error", async () => {
    const calls = mockFetch([(c) => (c.url.endsWith("/1789/messages") ? json({ recipient_id: "igsid-1", message_id: "mid-1" }) : undefined)]);
    const r = await new InstagramAdapter().sendDirectMessage({ accessToken: "t", account: acct, to: { commentId: "cm9" }, text: "Here it is" });
    expect(r).toEqual({ externalId: "mid-1", recipientId: "igsid-1" });
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ recipient: { comment_id: "cm9" }, message: { text: "Here it is" } });
    mockFetch([() => json({ error: { message: "This message is sent outside of allowed window.", code: 10, error_subcode: 2534022 } }, 400)]);
    await expect(new InstagramAdapter().sendDirectMessage({ accessToken: "t", account: acct, to: { userId: "u" }, text: "late" })).rejects.toMatchObject({ kind: "validation", opts: { code: "outside_window" } });
  });
});

describe("X threads", () => {
  const acct = { externalAccountId: "99", accountType: "user", username: "me", metadata: {} };

  it("chains every post as a reply to the previous one, then the first reply", async () => {
    let id = 100;
    const calls = mockFetch([(c) => (c.url.endsWith("/2/tweets") ? json({ data: { id: String(++id) } }, 201) : undefined)]);
    const res = await new XAdapter().publish({ accessToken: "t", account: acct, text: "One\n---\nTwo\n---\nThree", media: [], options: { firstComment: "Link: https://x.dev" } });
    const bodies = calls.map((c) => JSON.parse(String(c.init.body)));
    expect(bodies.map((b) => b.text)).toEqual(["One", "Two", "Three", "Link: https://x.dev"]);
    expect(bodies[0].reply).toBeUndefined();
    expect(bodies.slice(1).map((b) => b.reply.in_reply_to_tweet_id)).toEqual(["101", "102", "103"]);
    expect(res).toMatchObject({ externalPostId: "101", url: "https://x.com/me/status/101", warnings: [] });
  });

  it("reports a broken thread as a warning, never a failed (retried) post", async () => {
    let n = 0;
    mockFetch([(c) => (c.url.endsWith("/2/tweets") ? (++n === 2 ? json({ detail: "boom" }, 400) : json({ data: { id: String(n) } }, 201)) : undefined)]);
    const res = await new XAdapter().publish({ accessToken: "t", account: acct, text: "A\n---\nB\n---\nC", media: [] });
    expect(res.externalPostId).toBe("1");
    expect(res.warnings?.[0]).toMatch(/stopped after post 1 of 3/);
  });
});

describe("LinkedIn", () => {
  const acct = { externalAccountId: "urn:li:person:abc", accountType: "member", username: "me", metadata: {} };

  it("posts several images as a multi-image post and adds the first comment", async () => {
    let img = 0;
    const calls = mockFetch([
      (c) => (c.url.includes("images?action=initializeUpload") ? json({ value: { uploadUrl: "https://www.linkedin.com/dms-uploads/x", image: `urn:li:image:${++img}` } }) : undefined),
      (c) => (c.url.includes("dms-uploads") ? new Response(null, { status: 201 }) : undefined),
      (c) => (c.url.endsWith("/rest/posts") ? new Response(null, { status: 201, headers: { "x-restli-id": "urn:li:share:7" } }) : undefined),
      (c) => (c.url.includes("/socialActions/") ? new Response(null, { status: 201 }) : undefined),
    ]);
    const res = await new LinkedInAdapter().publish({ accessToken: "t", account: acct, text: "Album", media: [media("a"), media("b"), media("c")], options: { firstComment: "Details below" } });
    const post = JSON.parse(String(calls.find((c) => c.url.endsWith("/rest/posts"))!.init.body));
    expect(post.content.multiImage.images.map((i: { id: string }) => i.id)).toEqual(["urn:li:image:1", "urn:li:image:2", "urn:li:image:3"]);
    const comment = calls.find((c) => c.url.includes("/socialActions/"))!;
    expect(decodeURIComponent(comment.url)).toContain("urn:li:share:7");
    expect(JSON.parse(String(comment.init.body))).toMatchObject({ actor: "urn:li:person:abc", object: "urn:li:share:7", message: { text: "Details below" } });
    expect(res.warnings).toEqual([]);
  });

  it("turns a link into a card with the page's title and drops the bare URL", async () => {
    setDnsLookupForTesting(async () => [{ address: "93.184.216.34" }]);
    const calls = mockFetch([
      (c) => (c.url === "https://blog.example.com/post" ? new Response('<meta property="og:title" content="My post"><meta property="og:description" content="Why">', { headers: { "content-type": "text/html" } }) : undefined),
      (c) => (c.url.endsWith("/rest/posts") ? new Response(null, { status: 201, headers: { "x-restli-id": "urn:li:share:8" } }) : undefined),
    ]);
    await new LinkedInAdapter().publish({ accessToken: "t", account: acct, text: "Read this\n\nhttps://blog.example.com/post", media: [], linkUrl: "https://blog.example.com/post" });
    const post = JSON.parse(String(calls.find((c) => c.url.endsWith("/rest/posts"))!.init.body));
    expect(post.content.article).toEqual({ source: "https://blog.example.com/post", title: "My post", description: "Why" });
    expect(post.commentary).toBe("Read this");
  });
});

describe("Your website", () => {
  it("connects feed-only with just the site address", async () => {
    const r = await new WebhookAdapter().connectWithCredentials({ siteUrl: "https://me.dev/", postUrlTemplate: "https://me.dev/blog/{slug}" });
    expect(r.profiles[0]).toMatchObject({ displayName: "me.dev", accountType: "website", metadata: { siteUrl: "https://me.dev", postUrlTemplate: "https://me.dev/blog/{slug}" } });
    expect(String(r.profiles[0]!.metadata!.feedKey)).toMatch(/^[A-Za-z0-9_-]{24}$/);
    await expect(new WebhookAdapter().connectWithCredentials({})).rejects.toThrow(/website address/);
    await expect(new WebhookAdapter().connectWithCredentials({ siteUrl: "https://me.dev", postUrlTemplate: "https://me.dev/blog" })).rejects.toThrow(/\{slug\}/);
  });

  it("publishes feed-only without any network call and returns the post link", async () => {
    const calls = mockFetch([]);
    const id = "0f2c9a1e-1111-2222-3333-444455556666";
    const res = await new WebhookAdapter().publish({
      accessToken: "feed-only",
      account: { externalAccountId: "w", accountType: "website", metadata: { feedKey: "k".repeat(24), postUrlTemplate: "https://me.dev/blog/{slug}" } },
      text: "Hello world\nmore",
      media: [],
      title: "Untitled post",
      idempotencyKey: id,
    });
    expect(calls).toHaveLength(0);
    expect(res).toEqual({ externalPostId: id, url: "https://me.dev/blog/hello-world-0f2c9a" });
  });

  it("pushes a rich, signed payload when an endpoint is set", async () => {
    setDnsLookupForTesting(async () => [{ address: "93.184.216.34" }]);
    const calls = mockFetch([(c) => (c.url === "https://me.dev/api/flowt" ? json({ url: "https://me.dev/p/1" }) : undefined)]);
    const res = await new WebhookAdapter().publish({
      accessToken: "secret-secret-secret",
      account: { externalAccountId: "w", accountType: "website", metadata: { url: "https://me.dev/api/flowt", feedKey: "k".repeat(24) } },
      text: "Shipped #build",
      media: [media("0f2c9a1e-aaaa-bbbb-cccc-444455556666")],
      title: "Launch day",
      idempotencyKey: "job-1",
    });
    const body = JSON.parse(String(calls[0]!.init.body));
    expect(body).toMatchObject({ event: "post.published", title: "Launch day", slug: "launch-day-job1", tags: ["build"], html: "<p>Shipped #build</p>" });
    expect(body.media[0].url).toMatch(/\/api\/public\/site\/k{24}\/media\/0f2c9a1e-/);
    expect((calls[0]!.init.headers as Record<string, string>)["X-FLOWT-Signature"]).toMatch(/^sha256=[0-9a-f]{64}$/);
    expect(res.url).toBe("https://me.dev/p/1");
  });
});
