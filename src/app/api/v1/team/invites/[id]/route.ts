import { apiRoute, uuidParam } from "@/server/http/handler";
import { revokeInvite } from "@/server/workspaces/team";

export const DELETE = apiRoute<{ id: string }>({ role: "admin" }, async ({ params, user, workspace }) => {
  await revokeInvite({ workspaceId: workspace.id, userId: user.id }, uuidParam(params.id));
  return { ok: true };
});
