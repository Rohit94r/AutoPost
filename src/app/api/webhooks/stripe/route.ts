import { NextResponse } from "next/server";
import { handleStripeEvent, verifyStripeSignature } from "@/server/billing/stripe";
import { env } from "@/server/env";
import { limitPublic } from "@/server/http/public";
import { RATE_LIMITS } from "@/server/rate-limit";

export const dynamic = "force-dynamic";

/** Stripe webhook: raw-body HMAC with a 5-minute replay window, then exactly-once processing by event id. */
export async function POST(req: Request) {
  const limited = await limitPublic(req, RATE_LIMITS.webhook);
  if (limited) return limited;
  const secret = env().STRIPE_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "not_configured" }, { status: 503 });
  const raw = await req.text();
  if (!verifyStripeSignature(raw, req.headers.get("stripe-signature"), secret)) return NextResponse.json({ error: "invalid_signature" }, { status: 400 });
  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  if (!event?.id || !event?.type) return NextResponse.json({ error: "invalid_event" }, { status: 400 });
  const r = await handleStripeEvent(event);
  return NextResponse.json({ received: true, duplicate: r.duplicate });
}
