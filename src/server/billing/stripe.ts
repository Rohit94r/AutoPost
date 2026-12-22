import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { audit } from "@/server/audit";
import { db } from "@/server/db";
import { stripeEvents, subscriptionRecords, workspaces } from "@/server/db/schema";
import { env } from "@/server/env";
import { AppError, badRequest, notConfigured } from "@/server/errors";
import { logger } from "@/server/logger";
import type { PlanId } from "@/lib/plans";

export const billingEnabled = () => {
  // Read directly: static pages call this at build time, when the server secrets env() requires may be absent.
  const e = process.env;
  return Boolean(e.STRIPE_SECRET_KEY && e.STRIPE_WEBHOOK_SECRET && e.STRIPE_PRICE_PRO && e.STRIPE_PRICE_TEAM);
};

const priceFor = (plan: Exclude<PlanId, "free">) => (plan === "pro" ? env().STRIPE_PRICE_PRO : env().STRIPE_PRICE_TEAM)!;
export const planForPrice = (priceId: string | undefined): PlanId | null => {
  const e = env();
  if (priceId && priceId === e.STRIPE_PRICE_PRO) return "pro";
  if (priceId && priceId === e.STRIPE_PRICE_TEAM) return "team";
  return null;
};

type Form = Record<string, string | undefined>;

let fetchImpl: typeof fetch = (...a) => fetch(...a);
export const setStripeFetchForTesting = (f: typeof fetch | undefined) => {
  fetchImpl = f ?? ((...a) => fetch(...a));
};

async function stripe<T>(path: string, form: Form): Promise<T> {
  if (!billingEnabled()) throw notConfigured("Billing");
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(form)) if (v !== undefined) body.set(k, v);
  const res = await fetchImpl(`https://api.stripe.com/v1/${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env().STRIPE_SECRET_KEY}`, "Content-Type": "application/x-www-form-urlencoded" },
    body,
    signal: AbortSignal.timeout(15_000),
  });
  const data = (await res.json().catch(() => null)) as (T & { error?: { message?: string } }) | null;
  if (!res.ok || !data) {
    logger.error({ status: res.status, path }, "stripe request failed");
    throw new AppError(502, "billing_error", data?.error?.message ?? "The billing provider rejected the request.");
  }
  return data;
}

async function ensureCustomer(ctx: { workspaceId: string; email: string }) {
  const [ws] = await db.select({ id: workspaces.id, name: workspaces.name, customer: workspaces.stripeCustomerId }).from(workspaces).where(eq(workspaces.id, ctx.workspaceId));
  if (ws?.customer) return ws.customer;
  const c = await stripe<{ id: string }>("customers", { email: ctx.email, name: ws?.name, "metadata[workspaceId]": ctx.workspaceId });
  await db.update(workspaces).set({ stripeCustomerId: c.id }).where(eq(workspaces.id, ctx.workspaceId));
  return c.id;
}

export async function createCheckout(ctx: { workspaceId: string; userId: string; email: string }, plan: "pro" | "team") {
  const customer = await ensureCustomer(ctx);
  const base = env().APP_BASE_URL;
  const s = await stripe<{ url: string }>("checkout/sessions", {
    mode: "subscription",
    customer,
    client_reference_id: ctx.workspaceId,
    "line_items[0][price]": priceFor(plan),
    "line_items[0][quantity]": "1",
    "metadata[workspaceId]": ctx.workspaceId,
    "subscription_data[metadata][workspaceId]": ctx.workspaceId,
    success_url: `${base}/settings/usage?billing=success`,
    cancel_url: `${base}/settings/usage?billing=cancelled`,
    allow_promotion_codes: "true",
  });
  await audit({ workspaceId: ctx.workspaceId, actorUserId: ctx.userId, action: "billing.checkout_started", metadata: { plan } });
  return { url: s.url };
}

export async function createPortal(ctx: { workspaceId: string }) {
  const [ws] = await db.select({ customer: workspaces.stripeCustomerId }).from(workspaces).where(eq(workspaces.id, ctx.workspaceId));
  if (!ws?.customer) throw badRequest("There is no billing account for this workspace yet. Subscribe to a plan first.");
  const s = await stripe<{ url: string }>("billing_portal/sessions", { customer: ws.customer, return_url: `${env().APP_BASE_URL}/settings/usage` });
  return { url: s.url };
}

/** Stripe-Signature: t=<unix>,v1=<hmac sha256 of "t.body">. Rejects bad signatures and anything outside the replay window. */
export function verifyStripeSignature(raw: string, header: string | null, secret: string, now = Date.now(), toleranceSec = 300) {
  if (!header) return false;
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=", 2) as [string, string]));
  const t = Number(parts.t);
  if (!Number.isFinite(t) || Math.abs(now / 1000 - t) > toleranceSec) return false;
  const expected = createHmac("sha256", secret).update(`${parts.t}.${raw}`).digest();
  const candidates = header.split(",").filter((p) => p.startsWith("v1=")).map((p) => Buffer.from(p.slice(3), "hex"));
  return candidates.some((c) => c.length === expected.length && timingSafeEqual(c, expected));
}

interface StripeEvent {
  id: string;
  type: string;
  data: { object: Record<string, unknown> };
}

const ACTIVE = new Set(["active", "trialing", "past_due"]);

async function applyPlan(workspaceId: string, plan: PlanId, rec: { status: string; ref?: string; periodEnd?: number }) {
  const [ws] = await db.select({ plan: workspaces.plan }).from(workspaces).where(eq(workspaces.id, workspaceId));
  if (!ws) return;
  await db.update(workspaces).set({ plan }).where(eq(workspaces.id, workspaceId));
  await db.insert(subscriptionRecords).values({ workspaceId, plan, status: rec.status, provider: "stripe", providerReference: rec.ref ?? null, currentPeriodEnd: rec.periodEnd ? new Date(rec.periodEnd * 1000) : null });
  await audit({ workspaceId, action: "billing.plan_changed", metadata: { from: ws.plan, to: plan, status: rec.status } });
}

async function workspaceFor(obj: Record<string, unknown>): Promise<string | null> {
  const meta = obj.metadata as Record<string, string> | undefined;
  const fromMeta = meta?.workspaceId ?? (obj.client_reference_id as string | undefined);
  if (fromMeta) {
    const [w] = await db.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.id, fromMeta));
    if (w) return w.id;
  }
  const customer = obj.customer as string | undefined;
  if (customer) {
    const [w] = await db.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.stripeCustomerId, customer));
    if (w) return w.id;
  }
  return null;
}

/** Processes a verified event exactly once (event id is a primary key) and keeps workspaces.plan in sync. */
export async function handleStripeEvent(event: StripeEvent): Promise<{ duplicate: boolean }> {
  const inserted = await db.insert(stripeEvents).values({ id: event.id, type: event.type }).onConflictDoNothing().returning({ id: stripeEvents.id });
  if (!inserted.length) return { duplicate: true };
  try {
    const obj = event.data.object;
    if (event.type === "checkout.session.completed") {
      const wsId = await workspaceFor(obj);
      if (wsId && obj.customer) await db.update(workspaces).set({ stripeCustomerId: obj.customer as string }).where(and(eq(workspaces.id, wsId)));
      // The plan itself is set by the subscription event, which carries the price.
    } else if (event.type.startsWith("customer.subscription.")) {
      const wsId = await workspaceFor(obj);
      if (!wsId) {
        logger.warn({ type: event.type }, "stripe subscription event for unknown workspace");
        return { duplicate: false };
      }
      const status = String(obj.status ?? "");
      const items = (obj.items as { data?: { price?: { id?: string } }[] } | undefined)?.data;
      const plan = planForPrice(items?.[0]?.price?.id);
      const live = event.type !== "customer.subscription.deleted" && ACTIVE.has(status);
      await applyPlan(wsId, live && plan ? plan : "free", { status, ref: obj.id as string, periodEnd: obj.current_period_end as number | undefined });
    }
  } catch (err) {
    // Allow Stripe's retry to reprocess this event.
    await db.delete(stripeEvents).where(eq(stripeEvents.id, event.id));
    throw err;
  }
  return { duplicate: false };
}
