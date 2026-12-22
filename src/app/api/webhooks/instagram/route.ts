import { limitPublic } from "@/server/http/public";
import { RATE_LIMITS } from "@/server/rate-limit";
import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { runAutopilot } from "@/server/engagement/service";
import { env } from "@/server/env";
import { runAfterResponse } from "@/server/jobs/after";
import { logger } from "@/server/logger";
import { ingestInstagramWebhook, runWebhookTasks, verifyHubSignature, webhookSecrets } from "@/server/meta/webhooks";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const same = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/**
 * Meta's webhook verification: GET with hub.mode=subscribe, hub.verify_token and hub.challenge.
 * We echo the challenge only when the token matches META_WEBHOOK_VERIFY_TOKEN.
 */
export function GET(req: NextRequest) {
  const token = env().META_WEBHOOK_VERIFY_TOKEN;
  const p = req.nextUrl.searchParams;
  if (!token) return new NextResponse("Set META_WEBHOOK_VERIFY_TOKEN first.", { status: 503 });
  if (p.get("hub.mode") === "subscribe" && same(p.get("hub.verify_token") ?? "", token)) {
    return new NextResponse(p.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return new NextResponse("Forbidden", { status: 403 });
}

/**
 * Comments and messages from Instagram, in real time. Authenticated by the HMAC signature, not a
 * session. Everything is stored before we answer; DMs and AI replies run after the 200 response.
 */
export async function POST(req: Request) {
  const limited = await limitPublic(req, RATE_LIMITS.webhook);
  if (limited) return limited;
  const secrets = webhookSecrets();
  if (!secrets.length) return NextResponse.json({ error: "not_configured" }, { status: 503 });
  const raw = await req.text();
  if (!verifyHubSignature(raw, req.headers.get("x-hub-signature-256"), secrets)) {
    return NextResponse.json({ error: "invalid_signature" }, { status: 401 });
  }
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  const { comments, messages, tasks } = await ingestInstagramWebhook(payload);
  if (comments || messages) logger.info({ comments, messages }, "instagram webhook");
  const work = async () => {
    await runWebhookTasks(tasks);
    if (comments) await runAutopilot();
  };
  if (tasks.length || comments) {
    if (!runAfterResponse("instagram-webhook", work)) await work();
  }
  return NextResponse.json({ ok: true });
}
