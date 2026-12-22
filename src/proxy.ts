import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Optimistic route guard: bounce visitors without a session cookie away from app pages.
 * Real authorization happens server-side on every page and API call (requirePageContext /
 * apiRoute); this only avoids rendering protected shells for signed-out users.
 */
const APP_PREFIXES = [
  "/dashboard",
  "/onboarding",
  "/accounts",
  "/compose",
  "/setup",
  "/inbox",
  "/mail",
  "/channels",
  "/calendar",
  "/queue",
  "/planning",
  "/media",
  "/bio",
  "/history",
  "/analytics",
  "/brand",
  "/settings",
  "/admin",
];

/**
 * Strict, nonce-based CSP for the signed-in app and auth pages (they are dynamic anyway). Marketing
 * pages stay statically rendered for speed and keep the static policy from next.config.ts. Next.js
 * reads the nonce from the request's CSP header and stamps it on its own scripts.
 */
function withNonceCsp(req: NextRequest): NextResponse {
  const nonce = btoa(crypto.randomUUID());
  const dev = process.env.NODE_ENV !== "production";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' https://challenges.cloudflare.com${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "frame-src https://challenges.cloudflare.com",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
  const headers = new Headers(req.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", csp);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set("Content-Security-Policy", csp);
  return res;
}

const NONCE_PREFIXES = [...APP_PREFIXES, "/sign-in", "/sign-up", "/forgot-password", "/reset-password", "/invite"];

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const hasSession = Boolean(getSessionCookie(req, { cookiePrefix: "flowt" }));
  if (APP_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`)) && !hasSession) {
    const url = new URL("/sign-in", req.url);
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  if ((pathname === "/sign-in" || pathname === "/sign-up") && hasSession) {
    return NextResponse.redirect(new URL("/dashboard", req.url));
  }
  if (NONCE_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return withNonceCsp(req);
  return NextResponse.next();
}

export const config = {
  // API routes are excluded so request bodies (uploads) are never buffered by the proxy.
  matcher: ["/((?!api|_next/static|_next/image|images|favicon.ico).*)"],
};
