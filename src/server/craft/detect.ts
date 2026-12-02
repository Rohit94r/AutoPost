import { type CraftCheck, type DetectCheckName, type DetectResult, DETECT_CHECKS } from "@/lib/craft";
import { LEXICAL_PATTERNS, STRUCTURES } from "./lexicon";

/**
 * Port of detect.py from the MIT-licensed instagram-agent-skill.
 *
 * Five local heuristics modelled on the signals public AI detectors measure. It is NOT
 * GPTZero, Originality, Copyleaks or Turnitin: it calls nothing, and it cannot promise their
 * verdict. Label it "AI-tell score" in the UI, never "undetectable".
 */

const SENT_RE = /[^.!?\n]+[.!?]*/g;
const WORD_RE = /[A-Za-z']+/g;
const CONTRACTIONS = /\b\w+'(?:s|t|re|ve|ll|d|m)\b/gi;
const PRONOUNS = /\b(i|me|my|mine|we|us|our|you|your)\b/gi;
const NUMBERS = /\b\d[\d,.]*%?\b|\$\d/g;
const PROPER = /(?<![.!?]\s)(?<!^)\b[A-Z][a-z]{2,}\b/gm;

const clamp = (n: number) => Math.max(0, Math.min(100, n));
const round1 = (n: number) => Math.round(n * 10) / 10;

/** Map value onto 0-100 where `human` -> 100 and `machine` -> 0. */
function scale(value: number, human: number, machine: number): number {
  if (human === machine) return 50;
  return clamp(((value - machine) / (human - machine)) * 100);
}

function sentences(text: string): string[] {
  return (text.match(SENT_RE) ?? []).map((s) => s.trim()).filter((s) => s.split(/\s+/).length > 2);
}

const words = (text: string) => text.match(WORD_RE) ?? [];

function checkBurstiness(text: string): CraftCheck {
  const lens = sentences(text).map((s) => s.split(/\s+/).length);
  if (lens.length < 4) return { score: 50, detail: "too short to judge" };
  const mean = lens.reduce((a, b) => a + b, 0) / lens.length;
  const cv = mean ? Math.sqrt(lens.reduce((a, b) => a + (b - mean) ** 2, 0) / lens.length) / mean : 0;
  return { score: scale(cv, 0.7, 0.22), detail: `variation ${cv.toFixed(2)} across ${lens.length} sentences (want 0.55+)` };
}

function checkSpecificity(text: string): CraftCheck {
  const w = words(text);
  if (w.length < 25) return { score: 50, detail: "too short to judge" };
  const hits = (text.match(NUMBERS) ?? []).length + new Set(text.match(PROPER) ?? []).size;
  const density = (hits * 100) / w.length;
  return { score: scale(density, 6, 0.5), detail: `${hits} concrete markers, ${density.toFixed(1)} per 100 words (want 4+)` };
}

function checkSlop(text: string): CraftCheck {
  const w = words(text);
  if (!w.length) return { score: 50, detail: "empty" };
  let hits = 0;
  const found: string[] = [];
  for (const { entry, pattern } of LEXICAL_PATTERNS) {
    const n = (text.match(pattern) ?? []).length;
    if (n) {
      hits += n;
      found.push(entry.find);
    }
  }
  const density = (hits * 100) / w.length;
  let detail = `${hits} stock terms, ${density.toFixed(1)} per 100 words`;
  if (found.length) {
    const sorted = found.sort();
    detail += ` (${sorted.slice(0, 4).join(", ")}${sorted.length > 4 ? ", ..." : ""})`;
  }
  return { score: scale(density, 0, 4), detail };
}

function checkFingerprint(text: string): CraftCheck {
  let invisible = 0;
  for (const ch of text) if (/\p{Cf}/u.test(ch)) invisible += 1;
  const em = text.split("—").length - 1;
  const curly = ["‘", "’", "“", "”"].reduce((a, c) => a + text.split(c).length - 1, 0);
  const ellip = text.split("…").length - 1;
  const nbsp = ["\u00a0", "\u202f", "\u2009"].reduce((a, c) => a + text.split(c).length - 1, 0);
  const total = invisible * 4 + em * 2 + curly + ellip + nbsp;
  const per1k = (total * 1000) / Math.max(text.length, 1);
  return {
    score: scale(per1k, 0, 12),
    detail: `${invisible} invisible, ${em} em dash, ${curly} curly quote, ${ellip} ellipsis, ${nbsp} hard space`,
  };
}

function checkVoice(text: string): CraftCheck {
  const w = words(text);
  if (w.length < 25) return { score: 50, detail: "too short to judge" };
  const per100 = 100 / w.length;
  const contractions = (text.match(CONTRACTIONS) ?? []).length * per100;
  const person = (text.match(PRONOUNS) ?? []).length * per100;
  let tells = 0;
  const names: string[] = [];
  for (const s of STRUCTURES) {
    if (!s.compiled) continue;
    const n = (text.match(s.compiled) ?? []).length;
    if (n) {
      tells += n;
      names.push(s.id);
    }
  }
  const bullets = (text.match(/^[ \t]*[-*•]\s+(.+)$/gm) ?? []).map((b) => b.split(/\s+/).length);
  const bulletMean = bullets.length ? bullets.reduce((a, b) => a + b, 0) / bullets.length : 0;
  const bulletSd = bullets.length ? Math.sqrt(bullets.reduce((a, b) => a + (b - bulletMean) ** 2, 0) / bullets.length) : 0;
  const uniform = bullets.length >= 3 && bulletSd < 1.6;

  let score = scale(contractions, 3, 0) * 0.35 + scale(person, 8, 1) * 0.35 + clamp(100 - tells * 22) * 0.3;
  if (uniform) {
    score -= 12;
    names.push("uniform-bullets");
  }
  let detail = `${contractions.toFixed(1)} contractions, ${person.toFixed(1)} personal pronouns per 100 words, ${tells} structural tell(s)`;
  if (names.length) detail += ` [${names.slice(0, 4).join(", ")}]`;
  return { score: clamp(score), detail };
}

export function detectAi(text: string): DetectResult {
  const checks: Record<DetectCheckName, CraftCheck> = {
    BURSTINESS: checkBurstiness(text),
    SPECIFICITY: checkSpecificity(text),
    "SLOP DENSITY": checkSlop(text),
    FINGERPRINT: checkFingerprint(text),
    VOICE: checkVoice(text),
  };
  const scores = DETECT_CHECKS.map((c) => checks[c].score);
  const min = Math.min(...scores);
  const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
  const score = clamp(mean * 0.6 + min * 0.4);
  const verdict: DetectResult["verdict"] = score >= 70 && min >= 55 ? "PASS" : score >= 50 ? "REVIEW" : "FLAGGED";
  const weakest = DETECT_CHECKS.reduce((a, b) => (checks[b].score < checks[a].score ? b : a), DETECT_CHECKS[0]!);

  const rounded = Object.fromEntries(
    DETECT_CHECKS.map((c) => [c, { score: round1(checks[c].score), detail: checks[c].detail }]),
  ) as Record<DetectCheckName, CraftCheck>;

  return { checks: rounded, score: round1(score), verdict, weakest };
}
