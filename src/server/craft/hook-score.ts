import { type CraftCheck, type HookProperty, type HookResult, HOOK_PROPERTIES } from "@/lib/craft";

/**
 * Port of hookscore.py from the MIT-licensed instagram-agent-skill.
 *
 * Five local heuristics on a spoken hook. It catches greetings, preambles, hooks with nothing
 * concrete in them and hooks that take five seconds to say. It does NOT predict views: the
 * upstream measurement was AUC 0.83 separating real hooks from deliberately bad ones, but
 * AUC 0.56 separating a creator's hits from that same creator's misses. Surface it as
 * "this hook is weak", never "this hook will travel".
 */

const WORD_RE = /[A-Za-z0-9$%'’-]+/g;
const NUMBER_RE =
  /\$\s?\d[\d,]*(?:\.\d+)?|\b\d[\d,]*(?:\.\d+)?\s?(?:%|k\b|x\b|hrs?\b|hours?\b|mins?\b|minutes?\b|days?\b|weeks?\b|months?\b|years?\b)?/gi;
const PROPER_RE = /(?<!^)\b[A-Z][a-z]{2,}\b/g;
const PROPER_START_RE = /^[A-Z][a-z]{2,}$/;
const NUMBER_START_RE = /^\$?\d/;
const HASHTAG_RE = /(?:^|\s)#\w+/;
const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u;

const SPOKEN_NUMBERS = new Set([
  "zero", "two", "three", "four", "five", "six", "seven", "eight", "nine",
  "ten", "eleven", "twelve", "fifteen", "twenty", "thirty", "forty", "fifty",
  "sixty", "seventy", "eighty", "ninety", "hundred", "thousand", "million",
  "billion", "dozen", "half", "twice", "triple",
]);

const MONEY_WORDS = new Set([
  "dollars", "dollar", "bucks", "grand", "percent", "cents",
  "millionaire", "billionaire", "revenue", "profit", "salary", "rent",
]);

/** Words that put something on the line. */
const STAKES = new Set([
  "stop", "never", "wrong", "mistake", "mistakes", "lost", "lose", "losing",
  "cost", "costs", "broke", "broken", "failed", "failure", "fail", "nobody",
  "no", "not", "don't", "dont", "doesn't", "didn't", "can't", "won't",
  "quit", "quitting", "fired", "deleted", "delete", "killed", "kills", "kill",
  "replaced", "replaces", "cut", "beat", "free", "paid", "charged", "hired",
  "saved", "first",
  "banned", "illegal", "worst", "hate", "hated", "wasted", "waste", "scam",
  "lie", "lied", "lying", "truth", "secret", "hidden", "stole", "stolen",
  "before", "until", "instead", "but", "except", "unless", "problem",
  "risk", "danger", "warning", "regret", "wish", "should", "shouldn't",
  "still", "already", "only", "without", "versus", "vs", "actually",
]);

/** Openers that spend the first second saying nothing. */
const WEAK_OPENERS = [
  "so", "ok", "okay", "hey", "hi", "hello", "guys", "yo", "alright",
  "welcome", "today", "basically", "honestly", "look", "listen", "um",
  "just", "let", "lets", "let's", "i wanted", "i want", "one of",
  "have you", "did you", "do you", "are you", "in this", "in today",
  "the thing", "a lot", "there is", "there are", "this is", "it is",
  "as a", "when it", "if you've", "you know",
];

const IMPERATIVES = new Set([
  "stop", "steal", "copy", "delete", "try", "watch", "read", "save",
  "use", "build", "make", "write", "send", "take", "start", "quit",
  "never", "always", "don't", "dont", "do", "put", "run", "check",
]);

const DEALBREAKERS: [RegExp, string][] = [
  [/^\s*(?:stop scrolling|don'?t scroll)/i, 'Opens with "stop scrolling". Asking for attention proves you have not earned it.'],
  [/\b(?:in (?:this|today'?s) (?:video|reel)|i'?m going to show you|i'?ll show you how)\b/i, "Video preamble. Delete it and open on the payoff."],
  [/^\s*(?:hey |hi |what'?s up |welcome )/i, "Greeting. Nobody came to the feed to be greeted."],
  [HASHTAG_RE, "Hashtag in the hook. Hashtags belong at the bottom of the caption, if anywhere."],
  [EMOJI_RE, "Emoji in the hook. On-screen text at hook size has room for words or for an emoji, not both."],
];

const clamp = (n: number) => Math.max(0, Math.min(100, n));

/** "$18,000" is one word when it is spoken, so it is one word here too. */
function words(text: string): string[] {
  return text.replace(/(?<=\d),(?=\d)/g, "").match(WORD_RE) ?? [];
}

const stripQuotes = (w: string) => w.toLowerCase().replace(/^['’]+|['’]+$/g, "");

function checkLength(text: string): CraftCheck {
  const n = words(text).length;
  const secs = n / 2.75; // ~165 words per minute, spoken
  const chars = text.trim().length;
  let score: number;
  if (n >= 5 && n <= 12) score = 100;
  else if (n < 5) score = clamp(100 - (5 - n) * 20);
  else score = clamp(100 - (n - 12) * 11);
  if (chars > 60) score -= 12; // two lines of big on-screen text
  return { score: clamp(score), detail: `${n} words, ${chars} chars, ~${secs.toFixed(1)}s spoken (want 5-12 words)` };
}

function checkSpecificity(text: string): CraftCheck {
  const nums = (text.match(NUMBER_RE) ?? []).map((n) => n.trim()).filter(Boolean);
  const propers = new Set(text.match(PROPER_RE) ?? []);
  const low = words(text).map(stripQuotes);
  const spoken = low.filter((w) => SPOKEN_NUMBERS.has(w) || MONEY_WORDS.has(w));
  const hits = nums.length + propers.size + spoken.length;
  const score = hits === 0 ? 15 : clamp(45 + hits * 30);
  const found = [...nums.slice(0, 2), ...[...propers].sort().slice(0, 2), ...spoken.slice(0, 2)].join(", ");
  return {
    score,
    detail: `${hits} concrete marker(s)` + (found ? `: ${found}` : " - no number, no name, nothing checkable"),
  };
}

function checkStakes(text: string): CraftCheck {
  const hits = words(text).map(stripQuotes).filter((w) => STAKES.has(w));
  const markers = [...new Set(hits)];
  if (/\$\s?\d/.test(text)) markers.push("a price");
  const n = markers.length;
  const score = n === 0 ? 20 : n === 1 ? 70 : 100;
  return {
    score: clamp(score),
    detail: `${n} tension marker(s)` + (markers.length ? `: ${markers.slice(0, 4).join(", ")}` : " - nothing is at stake in this line"),
  };
}

function checkFrontload(text: string): CraftCheck {
  const w = words(text);
  if (!w.length) return { score: 0, detail: "empty" };
  const low = w.map(stripQuotes);
  const opener = low.slice(0, 2).join(" ");
  let penalty = 0;
  let hitOpener: string | null = null;
  for (const weak of WEAK_OPENERS) {
    if (opener.startsWith(weak) || low[0] === weak) {
      penalty = 30;
      hitOpener = weak;
      break;
    }
  }
  let payload: number | null = null;
  for (let i = 0; i < low.length; i++) {
    const token = low[i]!;
    if (STAKES.has(token) || SPOKEN_NUMBERS.has(token) || MONEY_WORDS.has(token) || NUMBER_START_RE.test(w[i]!) || (i > 0 && PROPER_START_RE.test(w[i]!))) {
      payload = i;
      break;
    }
  }
  let base: number;
  let where: string;
  if (payload === null) {
    base = 30;
    where = "no payload word anywhere in the line";
  } else if (payload <= 3) {
    base = 100;
    where = `payload at word ${payload + 1}`;
  } else if (payload <= 6) {
    base = 70;
    where = `payload at word ${payload + 1}, could move forward`;
  } else {
    base = 40;
    where = `payload at word ${payload + 1}, too late`;
  }
  return { score: clamp(base - penalty), detail: where + (hitOpener ? `; weak opener "${hitOpener}"` : "") };
}

function checkAddress(text: string): CraftCheck {
  const low = text.toLowerCase();
  const w = words(text).map(stripQuotes);
  if (/\b(you|your|you're|youre|yourself)\b/.test(low)) return { score: 100, detail: "speaks to the viewer" };
  if (w.length && IMPERATIVES.has(w[0]!)) return { score: 90, detail: `imperative opener ("${w[0]!}")` };
  if (/\b(i|my|me|we|our)\b/.test(low)) return { score: 70, detail: "first person, no viewer named" };
  return { score: 35, detail: "third person, nobody in the room" };
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function scoreHook(hook: string): HookResult {
  const text = hook.trim();
  const checks: Record<HookProperty, CraftCheck> = {
    LENGTH: checkLength(text),
    SPECIFICITY: checkSpecificity(text),
    STAKES: checkStakes(text),
    FRONTLOAD: checkFrontload(text),
    ADDRESS: checkAddress(text),
  };
  const flags = DEALBREAKERS.filter(([re]) => re.test(text)).map(([, msg]) => msg);
  const scores = HOOK_PROPERTIES.map((p) => checks[p].score);
  const min = Math.min(...scores);
  const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
  const overall = clamp(mean * 0.6 + min * 0.4 - flags.length * 15);
  const verdict: HookResult["verdict"] = overall >= 70 && min >= 55 && !flags.length ? "STRONG" : overall >= 50 ? "OK" : "WEAK";
  const weakest = HOOK_PROPERTIES.reduce((a, b) => (checks[b].score < checks[a].score ? b : a), HOOK_PROPERTIES[0]!);
  return {
    hook: text,
    checks: {
      LENGTH: { score: round1(checks.LENGTH.score), detail: checks.LENGTH.detail },
      SPECIFICITY: { score: round1(checks.SPECIFICITY.score), detail: checks.SPECIFICITY.detail },
      STAKES: { score: round1(checks.STAKES.score), detail: checks.STAKES.detail },
      FRONTLOAD: { score: round1(checks.FRONTLOAD.score), detail: checks.FRONTLOAD.detail },
      ADDRESS: { score: round1(checks.ADDRESS.score), detail: checks.ADDRESS.detail },
    },
    weakest,
    flags,
    score: round1(overall),
    verdict,
  };
}

/** Rank a batch of hooks, best first — mirrors `hookscore.py hooks.txt`. */
export function scoreHooks(hooks: string[]): HookResult[] {
  return hooks
    .map((h) => h.trim())
    .filter(Boolean)
    .map(scoreHook)
    .sort((a, b) => b.score - a.score);
}

export function bestHook(hooks: string[]): HookResult | null {
  return scoreHooks(hooks)[0] ?? null;
}
