import { apiRoute, parseJson, uuidParam } from "@/server/http/handler";
import { deleteMedia, mediaPatch, updateMedia } from "@/server/media/service";

type P = { id: string };

/** Alt text, folder and tags. Editors and up. */
export const PATCH = apiRoute<P>({ role: "editor" }, async ({ req, params, workspace }) => ({
  media: await updateMedia(workspace.id, uuidParam(params.id), await parseJson(req, mediaPatch)),
}));

export const DELETE = apiRoute<P>({ role: "editor" }, async ({ req, params, user, workspace }) => {
  await deleteMedia({ workspaceId: workspace.id, userId: user.id, id: uuidParam(params.id), req });
  return { ok: true };
});
