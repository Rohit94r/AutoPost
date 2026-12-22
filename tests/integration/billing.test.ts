import { createHmac } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/server/db";
import { subscriptionRecords, workspaces } from "@/server/db/schema";
import { resetEnvCache } from "@/server/env";
import { billingEnabled, createCheckout, createPortal, handleStripeEvent, setStripeFetchForTesting, verifyStripeSignature } from "@/server/billing/stripe";
import { createTestDb, seedUserWorkspace } from "../helpers/db";

let t: Awaited<ReturnType<typeof createTestDb>>;
let db: Database;
beforeAll(async () => {
  Object.assign(process.env, { STRIPE_SECRET_KEY: "sk_test_x", STRIPE_WEBHOOK_SECRET: "whsec_test", STRIPE_PRICE_PRO: "price_pro", STRIPE_PRICE_TEAM: "price_team" });
  resetEnvCache();
  t = await createTestDb();
  db = t.db;
});
afterAll(async () => {
  for (const k of ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_PRO", "STRIPE_PRICE_TEAM"]) delete process.env[k];
  resetEnvCache();
  setStripeFetchForTesting(undefined);
  await t.close();
});

const sign = (body: string, t0: number, secret = "whsec_test") => `t=${t0},v1=${createHmac("sha256", secret).update(`${t0}.${body}`).digest("hex")}`;

describe("stripe webhook signature", () => {
  const body = '{"id":"evt_1"}';
  const now = 1_800_000_000_000;
  it("accepts a valid signature inside the window", () => {
    expect(billingEnabled()).toBe(true);
    expect(verifyStripeSignature(body, sign(body, now / 1000), "whsec_test", now)).toBe(true);
  });
  it("rejects tampering, wrong secrets, missing headers and replays", () => {
    expect(verifyStripeSignature(`${body} `, sign(body, now / 1000), "whsec_test", now)).toBe(false);
    expect(verifyStripeSignature(body, sign(body, now / 1000, "other"), "whsec_test", now)).toBe(false);
    expect(verifyStripeSignature(body, null, "whsec_test", now)).toBe(false);
    expect(verifyStripeSignature(body, sign(body, now / 1000 - 3600), "whsec_test", now)).toBe(false);
  });
});

describe("stripe plan sync", () => {
  const sub = (id: string, type: string, wsId: string, status: string, price = "price_pro") => ({
    id,
    type,
    data: { object: { id: "sub_1", customer: "cus_1", status, metadata: { workspaceId: wsId }, current_period_end: 1_900_000_000, items: { data: [{ price: { id: price } }] } } },
  });
  it("upgrades on an active subscription, once per event id, and downgrades on cancel", async () => {
    const { workspaceId } = await seedUserWorkspace(db, { plan: "free" });
    expect((await handleStripeEvent(sub("evt_a", "customer.subscription.created", workspaceId, "active"))).duplicate).toBe(false);
    expect((await handleStripeEvent(sub("evt_a", "customer.subscription.created", workspaceId, "active"))).duplicate).toBe(true);
    expect((await db.select().from(workspaces).where(eq(workspaces.id, workspaceId)))[0]!.plan).toBe("pro");
    await handleStripeEvent(sub("evt_b", "customer.subscription.updated", workspaceId, "active", "price_team"));
    expect((await db.select().from(workspaces).where(eq(workspaces.id, workspaceId)))[0]!.plan).toBe("team");
    await handleStripeEvent(sub("evt_c", "customer.subscription.updated", workspaceId, "past_due", "price_team"));
    expect((await db.select().from(workspaces).where(eq(workspaces.id, workspaceId)))[0]!.plan).toBe("team"); // grace period
    await handleStripeEvent(sub("evt_d", "customer.subscription.deleted", workspaceId, "canceled", "price_team"));
    expect((await db.select().from(workspaces).where(eq(workspaces.id, workspaceId)))[0]!.plan).toBe("free");
    expect((await db.select().from(subscriptionRecords).where(eq(subscriptionRecords.workspaceId, workspaceId))).length).toBe(4);
  });
  it("ignores unknown prices and unknown workspaces", async () => {
    const { workspaceId } = await seedUserWorkspace(db, { plan: "pro" });
    await handleStripeEvent(sub("evt_e", "customer.subscription.updated", workspaceId, "active", "price_unknown"));
    expect((await db.select().from(workspaces).where(eq(workspaces.id, workspaceId)))[0]!.plan).toBe("free");
    await expect(handleStripeEvent(sub("evt_f", "customer.subscription.updated", "00000000-0000-0000-0000-000000000000", "active"))).resolves.toEqual({ duplicate: false });
  });
});

describe("checkout and portal", () => {
  it("creates a customer once and sends workspace metadata; portal needs a customer", async () => {
    const calls: { url: string; body: string }[] = [];
    setStripeFetchForTesting((async (url: string, init: { body: URLSearchParams }) => {
      calls.push({ url, body: init.body.toString() });
      const id = url.includes("customers") ? { id: "cus_new" } : { url: "https://checkout.stripe.test/s" };
      return new Response(JSON.stringify(id), { status: 200 });
    }) as unknown as typeof fetch);
    const { userId, workspaceId } = await seedUserWorkspace(db, { plan: "free" });
    await expect(createPortal({ workspaceId })).rejects.toThrow(/Subscribe/);
    const r = await createCheckout({ workspaceId, userId, email: "a@example.test" }, "pro");
    expect(r.url).toBe("https://checkout.stripe.test/s");
    await createCheckout({ workspaceId, userId, email: "a@example.test" }, "team");
    expect(calls.filter((c) => c.url.endsWith("/customers"))).toHaveLength(1);
    const checkout = calls.find((c) => c.url.includes("checkout/sessions"))!;
    expect(checkout.body).toContain(`client_reference_id=${workspaceId}`);
    expect(checkout.body).toContain("line_items%5B0%5D%5Bprice%5D=price_pro");
    expect(await createPortal({ workspaceId })).toEqual({ url: "https://checkout.stripe.test/s" });
  });
});
