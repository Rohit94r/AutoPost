import { apiRoute } from "@/server/http/handler";
import { startMailConnect } from "@/server/mail/service";
import { RATE_LIMITS } from "@/server/rate-limit";

/** POST /api/v1/mail/connect → { url } to Google's consent screen (read + send mail). */
export const POST = apiRoute({ role: "admin", rateLimit: RATE_LIMITS.oauth }, async ({ user, workspace }) => ({
  url: startMailConnect({ workspaceId: workspace.id, userId: user.id }),
}));
