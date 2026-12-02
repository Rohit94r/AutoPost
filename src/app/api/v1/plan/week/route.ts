import { NextResponse } from "next/server";
import { listPlanned, planInput, planWeek } from "@/server/content/plan";
import { apiRoute, parseJson, parseQuery } from "@/server/http/handler";
import { RATE_LIMITS } from "@/server/rate-limit";
import { z } from "zod";

const query = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const GET = apiRoute({}, async ({ req, workspace }) => {
  const q = parseQuery(req, query);
  return { items: await listPlanned(workspace.id, q.from, q.to) };
});

export const POST = apiRoute({ rateLimit: RATE_LIMITS.default }, async ({ req, user, workspace }) => {
  const input = await parseJson(req, planInput);
  return NextResponse.json(await planWeek({ workspaceId: workspace.id, userId: user.id }, input), { status: 201 });
});
