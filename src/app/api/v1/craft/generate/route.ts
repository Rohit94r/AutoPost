import { z } from "zod";
import { CONTENT_FORMATS } from "@/lib/craft";
import { PLATFORMS } from "@/lib/platforms";
import { generateWithPlaybook } from "@/server/ai/craft-generator";
import { aiBase, resolveVoice } from "@/server/ai/request-context";
import { apiRoute, parseJson } from "@/server/http/handler";
import { RATE_LIMITS } from "@/server/rate-limit";

const body = aiBase.extend({
  playbookId: z.string().trim().min(3).max(40),
  brief: z.string().trim().min(3, "Describe what the piece is about").max(8000),
  platform: z.enum(PLATFORMS),
  format: z.enum(CONTENT_FORMATS).optional(),
});

/**
 * Brief → one of the thirteen playbooks → draft + deterministic craft report.
 * Nothing is saved: the client decides whether to keep it (POST /api/v1/craft/save).
 */
export const POST = apiRoute({ rateLimit: RATE_LIMITS.ai }, async ({ req, user, workspace, correlationId }) => {
  const input = await parseJson(req, body);
  const { controls, voice } = await resolveVoice(workspace.id, input);
  return generateWithPlaybook(
    { workspaceId: workspace.id, userId: user.id, correlationId, contentId: input.contentId },
    {
      playbookId: input.playbookId,
      brief: input.brief,
      platform: input.platform,
      format: input.format,
      controls,
      voice,
    },
  );
});
