import { and, eq } from "drizzle-orm";
import { db } from "@/server/db";
import { feedSources } from "@/server/db/schema";
import { notFound } from "@/server/errors";
import { apiRoute, uuidParam } from "@/server/http/handler";
import { runFeed } from "@/server/planning/feeds";
import { RATE_LIMITS } from "@/server/rate-limit";

export const maxDuration = 120;

/** "Check now": pulls the feed immediately. Dedupe makes repeated clicks harmless. */
export const POST = apiRoute<{ id: string }>({ role: "admin", rateLimit: RATE_LIMITS.ai }, async ({ params, workspace }) => {
  const [source] = await db.select().from(feedSources).where(and(eq(feedSources.id, uuidParam(params.id)), eq(feedSources.workspaceId, workspace.id)));
  if (!source) throw notFound("Feed");
  return runFeed(source);
});
