import type { Platform } from "@/lib/platforms";

/**
 * Shared, client-safe types for the craft engine (deterministic content heuristics ported
 * from the MIT-licensed instagram-agent-skill; see NOTICE). No data files are imported here
 * so client bundles stay small — the lexicons live on the server.
 */

export type HookProperty = "LENGTH" | "SPECIFICITY" | "STAKES" | "FRONTLOAD" | "ADDRESS";
export const HOOK_PROPERTIES: HookProperty[] = ["LENGTH", "SPECIFICITY", "STAKES", "FRONTLOAD", "ADDRESS"];

export interface CraftCheck {
  score: number;
  detail: string;
}

export interface HookResult {
  hook: string;
  checks: Record<HookProperty, CraftCheck>;
  weakest: HookProperty;
  flags: string[];
  score: number;
  verdict: "STRONG" | "OK" | "WEAK";
}

export type BeatLabel = "" | "HOOK" | "MID" | "CTA" | "HOOK/CTA";

export interface BeatRow {
  n: number;
  start: number;
  dur: number;
  words: number;
  text: string;
  concrete: number;
  label: BeatLabel;
  flags: string[];
}

export interface BeatSheet {
  wpm: number;
  target: number | null;
  totalSeconds: number;
  totalWords: number;
  beats: BeatRow[];
  notes: string[];
}

export type LintStatus = "PASS" | "WARN" | "FAIL";

export interface CaptionCheck {
  check: string;
  status: LintStatus;
  detail: string;
}

export interface CaptionLint {
  characters: number;
  limit: number;
  truncateAt: number;
  visible: string;
  truncated: boolean;
  firstLineChars: number;
  hashtags: string[];
  mentions: string[];
  links: string[];
  emoji: number;
  asks: string[];
  checks: CaptionCheck[];
  verdict: "READY" | "REVIEW" | "FIX";
  platform: Platform;
}

export interface HumanizeHit {
  name: string;
  count: number;
  action?: string;
  to?: string;
}

export interface HumanizeReport {
  invisible: HumanizeHit[];
  typographic: HumanizeHit[];
  lexical: { find: string; replace: string; count: number; family: string }[];
  structures: { name: string; count: number; fix: string }[];
}

export interface HumanizeResult {
  text: string;
  report: HumanizeReport;
  removed: number;
  score: DetectResult;
}

export type DetectCheckName = "BURSTINESS" | "SPECIFICITY" | "SLOP DENSITY" | "FINGERPRINT" | "VOICE";
export const DETECT_CHECKS: DetectCheckName[] = ["BURSTINESS", "SPECIFICITY", "SLOP DENSITY", "FINGERPRINT", "VOICE"];

export interface DetectResult {
  checks: Record<DetectCheckName, CraftCheck>;
  score: number;
  verdict: "PASS" | "REVIEW" | "FLAGGED";
  weakest: DetectCheckName;
}

export interface OutlierRow {
  account: string;
  followers?: number | null;
  median?: number | null;
  views: number;
  hook: string;
  url?: string | null;
}

export interface RankedOutlier extends OutlierRow {
  baseline: number;
  outlier: number | null;
  formulaId: number | null;
  formula: string;
  words: number;
  hookScore: number | null;
  hookVerdict: HookResult["verdict"] | null;
}

export interface SwipeReport {
  baseline: "account median" | "follower count";
  n: number;
  accounts: number;
  reels: RankedOutlier[];
  topFormulas: { formula: string; count: number }[];
  topHookScore: number | null;
  bottomHookScore: number | null;
  topWords: number | null;
  bottomWords: number | null;
  unclassified: number;
}

export interface ProfileInput {
  name?: string | null;
  handle?: string | null;
  biography?: string | null;
  website?: string | null;
  followers?: number | null;
  mediaCount?: number | null;
  pinnedCount?: number | null;
  highlights?: string[];
  lastPostAt?: string | null;
  /** Unix seconds of the most recent story, when the platform reports it. */
  lastStoryAt?: string | null;
  category?: string | null;
  contactEnabled?: boolean | null;
  hasProfilePhoto?: boolean | null;
  coversLegible?: boolean | null;
}

export interface ProfileItemScore {
  id: string;
  label: string;
  points: number;
  earned: number;
  status: "full" | "partial" | "missing";
  detail: string;
  fix: string | null;
}

export interface ProfileScore {
  score: number;
  total: number;
  items: ProfileItemScore[];
  fixes: ProfileItemScore[];
}

export type PlaybookSection = "create" | "plan" | "grow" | "engage" | "measure";

export interface PlaybookMeta {
  id: string;
  section: PlaybookSection;
  title: string;
  description: string;
  command: string;
  /** Whether this playbook needs platform data the official APIs do not expose. */
  manual: boolean;
}

/**
 * How many characters each platform shows before "…more". These are approximations — the
 * real cut moves with device, font size and line breaks — which is why the linter asks for
 * a margin instead of engineering a caption to end exactly here.
 */
export const FEED_WINDOW: Record<Platform, number> = {
  instagram: 125,
  x: 140,
  linkedin: 210,
  facebook: 250,
  threads: 200,
  youtube: 100,
  tiktok: 100,
  pinterest: 100,
  reddit: 200,
  bluesky: 140,
  mastodon: 140,
  telegram: 200,
  discord: 140,
  wordpress: 260,
  webhook: 260,
};

/** Instagram's own cap dropped from 30 to 5 in December 2025; the registry still allows 30. */
export const HASHTAG_CAP_OVERRIDE: Partial<Record<Platform, number>> = { instagram: 5 };

export function feedWindow(platform: Platform): number {
  return FEED_WINDOW[platform] ?? 140;
}

export function hashtagCap(platform: Platform, registryCap: number | null): number | null {
  const override = HASHTAG_CAP_OVERRIDE[platform];
  if (override != null) return registryCap == null ? override : Math.min(override, registryCap);
  return registryCap;
}

/* ───────────────────────────── Stored shapes ───────────────────────────── */

/** A content item's format drives every craft check and the publishing pipeline. */
export const CONTENT_FORMATS = ["post", "reel", "carousel", "story", "thread", "article"] as const;
export type ContentFormat = (typeof CONTENT_FORMATS)[number];

/** What the craft panel recorded when the draft was last checked. */
export interface CraftSnapshot {
  checkedAt?: string;
  hook?: HookResult | null;
  beats?: BeatSheet | null;
  caption?: CaptionLint | null;
  detect?: DetectResult | null;
  profile?: ProfileScore | null;
  playbook?: string | null;
  notes?: string[];
}

/** A DM keyword flow: the message that fires after someone DMs the keyword. */
export interface DmDelivery {
  keyword?: string;
  message?: string;
  link?: string;
  /** Hours after the inbound message; Instagram only allows 24 unless a human re-opens. */
  withinHours?: number;
}

export interface DmFollowUp {
  delayHours: number;
  text: string;
}

export const FILLER_TAGS = new Set([
  "#viral", "#fyp", "#explore", "#explorepage", "#foryou", "#foryoupage",
  "#trending", "#instagood", "#love", "#follow", "#like4like", "#reels",
  "#reelsinstagram", "#viralreels", "#instadaily",
]);

export function bar(score: number, width = 24): string {
  const filled = Math.round((score / 100) * width);
  return "#".repeat(Math.max(0, filled)) + ".".repeat(Math.max(0, width - filled));
}
