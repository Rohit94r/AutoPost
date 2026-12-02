import "server-only";
import { z } from "zod";
import type { CraftSnapshot, ContentFormat } from "@/lib/craft";
import { checkQuality } from "@/lib/quality";
import { composeFinalText, platformLimits, type Platform } from "@/lib/platforms";
import type { WritingControls } from "@/lib/writing";
import { env } from "@/server/env";
import { badRequest } from "@/server/errors";
import { buildBeatSheet } from "@/server/craft/beats";
import { lintCaption } from "@/server/craft/caption";
import { detectAi } from "@/server/craft/detect";
import { scoreHook } from "@/server/craft/hook-score";
import { humanize } from "@/server/craft/humanize";
import { getPlaybook, playbookPrompt } from "@/server/craft/playbooks";
import { controlsBlock, fence, platformGuidance, systemPrompt, type VoiceProfile } from "./prompt-builder";
import { runTask } from "./service";

/**
 * Playbook-aware generation: one of the thirteen skill prompts + the workspace voice, with the
 * craft checks run on the result before it is shown. The skill decides the shape; the
 * deterministic engine decides whether the output is ready.
 */

export const craftOutput = z.object({
  text: z.string().min(1),
  hashtags: z.array(z.string().trim().max(60)).max(30).default([]),
  notes: z.string().max(2000).nullish(),
});

export type CraftOutput = z.infer<typeof craftOutput>;

export interface CraftContext {
  workspaceId: string;
  userId: string;
  correlationId: string;
  contentId?: string | null;
}

export interface CraftGenerateInput {
  playbookId: string;
  brief: string;
  platform: Platform;
  format?: ContentFormat;
  controls: WritingControls;
  voice?: VoiceProfile | null;
}

export async function generateWithPlaybook(ctx: CraftContext, input: CraftGenerateInput) {
  const playbook = getPlaybook(input.playbookId);
  if (!playbook) throw badRequest(`Unknown playbook: ${input.playbookId}`);
  const prompt = playbookPrompt(playbook.id);
  if (!prompt) throw badRequest(`Playbook ${playbook.id} has no prompt.`);

  const limits = platformLimits(input.platform);
  const system = systemPrompt(prompt);

  const user = [
    controlsBlock(input.controls, input.voice),
    `Target platform: ${platformGuidance([input.platform])}`,
    `Format: ${input.format ?? (playbook.id === "ig-reel" ? "reel" : playbook.id === "ig-carousel" ? "carousel" : playbook.id === "ig-story" ? "story" : "post")}.`,
    `Hard limit: ${limits.maxChars} characters.${limits.maxHashtags != null ? ` At most ${limits.maxHashtags} hashtags.` : ""}`,
    playbook.manual
      ? "This skill cannot be automated against the platform API. Produce copy the author will paste or capture themselves, and say so in notes."
      : "",
    `The author's brief (every fact must come from here; invent nothing):\n${fence("brief", input.brief, 8000)}`,
    `Return JSON {"text":"the deliverable, ready to paste","hashtags":["optional tags"],"notes":"anything the author must supply or check"} matching this shape: ${JSON.stringify({
      text: "string",
      hashtags: ["string"],
      notes: "string",
    })}.`,
  ]
    .filter(Boolean)
    .join("\n\n");

  const res = await runTask({
    ...ctx,
    task: "draft",
    system,
    parts: [{ type: "text", text: user }],
    schema: craftOutput,
    schemaName: "craft_output",
    temperature: 0.75,
  });

  let text = res.data.text.trim();
  let hashtags = res.data.hashtags;
  const craftNotes: string[] = [];

  // /ig-human is a quality gate, not just a prompt: run the deterministic pass on the output.
  if (playbook.id === "ig-human") {
    const cleaned = humanize(text);
    if (cleaned.removed > 0) craftNotes.push(`Removed ${cleaned.removed} machine tell(s) after generation.`);
    text = cleaned.text;
    hashtags = hashtags.map((t) => t.replace(/[^\w#]/g, "")).filter(Boolean);
  }

  const final = composeFinalText(text, hashtags);
  const quality = checkQuality({
    text: final,
    platform: input.platform,
    sourceText: input.brief,
    avoidPhrases: input.controls.avoid,
    emoji: input.controls.emoji,
    hashtags: input.controls.hashtags,
    mediaCount: input.platform === "instagram" ? 1 : 0,
    xMaxLength: env().X_MAX_POST_LENGTH,
  });

  const craft = buildCraftSnapshot({
    text: final,
    platform: input.platform,
    playbookId: playbook.id,
    format: input.format,
    notes: [...craftNotes, ...(res.data.notes ? [res.data.notes] : [])],
  });

  return {
    playbookId: playbook.id,
    playbookTitle: playbook.title,
    platform: input.platform,
    text,
    hashtags,
    finalText: final,
    notes: res.data.notes ?? null,
    craft,
    issues: quality.issues.filter((i) => i.code !== "media_required"),
    model: res.model,
  };
}

/** Run the deterministic tools over a draft and record the snapshot on the content item. */
export function buildCraftSnapshot(input: {
  text: string;
  platform: Platform;
  playbookId?: string | null;
  format?: ContentFormat | null;
  notes?: string[];
}): CraftSnapshot {
  const text = input.text.trim();
  const firstLine = text.split(/\r?\n/).find((l) => l.trim())?.trim() ?? text;
  const isReel = input.format === "reel" || input.playbookId === "ig-reel";
  const isLongform = input.format === "article" || input.platform === "wordpress";

  return {
    checkedAt: new Date().toISOString(),
    hook: firstLine ? scoreHook(firstLine) : null,
    beats: isReel ? buildBeatSheet(text) : null,
    caption: isLongform ? null : lintCaption(text, { platform: input.platform }),
    detect: detectAi(text),
    playbook: input.playbookId ?? null,
    notes: input.notes ?? [],
  };
}
