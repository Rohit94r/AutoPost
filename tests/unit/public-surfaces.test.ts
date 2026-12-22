import { createHmac } from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it } from "vitest";
import { GET as publicMedia } from "@/app/api/public-media/route";
import { GET as cron } from "@/app/api/cron/tick/route";
import { POST as aentazo } from "@/app/api/aentazo/route";
import { sign } from "@/server/crypto";
import { resetEnvCache } from "@/server/env";
import { verifyHubSignature } from "@/server/meta/webhooks";
import { setStorageForTesting, type StorageDriver } from "@/server/storage";

const KEY = "media/11111111-1111-1111-1111-111111111111/a.png";
const store = (served: string[]): StorageDriver =>
  ({
    stream: async (k: string) => {
      served.push(k);
      return { body: new Blob(["x"]).stream(), size: 1 };
    },
  }) as unknown as StorageDriver;

const url = (key: string, exp: number, sig = sign(`${key}:${exp}`)) =>
  new NextRequest(`http://localhost:3000/api/public-media?key=${encodeURIComponent(key)}&exp=${exp}&sig=${sig}`, { headers: { "x-forwarded-for": `9.9.9.${Math.floor(Math.random() * 250)}` } });
const future = () => Math.floor(Date.now() / 1000) + 600;

afterEach(() => setStorageForTesting(undefined));

describe("/api/public-media", () => {
  it("serves a validly signed media key", async () => {
    const served: string[] = [];
    setStorageForTesting(store(served));
    const res = await publicMedia(url(KEY, future()));
    expect(res.status).toBe(200);
    expect(served).toEqual([KEY]);
  });
  it("rejects tampered signatures, expired links and altered keys", async () => {
    const served: string[] = [];
    setStorageForTesting(store(served));
    const exp = future();
    expect((await publicMedia(url(KEY, exp, "0".repeat(64)))).status).toBe(404);
    expect((await publicMedia(url(KEY, Math.floor(Date.now() / 1000) - 5))).status).toBe(404);
    const other = "media/22222222-2222-2222-2222-222222222222/a.png";
    expect((await publicMedia(url(other, exp, sign(`${KEY}:${exp}`)))).status).toBe(404);
    expect(served).toEqual([]);
  });
  it("never serves documents or traversal paths even when correctly signed", async () => {
    const served: string[] = [];
    setStorageForTesting(store(served));
    const exp = future();
    for (const key of ["documents/11111111-1111-1111-1111-111111111111/x.pdf", "media/../documents/x.pdf", "uploads/11111111-1111-1111-1111-111111111111/x.png", "media/11111111-1111-1111-1111-111111111111/../../x"]) {
      expect((await publicMedia(url(key, exp))).status).toBe(404);
    }
    expect(served).toEqual([]);
  });
  it("rate limits per client IP", async () => {
    setStorageForTesting(store([]));
    const mk = () => new NextRequest("http://localhost:3000/api/public-media?key=x&exp=1&sig=z", { headers: { "x-forwarded-for": "7.7.7.7" } });
    const statuses: number[] = [];
    for (let i = 0; i < 125; i++) statuses.push((await publicMedia(mk())).status);
    expect(statuses.at(-1)).toBe(429);
    expect(statuses[0]).toBe(404);
  });
});

describe("/api/cron/tick", () => {
  it("is closed without a valid bearer secret in production-like config", async () => {
    // CRON_SECRET is unset in tests and NODE_ENV=test, so it is open; setting one must lock it.
    process.env.CRON_SECRET = "s3cret-s3cret-s3cret";
    
    resetEnvCache();
    const bad = await cron(new Request("http://localhost/api/cron/tick", { headers: { authorization: "Bearer nope" } }));
    expect(bad.status).toBe(401);
    const none = await cron(new Request("http://localhost/api/cron/tick"));
    expect(none.status).toBe(401);
    delete process.env.CRON_SECRET;
    resetEnvCache();
  });
});

describe("webhook signatures", () => {
  it("verifies HMAC over the raw body, timing-safe, and rejects tampering", () => {
    const body = '{"entry":[]}';
    const good = `sha256=${createHmac("sha256", "app-secret").update(body).digest("hex")}`;
    expect(verifyHubSignature(body, good, ["app-secret"])).toBe(true);
    expect(verifyHubSignature(`${body} `, good, ["app-secret"])).toBe(false);
    expect(verifyHubSignature(body, good, ["other"])).toBe(false);
    expect(verifyHubSignature(body, null, ["app-secret"])).toBe(false);
    expect(verifyHubSignature(body, "sha256=zz", ["app-secret"])).toBe(false);
  });
  it("aentazo webhook rejects unsigned and wrongly signed requests", async () => {
    process.env.AENTAZO_WEBHOOK_SECRET = "hook-secret";
    const body = JSON.stringify({ event: "published" });
    const mk = (sig?: string) => new Request("http://localhost/api/aentazo", { method: "POST", body, headers: { "x-forwarded-for": `8.8.8.${Math.floor(Math.random() * 250)}`, ...(sig ? { "x-aentazo-signature": sig } : {}) } });
    expect((await aentazo(mk())).status).toBe(401);
    expect((await aentazo(mk("sha256=" + "a".repeat(64)))).status).toBe(401);
    delete process.env.AENTAZO_WEBHOOK_SECRET;
  });
});
