import { z } from "zod";
import { PLATFORMS, type Platform } from "@/lib/platforms";
import { buildBeatSheet } from "@/server/craft/beats";
import { lintCaption } from "@/server/craft/caption";
import { detectAi } from "@/server/craft/detect";
import { scoreHook, scoreHooks } from "@/server/craft/hook-score";
import { humanize } from "@/server/craft/humanize";
import { rankOutliers, swipeMarkdown } from "@/server/craft/outliers";
import { PLAYBOOKS } from "@/server/craft/playbooks";
import { scoreProfile, RUBRIC_NOTE } from "@/server/craft/rubric";
import { runCraft } from "@/server/craft";
import { apiRoute, parseJson } from "@/server/http/handler";
import { RATE_LIMITS } from "@/server/rate-limit";

const platformEnum = z.enum(PLATFORMS);
const text = z.string().max(20_000);

const outlierRow = z.object({
  account: z.string().trim().min(1).max(120),
  followers: z.number().int().min(0).max(2_000_000_000).nullish(),
  median: z.number().int().min(0).max(2_000_000_000).nullish(),
  views: z.number().int().min(0).max(2_000_000_000),
  hook: z.string().trim().min(1).max(500),
  url: z.string().url().max(500).nullish(),
});

const profileInput = z.object({
  name: z.string().max(120).nullish(),
  handle: z.string().max(120).nullish(),
  biography: z.string().max(500).nullish(),
  website: z.string().max(500).nullish(),
  followers: z.number().int().min(0).nullish(),
  mediaCount: z.number().int().min(0).nullish(),
  pinnedCount: z.number().int().min(0).max(12).nullish(),
  highlights: z.array(z.string().max(60)).max(20).optional(),
  lastPostAt: z.string().nullish(),
  lastStoryAt: z.string().nullish(),
  category: z.string().max(120).nullish(),
  contactEnabled: z.boolean().nullish(),
  hasProfilePhoto: z.boolean().nullish(),
  coversLegible: z.boolean().nullish(),
});

const body = z.discriminatedUnion("tool", [
  z.object({ tool: z.literal("hook"), text: z.string().trim().min(1).max(1000) }),
  z.object({ tool: z.literal("hooks"), hooks: z.array(z.string().trim().min(1).max(500)).min(1).max(50) }),
  z.object({ tool: z.literal("beats"), text, wpm: z.number().int().min(80).max(260).optional(), target: z.number().int().min(5).max(600).nullish() }),
  z.object({ tool: z.literal("caption"), text, platform: platformEnum.default("instagram"), keywords: z.array(z.string().trim().max(60)).max(20).optional() }),
  z.object({ tool: z.literal("humanize"), text }),
  z.object({ tool: z.literal("detect"), text }),
  z.object({ tool: z.literal("outliers"), rows: z.array(outlierRow).min(1).max(500), markdown: z.boolean().optional() }),
  z.object({ tool: z.literal("profile"), profile: profileInput }),
  z.object({ tool: z.literal("report"), text, platform: platformEnum.default("instagram"), keywords: z.array(z.string().trim().max(60)).max(20).optional() }),
]);

/** Deterministic craft tools. Pure functions: no model call, no writes, no charge. */
export const POST = apiRoute({ rateLimit: RATE_LIMITS.default }, async ({ req }) => {
  const input = await parseJson(req, body);

  switch (input.tool) {
    case "hook":
      return { result: scoreHook(input.text) };
    case "hooks":
      return { result: scoreHooks(input.hooks) };
    case "beats":
      return { result: buildBeatSheet(input.text, { wpm: input.wpm, target: input.target ?? null }) };
    case "caption":
      return { result: lintCaption(input.text, { platform: input.platform as Platform, keywords: input.keywords }) };
    case "humanize":
      return { result: humanize(input.text) };
    case "detect":
      return { result: detectAi(input.text) };
    case "outliers": {
      const report = rankOutliers(input.rows);
      return { result: report, markdown: input.markdown ? swipeMarkdown(report) : undefined };
    }
    case "profile":
      return { result: scoreProfile(input.profile), note: RUBRIC_NOTE };
    case "report":
      return { result: runCraft({ text: input.text, platform: input.platform as Platform, keywords: input.keywords }) };
  }
});

/** The thirteen playbooks and where each one lives in the product. */
export const GET = apiRoute({}, async () => ({
  playbooks: PLAYBOOKS.map(({ id, section, title, description, command, manual }) => ({ id, section, title, description, command, manual })),
  rubric: RUBRIC_NOTE,
}));
