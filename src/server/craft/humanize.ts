import type { HumanizeHit, HumanizeReport, HumanizeResult } from "@/lib/craft";
import { detectAi } from "./detect";
import { INVISIBLE, LEXICAL_PATTERNS, STRUCTURES, TYPOGRAPHIC } from "./lexicon";

/**
 * Port of humanize.py from the MIT-licensed instagram-agent-skill.
 *
 * Three passes, in this order: invisible characters, typography, then the slop lexicon.
 * Structural tells are reported, never auto-rewritten — changing a sentence's shape needs
 * judgement, which is the model's job, not a regex's.
 */

const URL_RE = /https?:\/\/\S+|www\.\S+|\S+@\S+\.\S+/g;
const SENT_RE = /[^.!?\n]+[.!?]*/g;
const PLACEHOLDER = "\u0000URL";

function protectUrls(text: string): { text: string; urls: string[] } {
  const urls: string[] = [];
  const out = text.replace(URL_RE, (m) => {
    urls.push(m);
    return `${PLACEHOLDER}${urls.length - 1}\u0000`;
  });
  return { text: out, urls };
}

function restoreUrls(text: string, urls: string[]): string {
  return urls.reduce((acc, url, i) => acc.split(`${PLACEHOLDER}${i}\u0000`).join(url), text);
}

function passInvisible(text: string): { text: string; hits: HumanizeHit[] } {
  const hits: HumanizeHit[] = [];
  const counts = new Map<string, { count: number; action: string; name: string }>();
  let out = "";

  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    const entry = INVISIBLE.find((e) => cp >= e.start && cp <= e.end);
    if (entry) {
      const key = `${entry.cp} ${entry.name}`;
      const prev = counts.get(key);
      if (prev) prev.count += 1;
      else counts.set(key, { count: 1, action: entry.action, name: key });
      out += entry.action === "space" ? " " : "";
      continue;
    }
    if (/\p{Cf}/u.test(ch)) {
      const key = "other invisible format chars";
      const prev = counts.get(key);
      if (prev) prev.count += 1;
      else counts.set(key, { count: 1, action: "delete", name: key });
      continue;
    }
    out += ch;
  }

  for (const c of counts.values()) hits.push({ name: c.name, count: c.count, action: c.action });
  return { text: out, hits };
}

function passTypographic(text: string): { text: string; hits: HumanizeHit[] } {
  const hits: HumanizeHit[] = [];
  for (const entry of TYPOGRAPHIC) {
    const ch = entry.from;
    let n = text.split(ch).length - 1;
    if (!n) continue;
    hits.push({ name: `${ch} ${entry.name}`, count: n, to: entry.to.trim() || "(space)" });
    if (ch === "—") {
      text = text.replace(/\s*—\s*/g, ", ");
    } else if (ch === "–") {
      text = text.replace(/\s*–\s*(?=\d)/g, "-");
      text = text.replace(/\s+–\s+/g, ", ");
      text = text.split("–").join("-");
    } else {
      text = text.split(ch).join(entry.to);
    }
  }
  text = text.replace(/,\s*([,.;:!?])/g, "$1").replace(/,\s*\n/g, "\n");
  return { text, hits };
}

function matchCase(source: string, replacement: string): string {
  if (!replacement) return replacement;
  const hasLower = source !== source.toLowerCase();
  if (source.length > 1 && source === source.toUpperCase() && hasLower) return replacement.toUpperCase();
  if (/^[A-Z]/.test(source)) return replacement.charAt(0).toUpperCase() + replacement.slice(1);
  return replacement;
}

function passLexical(text: string): { text: string; hits: HumanizeReport["lexical"] } {
  const hits: HumanizeReport["lexical"] = [];
  for (const { entry, pattern } of LEXICAL_PATTERNS) {
    const found = text.match(pattern);
    if (!found) continue;
    hits.push({ find: entry.find, replace: entry.replace || "(deleted)", count: found.length, family: entry.family });
    text = text.replace(pattern, (m) => matchCase(m, entry.replace));
  }

  text = text
    .replace(/[ \t]{2,}/g, " ")
    .replace(/^[ \t]*(?:[,.;:]+[ \t]*)+/gm, "")
    .replace(/^[ \t](?=\S)/gm, "")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/,\s*([,.;:!?])/g, "$1");

  text = text
    .split("...")
    .join("\u0000ELL\u0000")
    .replace(/\.\s*\.+/g, ".")
    .replace(/([!?])\s*\./g, "$1")
    .split("\u0000ELL\u0000")
    .join("...");

  text = text.replace(/^[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n");
  text = text.replace(/,(\s*)(also|so|still|basically|in the end)(\s*),\s*/gi, (_m, pre: string, word: string, post: string) => {
    const w = word.charAt(0).toUpperCase() + word.slice(1);
    return `. ${w}${post}, `;
  });
  return { text, hits };
}

export function scanStructures(text: string): HumanizeReport["structures"] {
  const flags: HumanizeReport["structures"] = [];
  for (const s of STRUCTURES) {
    if (!s.compiled) continue;
    const found = text.match(s.compiled);
    if (found?.length) flags.push({ name: s.name, count: found.length, fix: s.fix });
  }

  const lens = (text.match(SENT_RE) ?? [])
    .map((s) => s.trim())
    .filter((s) => s.split(/\s+/).length > 2)
    .map((s) => s.split(/\s+/).length);
  if (lens.length >= 4) {
    const mean = lens.reduce((a, b) => a + b, 0) / lens.length;
    const variance = lens.reduce((a, b) => a + (b - mean) ** 2, 0) / lens.length;
    const cv = mean ? Math.sqrt(variance) / mean : 0;
    if (cv < 0.35) {
      flags.push({
        name: `Uniform sentence length (variation ${cv.toFixed(2)})`,
        count: lens.length,
        fix: "Break one sentence in half. Let another run long. Machines write even.",
      });
    }
  }
  return flags;
}

/**
 * Deleting an opener leaves the next word lower case. Only fix it for writers who capitalise
 * their sentences in the first place: a lower-case voice is a style, not an artefact.
 */
function restoreCapitals(original: string, text: string): string {
  const starts = original.match(/(?:^|[.!?]\s+|\n)\s*([A-Za-z])/g) ?? [];
  const letters = starts.map((s) => s.trim().slice(-1));
  if (!letters.length || letters.filter((c) => c === c.toUpperCase() && c !== c.toLowerCase()).length * 2 < letters.length) {
    return text;
  }
  return text.replace(/(?:^|(?<=[.!?] )|(?<=[.!?]\n)|(?<=\n))\s*([a-z])/g, (m, letter: string) => m.slice(0, -1) + letter.toUpperCase());
}

export function humanize(text: string): HumanizeResult {
  const original = text;
  const protectedText = protectUrls(text);
  const inv = passInvisible(protectedText.text);
  const typo = passTypographic(inv.text);
  const lexi = passLexical(typo.text);
  const restored = restoreUrls(restoreCapitals(original, lexi.text), protectedText.urls).trim();

  const removed =
    inv.hits.reduce((a, h) => a + h.count, 0) +
    typo.hits.reduce((a, h) => a + h.count, 0) +
    lexi.hits.reduce((a, h) => a + h.count, 0);

  return {
    text: restored,
    report: { invisible: inv.hits, typographic: typo.hits, lexical: lexi.hits, structures: scanStructures(restored) },
    removed,
    score: detectAi(restored),
  };
}
