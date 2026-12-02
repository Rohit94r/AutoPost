import type { CaptionOptions } from "./caption";
import { lintCaption } from "./caption";
import { detectAi } from "./detect";
import { humanize } from "./humanize";
import { scanStructures } from "./humanize";
import { INVISIBLE } from "./lexicon";

/**
 * One entry point for the craft checks the composer and the API both run.
 * Deterministic, local, no model call — safe to run on every keystroke.
 */

export interface CraftInput extends CaptionOptions {
  text: string;
}

export interface CraftReport {
  text: string;
  detect: ReturnType<typeof detectAi>;
  caption: ReturnType<typeof lintCaption>;
  invisible: { name: string; count: number }[];
  structures: ReturnType<typeof scanStructures>;
}

export function runCraft(input: CraftInput): CraftReport {
  const text = input.text ?? "";

  const invisible: { name: string; count: number }[] = [];
  const counts = new Map<string, number>();
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    const entry = INVISIBLE.find((e) => cp >= e.start && cp <= e.end);
    if (entry) counts.set(entry.name, (counts.get(entry.name) ?? 0) + 1);
  }
  for (const [name, count] of counts) invisible.push({ name, count });

  return {
    text,
    detect: detectAi(text),
    caption: lintCaption(text, input),
    invisible,
    structures: scanStructures(text),
  };
}

/** Clean a draft in place: returns the rewritten text plus the full before/after report. */
export function cleanDraft(text: string) {
  return humanize(text);
}

export { lintCaption } from "./caption";
export { detectAi } from "./detect";
export { humanize, scanStructures } from "./humanize";
export { scoreHook, scoreHooks, bestHook } from "./hook-score";
export { buildBeatSheet, timecode } from "./beats";
export { classifyHook, rankOutliers, swipeMarkdown, HOOK_FORMULAS } from "./outliers";
export { scoreProfile, RUBRIC_NOTE, RUBRIC_TOTAL } from "./rubric";
export { PLAYBOOKS, getPlaybook, playbookPrompt, playbooksBySection, PLAYBOOK_TEXT } from "./playbooks";
export type { PlaybookEntry } from "./playbooks";
export type { BeatOptions } from "./beats";
export type { CaptionOptions } from "./caption";
