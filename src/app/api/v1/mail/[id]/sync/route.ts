import { apiRoute, uuidParam } from "@/server/http/handler";
import { syncNow } from "@/server/mail/service";
import { RATE_LIMITS } from "@/server/rate-limit";

export const maxDuration = 60;

/** "Check now": read new mail and answer what is due. */
export const POST = apiRoute<{ id: string }>({ rateLimit: RATE_LIMITS.publish }, async ({ params, user, workspace, correlationId }) =>
  syncNow({ workspaceId: workspace.id, userId: user.id, correlationId }, uuidParam(params.id)),
);
