import { NextResponse } from "next/server";
import { storage } from "@/server/storage";
import { feedMedia } from "@/server/website/feed";

export const dynamic = "force-dynamic";

/**
 * Permanent link to an image or video of a post on a website feed. Only files attached to posts
 * published to that feed are reachable; nothing else in the workspace is.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ feedKey: string; mediaId: string }> }) {
  const { feedKey, mediaId } = await params;
  const media = await feedMedia(feedKey, mediaId);
  if (!media) return new NextResponse("Not found", { status: 404 });
  try {
    const { body, size } = await storage().stream(media.storageKey);
    return new NextResponse(body, {
      headers: {
        "Content-Type": media.mimeType,
        ...(size !== null ? { "Content-Length": String(size) } : {}),
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "public, max-age=86400, s-maxage=604800",
      },
    });
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
}
