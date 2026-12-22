import { NextResponse } from "next/server";
import { apiRoute, parseJson } from "@/server/http/handler";
import { createInvite, inviteInput } from "@/server/workspaces/team";

export const POST = apiRoute({ role: "admin" }, async ({ req, user, workspace }) =>
  NextResponse.json(await createInvite({ workspaceId: workspace.id, userId: user.id, inviterName: user.name }, await parseJson(req, inviteInput)), { status: 201 }),
);
