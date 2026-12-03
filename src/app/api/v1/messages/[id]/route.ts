import { apiRoute, uuidParam } from "@/server/http/handler";
import { discardDraft, sendDraft } from "@/server/messaging/service";
import { RATE_LIMITS } from "@/server/rate-limit";

/** POST: approve and send a drafted delivery. DELETE: discard a draft or a pending follow-up. */
export const POST = apiRoute<{ id: string }>({ rateLimit: RATE_LIMITS.publish }, async ({ req, params, user, workspace }) => {
  const message = await sendDraft({ workspaceId: workspace.id, userId: user.id, req }, uuidParam(params.id));
  return { message };
});

export const DELETE = apiRoute<{ id: string }>({}, async ({ params, workspace }) => {
  await discardDraft(workspace.id, uuidParam(params.id));
  return { ok: true };
});
