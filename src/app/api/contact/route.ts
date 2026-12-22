import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/server/db";
import { contactMessages } from "@/server/db/schema";
import { errorResponse, assertSameOrigin } from "@/server/http/handler";
import { limitPublic } from "@/server/http/public";
import { RATE_LIMITS } from "@/server/rate-limit";

export const dynamic = "force-dynamic";

const body = z.object({
  kind: z.enum(["contact", "plan_interest"]).default("contact"),
  name: z.string().trim().max(100).optional(),
  email: z.string().trim().toLowerCase().email().max(200),
  message: z.string().trim().max(3000).default(""),
  /** Honeypot: humans never fill this. */
  website: z.string().max(200).optional(),
});

/** Public contact / "tell me when paid plans open" form. Same-origin only, rate limited per IP, honeypotted. */
export async function POST(req: Request) {
  const id = crypto.randomUUID();
  try {
    assertSameOrigin(req);
    const limited = await limitPublic(req, RATE_LIMITS.contact);
    if (limited) return limited;
    const input = body.parse(await req.json().catch(() => null));
    if (input.kind === "contact" && input.message.length < 5) return NextResponse.json({ error: { code: "validation_error", message: "Please write a short message." } }, { status: 400 });
    if (!input.website) await db.insert(contactMessages).values({ kind: input.kind, name: input.name || null, email: input.email, message: input.message });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err, id);
  }
}
