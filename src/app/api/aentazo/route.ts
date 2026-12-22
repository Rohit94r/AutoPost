import { limitPublic } from "@/server/http/public";
import { RATE_LIMITS } from "@/server/rate-limit";
// app/api/aentazo/route.ts — Aentazo calls this when content is published
import { createHmac, timingSafeEqual } from "node:crypto";
import { revalidatePath, revalidateTag } from "next/cache";

export const runtime = "nodejs";

function validSignature(raw: string, header: string | null, secret: string) {
  if (!header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", secret).update(raw).digest("hex");
  const given = header.slice("sha256=".length);
  if (given.length !== expected.length) return false;
  try {
    return timingSafeEqual(Buffer.from(given, "hex"), Buffer.from(expected, "hex"));
  } catch {
    return false;
  }
}

export async function POST(req: Request) {
  const limited = await limitPublic(req, RATE_LIMITS.webhook);
  if (limited) return limited;
  const secret = process.env.AENTAZO_WEBHOOK_SECRET;
  if (!secret) {
    return Response.json({ error: "AENTAZO_WEBHOOK_SECRET not set" }, { status: 500 });
  }

  const raw = await req.text(); // verify the RAW body, before parsing
  // X-Aentazo-Signature: sha256=<hex HMAC of the raw body>
  if (!validSignature(raw, req.headers.get("x-aentazo-signature"), secret)) {
    return Response.json({ error: "invalid signature" }, { status: 401 });
  }

  let event: { event?: string; content?: { slug?: string } };
  try {
    event = JSON.parse(raw) as { event?: string; content?: { slug?: string } };
  } catch {
    return Response.json({ error: "invalid json" }, { status: 400 });
  }

  // Revalidate blog pages and cached Aentazo fetches
  revalidateTag("aentazo", "max");
  revalidatePath("/blog");
  if (event.content?.slug) {
    revalidatePath(`/blog/${event.content.slug}`);
  }
  return Response.json({ ok: true, event: event.event ?? "unknown" });
}
