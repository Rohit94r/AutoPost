import { and, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { z } from "zod";
import { platformListSchema } from "@/lib/writing";
import { suggestCaptions } from "@/server/ai/content-generator";
import { aiBase, resolveVoice } from "@/server/ai/request-context";
import { db } from "@/server/db";
import { mediaAssets, publishedPosts } from "@/server/db/schema";
import { apiRoute, parseJson } from "@/server/http/handler";
import { RATE_LIMITS } from "@/server/rate-limit";

const body = aiBase.extend({
  platforms: platformListSchema,
  hint: z.string().trim().max(500).optional(),
  mediaIds: z.array(z.string().uuid()).max(10).default([]),
});

/** Three ready caption ideas without the user writing anything. Nothing is saved. */
export const POST = apiRoute({ rateLimit: RATE_LIMITS.ai }, async ({ req, user, workspace, correlationId }) => {
  const input = await parseJson(req, body);
  const { controls, voice } = await resolveVoice(workspace.id, input);
  const [recent, media] = await Promise.all([
    db
      .select({ text: publishedPosts.text })
      .from(publishedPosts)
      .where(and(eq(publishedPosts.workspaceId, workspace.id), isNotNull(publishedPosts.text)))
      .orderBy(desc(publishedPosts.publishedAt))
      .limit(8),
    input.mediaIds.length
      ? db
          .select({ name: mediaAssets.originalFilename, alt: mediaAssets.altText })
          .from(mediaAssets)
          .where(and(eq(mediaAssets.workspaceId, workspace.id), inArray(mediaAssets.id, input.mediaIds), isNull(mediaAssets.deletedAt)))
      : Promise.resolve([]),
  ]);
  return suggestCaptions(
    { workspaceId: workspace.id, userId: user.id, correlationId, contentId: input.contentId },
    {
      platforms: input.platforms,
      controls,
      voice,
      hint: input.hint,
      recentPosts: recent.map((r) => (r.text ?? "").slice(0, 600)),
      mediaNotes: media.map((m) => (m.alt ? `${m.name}: ${m.alt}` : m.name)),
    },
  );
});
