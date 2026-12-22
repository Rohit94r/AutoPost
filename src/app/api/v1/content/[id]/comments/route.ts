import { NextResponse } from "next/server";
import { addComment, commentInput, listComments } from "@/server/content/review";
import { apiRoute, parseJson, uuidParam } from "@/server/http/handler";

type P = { id: string };

export const GET = apiRoute<P>({}, async ({ params, workspace }) => ({ comments: await listComments(workspace.id, uuidParam(params.id)) }));

export const POST = apiRoute<P>({ role: "editor" }, async ({ req, params, user, workspace }) => {
  const comment = await addComment({ workspaceId: workspace.id, userId: user.id }, uuidParam(params.id), await parseJson(req, commentInput));
  return NextResponse.json({ comment }, { status: 201 });
});
