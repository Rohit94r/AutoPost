import { z } from "zod";
import { apiRoute, parseQuery } from "@/server/http/handler";
import { nextFreeSlots } from "@/server/planning/slots";

const query = z.object({
  accountIds: z.string().transform((s) => s.split(",").filter(Boolean)).pipe(z.array(z.string().uuid()).min(1).max(20)),
  count: z.coerce.number().int().min(1).max(10).default(1),
});

/** Preview upcoming free slots ("Add to next slot"). Workspace-scoped: foreign account ids match no slots. */
export const GET = apiRoute({}, async ({ req, workspace }) => {
  const q = parseQuery(req, query);
  const times = await nextFreeSlots(workspace.id, q.accountIds, q.count);
  return { times: times.map((t) => t.toISOString()) };
});
