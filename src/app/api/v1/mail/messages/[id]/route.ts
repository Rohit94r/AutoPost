import { z } from "zod";
import { apiRoute, parseJson, uuidParam } from "@/server/http/handler";
import { approveMessage, dismissMessage, regenerateDraft } from "@/server/mail/service";
import { RATE_LIMITS } from "@/server/rate-limit";

export const maxDuration = 60;

const action = z.discriminatedUnion("action", [
  /** Send the prepared reply, optionally after editing it. */
  z.object({ action: z.literal("send"), body: z.string().max(10_000).optional() }),
  z.object({ action: z.literal("dismiss") }),
  z.object({ action: z.literal("regenerate") }),
]);

export const POST = apiRoute<{ id: string }>({ rateLimit: RATE_LIMITS.ai }, async ({ req, params, user, workspace, correlationId }) => {
  const id = uuidParam(params.id);
  const ctx = { workspaceId: workspace.id, userId: user.id, req, correlationId };
  const input = await parseJson(req, action);
  if (input.action === "send") await approveMessage(ctx, id, input.body);
  else if (input.action === "dismiss") await dismissMessage(ctx, id);
  else return regenerateDraft(ctx, id);
  return { ok: true };
});
