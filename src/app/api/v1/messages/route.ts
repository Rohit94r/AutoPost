import { z } from "zod";
import { apiRoute, parseJson, parseQuery } from "@/server/http/handler";
import { listThreads, messageCounts, sendManualMessage } from "@/server/messaging/service";
import { RATE_LIMITS } from "@/server/rate-limit";

/** GET: Instagram conversations (latest message per person). POST: reply inside the 24-hour window. */
export const GET = apiRoute({}, async ({ req, workspace }) => {
  const { accountId } = parseQuery(req, z.object({ accountId: z.string().uuid().optional() }));
  const [threads, counts] = await Promise.all([listThreads(workspace.id, { accountId }), messageCounts(workspace.id)]);
  return { threads, counts };
});

export const POST = apiRoute({ rateLimit: RATE_LIMITS.publish }, async ({ req, user, workspace }) => {
  const input = await parseJson(req, z.object({ accountId: z.string().uuid(), contactExternalId: z.string().min(1).max(200), text: z.string().trim().min(1).max(1000) }));
  const message = await sendManualMessage({ workspaceId: workspace.id, userId: user.id, req }, input);
  return { message };
});
