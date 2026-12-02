import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { CONTENT_FORMATS } from "@/lib/craft";
import { PLATFORMS } from "@/lib/platforms";
import { audit } from "@/server/audit";
import { buildCraftSnapshot } from "@/server/ai/craft-generator";
import { createContent, updateContent } from "@/server/content/service";
import { db } from "@/server/db";
import { contentItems } from "@/server/db/schema";
import { notFound } from "@/server/errors";
import { apiRoute, parseJson } from "@/server/http/handler";
import { RATE_LIMITS } from "@/server/rate-limit";

const tag = z.string().trim().min(1).max(60);

const body = z.object({
  contentId: z.string().uuid().nullish(),
  playbookId: z.string().trim().max(40).nullish(),
  title: z.string().trim().max(200).nullish(),
  platform: z.enum(PLATFORMS).default("instagram"),
  format: z.enum(CONTENT_FORMATS).default("post"),
  text: z.string().trim().min(1).max(10_000),
  hashtags: z.array(tag).max(30).default([]),
  brief: z.string().max(8000).nullish(),
});

/**
 * Persist a craft draft (and its snapshot) as a content item. The snapshot is recomputed here
 * from the server engine; the client's copy is never trusted as the record.
 */
export const POST = apiRoute({ rateLimit: RATE_LIMITS.default }, async ({ req, user, workspace, correlationId }) => {
  const input = await parseJson(req, body);
  const title = input.title?.trim() || input.text.split(/\r?\n/).find((l) => l.trim())?.slice(0, 80) || "Untitled post";
  const craft = buildCraftSnapshot({
    text: input.text,
    platform: input.platform,
    playbookId: input.playbookId ?? null,
    format: input.format,
  });

  if (input.contentId) {
    const [existing] = await db
      .select({ id: contentItems.id })
      .from(contentItems)
      .where(and(eq(contentItems.id, input.contentId), eq(contentItems.workspaceId, workspace.id)));
    if (!existing) throw notFound("Post");
    await updateContent({ workspaceId: workspace.id, userId: user.id }, input.contentId, {
      title,
      body: input.text,
      hashtags: input.hashtags,
      format: input.format,
      aiGenerated: Boolean(input.playbookId),
    });
    const [row] = await db.update(contentItems).set({ craft }).where(eq(contentItems.id, input.contentId)).returning();
    await audit({ workspaceId: workspace.id, actorUserId: user.id, action: "content.craft_updated", targetType: "content", targetId: input.contentId, req, correlationId });
    return { content: row };
  }

  const created = await createContent(
    { workspaceId: workspace.id, userId: user.id },
    {
      title,
      body: input.text,
      hashtags: input.hashtags,
      format: input.format,
      aiGenerated: Boolean(input.playbookId),
      mediaIds: [],
      variants: [],
      tags: [],
      isTemplate: false,
      linkUrl: null,
      callToAction: null,
      brandProfileId: null,
      sourceDocumentId: null,
      campaign: null,
    },
  );
  const [row] = await db.update(contentItems).set({ craft }).where(eq(contentItems.id, created.id)).returning();
  await audit({ workspaceId: workspace.id, actorUserId: user.id, action: "content.craft_created", targetType: "content", targetId: created.id, req, correlationId });
  return { content: row ?? created };
});
