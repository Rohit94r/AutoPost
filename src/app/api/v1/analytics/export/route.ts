import { z } from "zod";
import { toCsv } from "@/lib/csv";
import { postMortem } from "@/server/analytics/service";
import { audit } from "@/server/audit";
import { apiRoute, parseQuery } from "@/server/http/handler";

const q = z.object({ days: z.coerce.number().int().min(1).max(365).default(30) });

/** CSV of per-post results. Metrics a platform doesn't provide are left blank, never zero-filled. */
export const GET = apiRoute({}, async ({ req, user, workspace, correlationId }) => {
  const { days } = parseQuery(req, q);
  const to = new Date();
  const from = new Date(to.getTime() - days * 86400_000);
  const { posts: list } = await postMortem(workspace.id, from, to);
  const csv = toCsv([
    ["published_at", "platform", "title", "format", "url", "views", "reach", "likes", "comments", "shares", "saves", "interactions", "engagement_rate"],
    ...list.map((r) => [r.publishedAt, r.platform, r.title, r.format, r.url, r.views, r.reach, r.likes, r.comments, r.shares, r.saves, r.interactions, r.engagementRate]),
  ]);
  await audit({ workspaceId: workspace.id, actorUserId: user.id, action: "analytics.exported", metadata: { days }, req, correlationId });
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="flowt-analytics-${days}d.csv"` } });
});
