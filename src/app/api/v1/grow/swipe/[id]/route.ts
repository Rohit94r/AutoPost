import { deleteSwipeItem } from "@/server/grow/service";
import { apiRoute, uuidParam } from "@/server/http/handler";

type P = { id: string };

export const DELETE = apiRoute<P>({}, async ({ params, workspace }) => {
  await deleteSwipeItem(workspace.id, uuidParam(params.id));
  return { ok: true };
});
