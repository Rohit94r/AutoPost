import type { BeatRow, BeatSheet } from "@/lib/craft";

/**
 * Port of beats.py from the MIT-licensed instagram-agent-skill.
 *
 * Turns a Reel script into a timed beat sheet before you record it. Timings are an estimate
 * from word count at a words-per-minute rate — close enough to plan an edit, not a substitute
 * for recording. Most people land between 150 and 200 wpm; default 165.
 */

const WORD_RE = /[A-Za-z0-9$%'’-]+/g;
const SENT_RE = /[^.!?]+[.!?]*/g;
const CONCRETE_RE = /\$\s?\d|\b\d[\d,.]*\b|(?<!^)\b[A-Z][a-z]{2,}\b/gm;

const STOPWORDS = new Set([
  "the", "a", "an", "and", "or", "but", "if", "of", "to", "in", "on", "for",
  "with", "that", "this", "it", "is", "are", "was", "were", "be", "been",
  "you", "your", "i", "my", "me", "we", "our", "they", "them", "he", "she",
  "so", "just", "not", "no", "do", "did", "does", "have", "has", "had",
  "will", "can", "at", "as", "by", "from", "out", "up", "off", "one", "all",
]);

const HOOK_WINDOW = 3; // seconds: past this, the thumb has already decided
const MAX_BEAT = 4; // seconds on one idea with no change onscreen
const ABSTRACT_RUN = 3; // beats in a row with nothing checkable

/** "$18,000" is one word when it is spoken, so it is one word here too. */
const words = (text: string) => text.replace(/(?<=\d),(?=\d)/g, "").match(WORD_RE) ?? [];
const round2 = (n: number) => Math.round(n * 100) / 100;

export interface BeatOptions {
  wpm?: number;
  target?: number | null;
}

export function buildBeatSheet(raw: string, opts: BeatOptions = {}): BeatSheet | null {
  const wpm = opts.wpm && opts.wpm > 40 ? opts.wpm : 165;
  const target = opts.target && opts.target > 0 ? opts.target : null;
  const wps = wpm / 60;

  // One line is one beat, unless a line is too long to be one.
  const beats: string[] = [];
  for (const line of raw.split(/\r?\n/).map((l) => l.trim())) {
    if (!line) continue;
    if (words(line).length / wps <= MAX_BEAT * 1.5) {
      beats.push(line);
      continue;
    }
    const parts = (line.match(SENT_RE) ?? []).map((p) => p.trim()).filter(Boolean);
    let buf = "";
    for (const part of parts) {
      const candidate = `${buf} ${part}`.trim();
      if (buf && words(candidate).length / wps > MAX_BEAT) {
        beats.push(buf);
        buf = part;
      } else {
        buf = candidate;
      }
    }
    if (buf) beats.push(buf);
  }
  if (!beats.length) return null;

  const rows: BeatRow[] = [];
  let clock = 0;
  for (let i = 0; i < beats.length; i++) {
    const text = beats[i]!;
    const n = words(text).length;
    const dur = n / wps;
    rows.push({
      n: i + 1,
      start: round2(clock),
      dur: round2(dur),
      words: n,
      text,
      concrete: (text.match(CONCRETE_RE) ?? []).length,
      label: "",
      flags: [],
    });
    clock += dur;
  }
  const total = clock;

  // Label the structural positions a Reel is built around.
  for (const r of rows) {
    if (r.n === 1 || r.start + r.dur <= HOOK_WINDOW) r.label = "HOOK";
  }
  const last = rows[rows.length - 1]!;
  last.label = last.label !== "HOOK" ? "CTA" : "HOOK/CTA";
  const half = total / 2;
  for (const r of rows) {
    if (!r.label && r.start <= half && half < r.start + r.dur) r.label = "MID";
  }

  const notes: string[] = [];
  const first = rows[0]!;
  if (first.dur > HOOK_WINDOW) {
    first.flags.push(`hook runs ${first.dur.toFixed(1)}s, past the ${HOOK_WINDOW}s mark`);
    notes.push(
      `Beat 1 takes ${first.dur.toFixed(1)}s to say. Cut it to ${Math.floor(HOOK_WINDOW * wps)} words or fewer, or the hook lands after the decision has been made.`,
    );
  }
  if (first.concrete === 0) {
    notes.push("Beat 1 has no number and no name in it. Hooks without something checkable are the ones that get scrolled.");
  }

  for (const r of rows) if (r.dur > MAX_BEAT) r.flags.push(`${r.dur.toFixed(1)}s on one beat`);
  const longBeats = rows.filter((r) => r.dur > MAX_BEAT).map((r) => r.n);
  if (longBeats.length) {
    notes.push(
      `Beat(s) ${longBeats.join(", ")} run past ${MAX_BEAT}s. Either split the line or change what is on screen inside it. A static frame is where people leave.`,
    );
  }

  let run = 0;
  let start: number | null = null;
  for (const r of rows) {
    if (r.concrete === 0) {
      run += 1;
      start = start ?? r.n;
      if (run === ABSTRACT_RUN) notes.push(`Beats ${start}-${r.n} have nothing concrete in them. Put a number, a name or a price in one of them.`);
    } else {
      run = 0;
      start = null;
    }
  }

  // Does the last line hand you back to the first one?
  const firstWords = new Set(words(first.text).map((w) => w.toLowerCase()).filter((w) => !STOPWORDS.has(w)));
  const lastWords = new Set(words(last.text).map((w) => w.toLowerCase()).filter((w) => !STOPWORDS.has(w)));
  const loop = [...firstWords].filter((w) => lastWords.has(w)).sort();
  if (loop.length) {
    notes.push(`Loops: the last beat repeats "${loop.slice(0, 3).join(", ")}" from the hook. Second watches are free reach.`);
  } else {
    notes.push("No loop. The last beat shares no word with the hook, so the video ends flat. Echoing one word from beat 1 is the cheapest replay you get.");
  }

  if (target) {
    const delta = total - target;
    if (Math.abs(delta) <= target * 0.1) notes.push(`Length is on target (${total.toFixed(1)}s against ${target}s).`);
    else if (delta > 0) notes.push(`${delta.toFixed(1)}s over target. Cut about ${Math.floor(delta * wps)} words.`);
    else notes.push(`${(-delta).toFixed(1)}s under target. Either add ${Math.floor(-delta * wps)} words or shoot it short. Short is usually right.`);
  }

  return {
    wpm,
    target,
    totalSeconds: round2(total),
    totalWords: rows.reduce((a, r) => a + r.words, 0),
    beats: rows,
    notes,
  };
}

/** `0:12.3` — the display format the upstream script prints. */
export function timecode(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, "0")}`;
}
