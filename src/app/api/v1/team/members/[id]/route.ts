import { apiRoute, parseJson, uuidParam } from "@/server/http/handler";
import { changeRole, removeMember, roleInput } from "@/server/workspaces/team";

type P = { id: string };
export const PATCH = apiRoute<P>({ role: "admin" }, async ({ req, params, user, workspace }) => {
  await changeRole({ workspaceId: workspace.id, userId: user.id }, uuidParam(params.id), (await parseJson(req, roleInput)).role);
  return { ok: true };
});
export const DELETE = apiRoute<P>({ role: "admin" }, async ({ params, user, workspace }) => {
  await removeMember({ workspaceId: workspace.id, userId: user.id }, uuidParam(params.id));
  return { ok: true };
});
