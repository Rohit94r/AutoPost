import { limitPublic } from "@/server/http/public";
import { RATE_LIMITS } from "@/server/rate-limit";
import { NextResponse, type NextRequest } from "next/server";
import { loadFeed, toRss } from "@/server/website/feed";

export const dynamic = "force-dynamic";

/** Public RSS 2.0 of a "Your website" connection (for static-site generators and feed readers). */
export async function GET(req: NextRequest, { params }: { params: Promise<{ feedKey: string }> }) {
  const limited = await limitPublic(req, RATE_LIMITS.publicFeed);
  if (limited) return limited;
  const { feedKey } = await params;
  const limit = Number(req.nextUrl.searchParams.get("limit") ?? 50) || 50;
  const feed = await loadFeed(feedKey, limit);
  if (!feed) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(toRss(feed), {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=60, s-maxage=120, stale-while-revalidate=600",
    },
  });
}
