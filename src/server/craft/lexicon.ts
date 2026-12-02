import slop from "@/data/craft/slop.json";

/**
 * Typed access to the slop lexicon (MIT, see NOTICE). The upstream JSON is data only; the
 * regexes and character tables are compiled once here so every craft call shares them.
 *
 * This module is intentionally isomorphic: the composer lints drafts in the browser and the
 * API lints them on the server, and both must agree. There is nothing secret in here.
 */

export interface InvisibleEntry {
  cp: string;
  name: string;
  action: "delete" | "space";
  start: number;
  end: number;
}

export interface TypographicEntry {
  from: string;
  name: string;
  to: string;
}

export interface LexEntry {
  find: string;
  replace: string;
  family: string;
}

export interface StructureEntry {
  id: string;
  regex: string;
  name: string;
  fix: string;
  compiled: RegExp | null;
}

function parseCp(spec: string): { start: number; end: number } {
  if (spec.includes("-")) {
    const [a = "", b = ""] = spec.split("-");
    return { start: parseInt(a.slice(2), 16), end: parseInt(b.slice(2), 16) };
  }
  const cp = parseInt(spec.slice(2), 16);
  return { start: cp, end: cp };
}

/** Python regexes carry an inline `(?i)`; JS uses a flag instead. */
function compilePythonRegex(source: string): RegExp | null {
  let pattern = source;
  let flags = "m";
  if (pattern.startsWith("(?i)")) {
    pattern = pattern.slice(4);
    flags += "i";
  }
  try {
    return new RegExp(pattern, flags);
  } catch {
    try {
      return new RegExp(pattern, "m");
    } catch {
      return null;
    }
  }
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const raw = slop as unknown as {
  version: string;
  invisible: { cp: string; name: string; action: string }[];
  typographic: { from: string; name: string; to: string }[];
  words: LexEntry[];
  phrases: LexEntry[];
  structures: Omit<StructureEntry, "compiled">[];
};

export const INVISIBLE: InvisibleEntry[] = raw.invisible.map((e) => ({
  cp: e.cp,
  name: e.name,
  action: e.action === "space" ? "space" : "delete",
  ...parseCp(e.cp),
}));

export const TYPOGRAPHIC: TypographicEntry[] = raw.typographic;

export const LEXICAL: LexEntry[] = [...raw.phrases, ...raw.words].sort((a, b) => b.find.length - a.find.length);

/** Every lexicon entry compiled once, longest phrases first. */
export const LEXICAL_PATTERNS: { entry: LexEntry; pattern: RegExp }[] = LEXICAL.flatMap((entry) => {
  const escaped = escapeRegex(entry.find).replace(/\\ /g, "\\s+");
  try {
    return [{ entry, pattern: new RegExp(`\\b${escaped}\\b`, "gi") }];
  } catch {
    return [];
  }
});

export const STRUCTURES: StructureEntry[] = raw.structures.map((s) => ({
  ...s,
  compiled: compilePythonRegex(s.regex),
}));

export const LEXICON_VERSION = raw.version;
