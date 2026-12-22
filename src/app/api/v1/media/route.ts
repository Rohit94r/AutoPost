import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest } from "@/server/errors";
import { apiRoute, parseQuery } from "@/server/http/handler";
import { listMedia, mediaFacets, uploadMedia } from "@/server/media/service";
import { RATE_LIMITS } from "@/server/rate-limit";

const query = z.object({
  kind: z.enum(["image", "video"]).optional(),
  q: z.string().trim().max(100).optional(),
  folder: z.string().trim().max(60).optional(),
  tag: z.string().trim().toLowerCase().max(40).optional(),
  unused: z.enum(["1", "true"]).optional(),
  facets: z.enum(["1", "true"]).optional(),
});

export const GET = apiRoute({}, async ({ req, workspace }) => {
  const q = parseQuery(req, query);
  const [media, facets] = await Promise.all([listMedia(workspace.id, { ...q, unused: Boolean(q.unused) }), q.facets ? mediaFacets(workspace.id) : null]);
  return { media, ...(facets ? { facets } : {}) };
});

export const POST = apiRoute({ rateLimit: RATE_LIMITS.upload }, async ({ req, user, workspace, correlationId }) => {
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) throw badRequest("Attach a file in the 'file' field.");
  const altText = form?.get("altText");
  const media = await uploadMedia({ workspaceId: workspace.id, userId: user.id, file, altText: typeof altText === "string" ? altText : undefined, req, correlationId });
  return NextResponse.json({ media }, { status: 201 });
});
