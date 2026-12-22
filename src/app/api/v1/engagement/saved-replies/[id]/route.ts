import { deleteSavedReply } from "@/server/engagement/extras";
import { apiRoute, uuidParam } from "@/server/http/handler";

export const DELETE = apiRoute<{ id: string }>({ role: "editor" }, async ({ params, workspace }) => {
  await deleteSavedReply(workspace.id, uuidParam(params.id));
  return { ok: true };
});
