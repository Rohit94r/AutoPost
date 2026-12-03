import { z } from "zod";
import { apiRoute, parseQuery } from "@/server/http/handler";
import { getThread } from "@/server/messaging/service";

/** One conversation, oldest first, with whether Instagram's 24-hour window is open. */
export const GET = apiRoute({}, async ({ req, workspace }) => {
  const { accountId, contact } = parseQuery(req, z.object({ accountId: z.string().uuid(), contact: z.string().min(1).max(200) }));
  return getThread(workspace.id, accountId, contact);
});
