import { NextResponse } from "next/server";
import { apiRoute, parseJson } from "@/server/http/handler";
import { createRule, listRules, recycleInput } from "@/server/planning/recycle";

export const GET = apiRoute({}, async ({ workspace }) => ({ rules: await listRules(workspace.id) }));

export const POST = apiRoute({ role: "admin" }, async ({ req, user, workspace }) => {
  const rule = await createRule({ workspaceId: workspace.id, userId: user.id }, await parseJson(req, recycleInput));
  return NextResponse.json({ rule }, { status: 201 });
});
