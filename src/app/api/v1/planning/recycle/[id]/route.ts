import { apiRoute, parseJson, uuidParam } from "@/server/http/handler";
import { deleteRule, recyclePatch, updateRule } from "@/server/planning/recycle";

type P = { id: string };

export const PATCH = apiRoute<P>({ role: "admin" }, async ({ req, params, user, workspace }) => ({
  rule: await updateRule({ workspaceId: workspace.id, userId: user.id }, uuidParam(params.id), await parseJson(req, recyclePatch)),
}));

export const DELETE = apiRoute<P>({ role: "admin" }, async ({ params, user, workspace }) => {
  await deleteRule({ workspaceId: workspace.id, userId: user.id }, uuidParam(params.id));
  return { ok: true };
});
