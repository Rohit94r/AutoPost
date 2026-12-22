import { NextResponse } from "next/server";
import { createSavedReply, listSavedReplies, savedReplyInput } from "@/server/engagement/extras";
import { apiRoute, parseJson } from "@/server/http/handler";

export const GET = apiRoute({}, async ({ workspace }) => ({ replies: await listSavedReplies(workspace.id) }));
export const POST = apiRoute({ role: "editor" }, async ({ req, user, workspace }) =>
  NextResponse.json({ reply: await createSavedReply({ workspaceId: workspace.id, userId: user.id }, await parseJson(req, savedReplyInput)) }, { status: 201 }),
);
