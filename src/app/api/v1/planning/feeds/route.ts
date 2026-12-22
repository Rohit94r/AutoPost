import { NextResponse } from "next/server";
import { apiRoute, parseJson } from "@/server/http/handler";
import { createFeed, feedInput, listFeeds } from "@/server/planning/feeds";

export const GET = apiRoute({}, async ({ workspace }) => ({ feeds: await listFeeds(workspace.id) }));

export const POST = apiRoute({ role: "admin" }, async ({ req, user, workspace }) => {
  const feed = await createFeed({ workspaceId: workspace.id, userId: user.id }, await parseJson(req, feedInput));
  return NextResponse.json({ feed }, { status: 201 });
});
