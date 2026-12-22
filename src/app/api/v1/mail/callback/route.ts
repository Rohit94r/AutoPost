import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/server/auth/session";
import { env } from "@/server/env";
import { AppError } from "@/server/errors";
import { logger } from "@/server/logger";
import { completeMailConnect } from "@/server/mail/service";
import { PlatformError } from "@/server/platforms/types";

export const dynamic = "force-dynamic";

/**
 * Google's redirect target (top-level navigation): authenticated by the session cookie and the signed,
 * expiring `state` bound to this user, not by Origin. Register {APP_BASE_URL}/api/v1/mail/callback in Google Cloud.
 */
export async function GET(req: NextRequest) {
  const back = (path: string, q: Record<string, string>) => {
    const u = new URL(path, env().APP_BASE_URL);
    for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v);
    return NextResponse.redirect(u);
  };
  const session = await getSession();
  if (!session) return back("/sign-in", { error: "Sign in again to finish connecting your mailbox." });
  const sp = req.nextUrl.searchParams;
  const denied = sp.get("error");
  if (denied) return back("/mail", { error: denied === "access_denied" ? "Connection cancelled." : `Connection failed: ${(sp.get("error_description") ?? denied).slice(0, 200)}` });
  const code = sp.get("code");
  const state = sp.get("state");
  if (!code || !state) return back("/mail", { error: "Missing authorization code." });
  const correlationId = crypto.randomUUID();
  try {
    const r = await completeMailConnect({ state, code, userId: session.user.id, req, correlationId });
    return back("/mail", { connected: r.email });
  } catch (err) {
    logger.warn({ err, correlationId }, "mail oauth callback failed");
    return back("/mail", { error: err instanceof AppError || err instanceof PlatformError ? err.message : "Couldn't connect the mailbox. Please try again." });
  }
}
