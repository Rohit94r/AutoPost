import { limitPublic } from "@/server/http/public";
import { RATE_LIMITS } from "@/server/rate-limit";
import { NextResponse, type NextRequest } from "next/server";
import { loadFeed, toJsonFeed } from "@/server/website/feed";

export const dynamic = "force-dynamic";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS" };

/**
 * Public JSON Feed 1.1 of a "Your website" connection. Your site fetches it (at build time or in
 * the browser) and renders the posts its own way. Only published posts appear.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ feedKey: string }> }) {
  const limited = await limitPublic(req, RATE_LIMITS.publicFeed, CORS);
  if (limited) return limited;
  const { feedKey } = await params;
  const limit = Number(req.nextUrl.searchParams.get("limit") ?? 50) || 50;
  const feed = await loadFeed(feedKey, limit);
  if (!feed) return NextResponse.json({ error: "not_found" }, { status: 404, headers: CORS });
  return NextResponse.json(toJsonFeed(feed), {
    headers: { ...CORS, "Content-Type": "application/feed+json; charset=utf-8", "Cache-Control": "public, max-age=60, s-maxage=120, stale-while-revalidate=600" },
  });
}

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}
