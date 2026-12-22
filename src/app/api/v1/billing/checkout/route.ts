import { z } from "zod";
import { createCheckout } from "@/server/billing/stripe";
import { apiRoute, parseJson } from "@/server/http/handler";
import { RATE_LIMITS } from "@/server/rate-limit";

/** Owner/admin starts a Stripe Checkout for their current workspace. Returns the hosted-page URL. */
export const POST = apiRoute({ role: "admin", rateLimit: RATE_LIMITS.oauth }, async ({ req, user, workspace }) =>
  createCheckout({ workspaceId: workspace.id, userId: user.id, email: user.email }, (await parseJson(req, z.object({ plan: z.enum(["pro", "team"]) }))).plan),
);
