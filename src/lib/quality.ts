import { countHashtags, validateText, type Platform, type ValidationIssue, type VariantOptions } from "@/lib/platforms";
import { lintCaption } from "@/server/craft/caption";
import { detectAi } from "@/server/craft/detect";
import { INVISIBLE } from "@/server/craft/lexicon";
import { scoreHook } from "@/server/craft/hook-score";

/**
 * ContentQualityChecker — deterministic checks run on every AI output (server) and live in the
 * editor (client). These are heuristics: they flag, they never silently rewrite.
 */
export const CLICHES = [
  "i'm thrilled to announce",
  "i am thrilled to announce",
  "i'm excited to announce",
  "i am excited to share",
  "i'm humbled",
  "humbled and honored",
  "game-changer",
  "game changer",
  "in today's fast-paced world",
  "in today's digital age",
  "unlock your potential",
  "take it to the next level",
  "synergy",
  "leverage",
  "delve into",
  "embark on a journey",
  "a testament to",
  "never stop learning",
  "the sky is the limit",
  "stay tuned",
  "without further ado",
  "rest is history",
  "tapestry",
  "revolutionize",
];

const EMOJI_RE = /\p{Extended_Pictographic}/gu;
const NUMBER_RE = /\b\d[\d,.:/-]*\b/g;

export interface QualityInput {
  text: string;
  platform: Platform;
  /** Text the output must be grounded in (idea, reviewed facts, original draft). */
  sourceText?: string;
  avoidPhrases?: string[];
  emoji?: "none" | "minimal" | "moderate";
  hashtags?: "none" | "minimal" | "moderate" | "generous";
  mediaCount?: number;
  xMaxLength?: number;
  options?: VariantOptions;
}

export interface QualityReport {
  issues: ValidationIssue[];
  unsupportedNumbers: string[];
}

export function checkQuality(input: QualityInput): QualityReport {
  const issues: ValidationIssue[] = [...validateText(input.platform, input.text, { mediaCount: input.mediaCount, xMaxLength: input.xMaxLength, options: input.options })];
  const lower = input.text.toLowerCase();

  for (const phrase of CLICHES) {
    if (lower.includes(phrase)) issues.push({ level: "warning", code: "cliche", message: `Generic phrase: "${phrase}".` });
  }
  for (const phrase of input.avoidPhrases ?? []) {
    if (phrase.trim() && lower.includes(phrase.trim().toLowerCase())) {
      issues.push({ level: "warning", code: "avoided_phrase", message: `Uses a phrase on your avoid list: "${phrase}".` });
    }
  }

  const emojis = (input.text.match(EMOJI_RE) ?? []).length;
  const emojiMax = { none: 0, minimal: 2, moderate: 6 }[input.emoji ?? "moderate"];
  if (emojis > emojiMax) issues.push({ level: "warning", code: "emoji", message: `${emojis} emojis exceeds your "${input.emoji}" preference.` });

  const tags = countHashtags(input.text);
  const tagMax = { none: 0, minimal: 3, moderate: 6, generous: 30 }[input.hashtags ?? "generous"];
  if (tags > tagMax) issues.push({ level: "warning", code: "hashtags", message: `${tags} hashtags exceeds your "${input.hashtags}" preference.` });

  const exclamations = (input.text.match(/!/g) ?? []).length;
  if (exclamations > 3) issues.push({ level: "warning", code: "exclamations", message: "Lots of exclamation marks can read as forced." });

  const openings = input.text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim().split(/\s+/).slice(0, 2).join(" ").toLowerCase())
    .filter((s) => s.length > 2);
  const repeated = openings.find((o, i) => openings.indexOf(o) !== i && openings.filter((x) => x === o).length >= 3);
  if (repeated) issues.push({ level: "warning", code: "repetitive", message: `Several sentences start with "${repeated}".` });

  const unsupportedNumbers = input.sourceText !== undefined ? findUnsupportedNumbers(input.text, input.sourceText) : [];
  if (unsupportedNumbers.length) {
    issues.push({
      level: "warning",
      code: "unsupported_claim",
      message: `Check these figures. They don't appear in your source: ${unsupportedNumbers.join(", ")}.`,
    });
  }

  /* ── Craft checks: the deterministic heuristics ported from instagram-agent-skill ── */

  const invisible = countInvisible(input.text);
  if (invisible.length) {
    const total = invisible.reduce((a, i) => a + i.count, 0);
    issues.push({
      level: "warning",
      code: "invisible_chars",
      message: `${total} invisible character(s) in the text (${invisible.map((i) => i.name).slice(0, 3).join(", ")}). They survive copy-paste and read as machine output.`,
    });
  }

  if (input.text.trim().length >= 40) {
    const detect = detectAi(input.text);
    if (detect.verdict !== "PASS") {
      issues.push({
        level: "warning",
        code: "ai_tell",
        message: `AI-tell score ${Math.round(detect.score)}/100 (weakest: ${detect.weakest.toLowerCase()}). ${detect.checks[detect.weakest].detail}.`,
      });
    }
  }

  const caption = lintCaption(input.text, { platform: input.platform });
  for (const check of caption.checks) {
    if (check.status === "PASS") continue;
    if (check.check === "LENGTH") continue; // validateText already reports hard limits
    if (check.check === "HASHTAGS" && check.status === "FAIL") {
      issues.push({ level: "error", code: "hashtag_cap", message: `Too many hashtags: ${check.detail}.` });
      continue;
    }
    if (check.check === "TAG PLACEMENT") continue;
    if (check.status === "FAIL") {
      issues.push({ level: "warning", code: `caption_${check.check.toLowerCase().replace(/\s+/g, "_")}`, message: `${check.check}: ${check.detail}.` });
    } else if (check.check === "FIRST LINE" || check.check === "ONE ASK" || check.check === "HOOK IS CONCRETE") {
      issues.push({ level: "warning", code: `caption_${check.check.toLowerCase().replace(/\s+/g, "_")}`, message: `${check.check}: ${check.detail}.` });
    }
  }

  const words = input.text.trim().split(/\s+/).filter(Boolean).length;
  if (words >= 3 && words <= 20 && !/\n/.test(input.text.trim())) {
    const hook = scoreHook(input.text);
    if (hook.verdict === "WEAK") {
      issues.push({
        level: "warning",
        code: "weak_hook",
        message: `Hook score ${Math.round(hook.score)}/100 (weakest: ${hook.weakest.toLowerCase()}). ${hook.checks[hook.weakest].detail}.`,
      });
    }
  }

  return { issues, unsupportedNumbers };
}

/** Invisible characters that survive copy-paste — the most mechanical tell in generated text. */
export function countInvisible(text: string): { name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    const entry = INVISIBLE.find((e) => cp >= e.start && cp <= e.end);
    if (entry) counts.set(entry.name, (counts.get(entry.name) ?? 0) + 1);
  }
  return [...counts].map(([name, count]) => ({ name, count }));
}

/** Numbers/dates in the output that are absent from the source — a cheap fabrication detector. */
export function findUnsupportedNumbers(output: string, source: string): string[] {
  const norm = (s: string) => s.replace(/[,]/g, "").replace(/[.:/-]+$/, "");
  const sourceNums = new Set((source.match(NUMBER_RE) ?? []).map(norm));
  const sourceDigits = source.replace(/\D/g, " ");
  const out = new Set<string>();
  for (const raw of output.match(NUMBER_RE) ?? []) {
    const n = norm(raw);
    if (!n || n.length < 1) continue;
    if (/^[1-9]$/.test(n)) continue; // small counts ("3 lessons") are usually structural
    if (sourceNums.has(n) || sourceDigits.includes(` ${n} `) || source.includes(n)) continue;
    out.add(raw);
  }
  return [...out];
}
