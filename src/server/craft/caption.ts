import { type CaptionCheck, type CaptionLint, FILLER_TAGS, feedWindow, hashtagCap } from "@/lib/craft";
import { platformLimits, type Platform } from "@/lib/platforms";

/**
 * Port of caption.py from the MIT-licensed instagram-agent-skill, generalised so the same
 * checks run for X, LinkedIn, Instagram and the blog. Instagram's constants (2200 chars,
 * 125-char feed window, 5 hashtags) come from the platform registry instead of being baked in.
 */

const HASHTAG_RE = /(?:^|\s)(#[A-Za-z0-9_]+)/g;
const MENTION_RE = /(?:^|\s)(@[A-Za-z0-9_.]+)/g;
const LINK_RE = /https?:\/\/\S+|\bwww\.\S+|\b[a-z0-9-]+\.(?:com|co|io|net|org|ai|app)\/\S*/gi;
const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u2600-\u27BF\u2190-\u21FF\uFE0F]/gu;
const CONCRETE_RE = /\$\s?\d|\b\d[\d,.]*\b|(?<!^)\b[A-Z][a-z]{2,}\b/gm;

const ASKS: [RegExp, string][] = [
  [/\bcomment (?:the word |")?[A-Z0-9]{2,}\b/i, "comment a keyword"],
  [/\b(?:dm|message) me\b/i, "DM me"],
  [/\bsave (?:this|it)\b/i, "save this"],
  [/\bshare (?:this|it)\b/i, "share this"],
  [/\bfollow (?:me|for)\b/i, "follow"],
  [/\blink in (?:my )?bio\b/i, "link in bio"],
  [/\b(?:swipe|tap) (?:through|left|right|for|to)\b/i, "swipe or tap"],
  [/\btell me\b|\bwhat would you\b|\bwhich one\b/i, "answer a question"],
];

export interface CaptionOptions {
  platform?: Platform;
  /** Terms the post should be findable for. */
  keywords?: string[];
  /** Override the feed cut for testing a tighter window. */
  truncateAt?: number;
}

export function lintCaption(input: string, opts: CaptionOptions = {}): CaptionLint {
  const platform = opts.platform ?? "instagram";
  const limits = platformLimits(platform);
  const limit = limits.maxChars;
  const cut = Math.max(20, opts.truncateAt ?? feedWindow(platform));
  const tagsCap = hashtagCap(platform, limits.maxHashtags);

  const text = input.replace(/[ \t]+$/gm, "").trim();
  const chars = [...text].length;
  const lines = text.split("\n");
  const firstLine = (lines[0] ?? "").trim();
  const tags = [...text.matchAll(HASHTAG_RE)].map((m) => m[1] ?? "").filter(Boolean);
  const mentions = [...text.matchAll(MENTION_RE)].map((m) => m[1] ?? "").filter(Boolean);
  const links = text.match(LINK_RE) ?? [];
  const emoji = text.match(EMOJI_RE) ?? [];
  const visible = chars <= cut ? text : [...text].slice(0, cut).join("");
  const truncated = chars > cut;
  const asks = ASKS.filter(([re]) => re.test(text)).map(([, name]) => name);
  const filler = tags.filter((t) => FILLER_TAGS.has(t.toLowerCase()));
  const keywords = (opts.keywords ?? []).map((k) => k.trim()).filter(Boolean);
  const checks: CaptionCheck[] = [];
  const add = (check: string, status: CaptionCheck["status"], detail: string) => checks.push({ check, status, detail });

  add("LENGTH", chars > limit ? "FAIL" : "PASS", `${chars} / ${limit} characters${chars > limit ? `, ${chars - limit} over the limit` : ""}`);

  if (!firstLine) add("FIRST LINE", "FAIL", "the caption opens on a blank line");
  else if (firstLine.startsWith("#") || firstLine.startsWith("@")) add("FIRST LINE", "FAIL", "opens on a hashtag or a mention, which is the one position worth a sentence");
  else if ([...firstLine].length > cut) add("FIRST LINE", "WARN", `${[...firstLine].length} characters, so it gets cut at ${cut} mid-thought. Fine if the cut is a cliffhanger, bad if it is a subordinate clause`);
  else add("FIRST LINE", "PASS", `${[...firstLine].length} characters, lands whole`);

  const concrete = visible.match(CONCRETE_RE) ?? [];
  add("HOOK IS CONCRETE", concrete.length ? "PASS" : "WARN", `${concrete.length} number(s) or name(s) in the visible window${concrete.length ? "" : " - nothing checkable before the tap"}`);

  if (tagsCap != null && tags.length > tagsCap) {
    add("HASHTAGS", "FAIL", `${tags.length} tags, over the cap of ${tagsCap} for ${platform}. Tags past the limit do not count and the block reads as old`);
  } else if (tagsCap != null && tags.length === tagsCap && filler.length) {
    add("HASHTAGS", "WARN", `${tags.length} tags, at the cap, and ${filler.length} of them generic. Spend them on topics`);
  } else if (filler.length) {
    add("HASHTAGS", "WARN", `${tags.length} tags, ${filler.length} of them generic (${filler.slice(0, 3).join(", ")}). Those describe nothing`);
  } else {
    add("HASHTAGS", "PASS", `${tags.length} tag(s)${tags.length ? `: ${tags.join(" ")}` : ""}`);
  }

  if (!tags.length) add("TAG PLACEMENT", "PASS", "no tags to place");
  else if (tags.some((t) => new RegExp(`(?:^|\\s)${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(visible))) {
    add("TAG PLACEMENT", "WARN", "a hashtag is inside the visible window, spending feed space on a label");
  } else add("TAG PLACEMENT", "PASS", "tags are below the fold");

  add("LINKS", links.length ? "WARN" : "PASS", links.length ? `${links.length} link(s) in the caption; on most platforms captions are not clickable. Move it to the bio, the first comment or the DM` : "no dead links in the body");

  if (asks.length === 1) add("ONE ASK", "PASS", `one call to action: ${asks[0]}`);
  else if (!asks.length) add("ONE ASK", "WARN", "no call to action. Decide what this post is for");
  else add("ONE ASK", "WARN", `${asks.length} asks (${asks.join(", ")}). Two asks is the same as none`);

  const density = (emoji.length * 100) / Math.max(chars, 1);
  add("EMOJI", density > 4 ? "WARN" : "PASS", `${emoji.length} emoji, ${density.toFixed(1)} per 100 characters${density > 4 ? " - reads as decoration" : ""}`);

  if (keywords.length) {
    const low = text.toLowerCase();
    const found = keywords.filter((k) => low.includes(k.toLowerCase()));
    const missing = keywords.filter((k) => !low.includes(k.toLowerCase()));
    const inWindow = found.filter((k) => visible.toLowerCase().includes(k.toLowerCase()));
    const status: CaptionCheck["status"] = !missing.length ? "PASS" : found.length ? "WARN" : "FAIL";
    add("SEARCH TERMS", status, `${found.length}/${keywords.length} present${found.length ? `, ${inWindow.length} in the visible window` : ""}${missing.length ? `. Missing: ${missing.join(", ")}` : ""}`);
  }

  const fails = checks.filter((c) => c.status === "FAIL").length;
  const warns = checks.filter((c) => c.status === "WARN").length;

  return {
    characters: chars,
    limit,
    truncateAt: cut,
    visible,
    truncated,
    firstLineChars: [...firstLine].length,
    hashtags: tags,
    mentions,
    links,
    emoji: emoji.length,
    asks,
    checks,
    verdict: fails ? "FIX" : warns ? "REVIEW" : "READY",
    platform,
  };
}
