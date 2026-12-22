import { deletePreset } from "@/server/content/presets";
import { apiRoute, uuidParam } from "@/server/http/handler";

export const DELETE = apiRoute<{ id: string }>({ role: "editor" }, async ({ params, workspace }) => {
  await deletePreset(workspace.id, uuidParam(params.id));
  return { ok: true };
});
