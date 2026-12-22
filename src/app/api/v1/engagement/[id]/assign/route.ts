import { assignInput, assignItem } from "@/server/engagement/extras";
import { apiRoute, parseJson, uuidParam } from "@/server/http/handler";

export const POST = apiRoute<{ id: string }>({ role: "editor" }, async ({ req, params, user, workspace }) => {
  await assignItem({ workspaceId: workspace.id, userId: user.id }, uuidParam(params.id), (await parseJson(req, assignInput)).userId);
  return { ok: true };
});
