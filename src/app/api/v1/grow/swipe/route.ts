import { NextResponse } from "next/server";
import { z } from "zod";
import { addSwipeItems, swipeInput, swipeReport } from "@/server/grow/service";
import { apiRoute, parseJson } from "@/server/http/handler";
import { RATE_LIMITS } from "@/server/rate-limit";

export const GET = apiRoute({}, async ({ workspace }) => swipeReport(workspace.id));

const body = z.object({ items: z.array(swipeInput).min(1).max(200) });

/** Save hand-captured reels. There is no API for competitor views, so the rows come from the user. */
export const POST = apiRoute({ rateLimit: RATE_LIMITS.default }, async ({ req, user, workspace }) => {
  const input = await parseJson(req, body);
  return NextResponse.json(await addSwipeItems({ workspaceId: workspace.id, userId: user.id }, input.items), { status: 201 });
});
