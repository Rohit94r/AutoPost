import { apiRoute, parseJson, uuidParam } from "@/server/http/handler";
import { previewInput, previewReply } from "@/server/mail/service";
import { RATE_LIMITS } from "@/server/rate-limit";

export const maxDuration = 60;

/** Dry run: what would auto-reply do with this sample email? Nothing is sent or saved. */
export const POST = apiRoute<{ id: string }>({ rateLimit: RATE_LIMITS.ai }, async ({ req, params, user, workspace, correlationId }) =>
  previewReply({ workspaceId: workspace.id, userId: user.id, correlationId }, uuidParam(params.id), await parseJson(req, previewInput)),
);
