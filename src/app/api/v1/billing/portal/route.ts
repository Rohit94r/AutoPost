import { createPortal } from "@/server/billing/stripe";
import { apiRoute } from "@/server/http/handler";
import { RATE_LIMITS } from "@/server/rate-limit";

export const POST = apiRoute({ role: "admin", rateLimit: RATE_LIMITS.oauth }, async ({ workspace }) => createPortal({ workspaceId: workspace.id }));
