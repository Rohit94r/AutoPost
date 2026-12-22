import "server-only";
import { NextResponse } from "next/server";
import { enforceRateLimit, type RateLimitRule } from "@/server/rate-limit";
import { AppError } from "@/server/errors";

/** Best-effort client IP behind a proxy (first X-Forwarded-For hop). Used only as a rate-limit key. */
export function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return fwd || req.headers.get("x-real-ip") || "unknown";
}

/**
 * Per-IP rate limit for unauthenticated endpoints (public media, feeds, webhooks, auth).
 * Returns a ready 429 response when exceeded, otherwise null.
 */
export async function limitPublic(req: Request, rule: RateLimitRule, cors: Record<string, string> = {}): Promise<NextResponse | null> {
  try {
    await enforceRateLimit(rule, clientIp(req));
    return null;
  } catch (err) {
    if (err instanceof AppError && err.status === 429) {
      const retry = (err.details as { retryAfterSec?: number } | undefined)?.retryAfterSec ?? 60;
      return NextResponse.json({ error: { code: "rate_limited", message: "Too many requests. Slow down." } }, { status: 429, headers: { ...cors, "Retry-After": String(retry) } });
    }
    throw err;
  }
}
