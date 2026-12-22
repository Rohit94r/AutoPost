import { apiRoute, parseJson, uuidParam } from "@/server/http/handler";
import { deleteFeed, feedPatch, updateFeed } from "@/server/planning/feeds";

type P = { id: string };

export const PATCH = apiRoute<P>({ role: "admin" }, async ({ req, params, user, workspace }) => ({
  feed: await updateFeed({ workspaceId: workspace.id, userId: user.id }, uuidParam(params.id), await parseJson(req, feedPatch)),
}));

export const DELETE = apiRoute<P>({ role: "admin" }, async ({ params, user, workspace }) => {
  await deleteFeed({ workspaceId: workspace.id, userId: user.id }, uuidParam(params.id));
  return { ok: true };
});
