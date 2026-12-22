import { apiRoute, uuidParam } from "@/server/http/handler";
import { removeSlot } from "@/server/planning/slots";

export const DELETE = apiRoute<{ id: string }>({ role: "editor" }, async ({ params, user, workspace }) => {
  await removeSlot({ workspaceId: workspace.id, userId: user.id }, uuidParam(params.id));
  return { ok: true };
});
