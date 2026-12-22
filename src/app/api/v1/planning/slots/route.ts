import { NextResponse } from "next/server";
import { apiRoute, parseJson } from "@/server/http/handler";
import { addSlots, listSlots, slotInput } from "@/server/planning/slots";

export const GET = apiRoute({}, async ({ workspace }) => ({ slots: await listSlots(workspace.id) }));

export const POST = apiRoute({ role: "editor" }, async ({ req, user, workspace }) => {
  const slots = await addSlots({ workspaceId: workspace.id, userId: user.id }, await parseJson(req, slotInput));
  return NextResponse.json({ slots }, { status: 201 });
});
