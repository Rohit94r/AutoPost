/**
 * Client-safe platform metadata and text-limit validation.
 * Limits reflect the platforms' documented constraints; keep them here (one place) so UI
 * warnings and server-side validation never disagree.
 */
export const PLATFORMS = [
  "linkedin",
  "instagram",
  "x",
  "facebook",
  "threads",
  "youtube",
  "tiktok",
  "pinterest",
  "reddit",
  "bluesky",
  "mastodon",
  "telegram",
  "discord",
  "wordpress",
  "webhook",
] as const;
export type Platform = (typeof PLATFORMS)[number];

/**
 * Platforms that are live for customers right now. Everything else is shown as
 * "Coming soon" (dashboard, accounts, composer) instead of being offered for connection.
 * "Blog website" covers both WordPress and custom-site webhooks.
 */
export const FOCUS_PLATFORMS = ["x", "linkedin", "instagram", "wordpress", "webhook"] as const satisfies readonly Platform[];
export type FocusPlatform = (typeof FOCUS_PLATFORMS)[number];

export const isFocusPlatform = (p: Platform): p is FocusPlatform => (FOCUS_PLATFORMS as readonly Platform[]).includes(p);

/** Platforms not offered or advertised for now. Their code stays, so listing them again is a one-line change. */
export const HIDDEN_PLATFORMS: readonly Platform[] = ["facebook"];
export const VISIBLE_PLATFORMS = PLATFORMS.filter((p) => !HIDDEN_PLATFORMS.includes(p));

/** Visible platforms that aren't part of the current focus — shown as "Coming soon". */
export const COMING_SOON_PLATFORMS = VISIBLE_PLATFORMS.filter((p) => !isFocusPlatform(p));

export interface PlatformLimits {
  maxChars: number;
  maxHashtags: number | null;
  maxMentions: number | null;
  requiresMedia: boolean;
  /** Media kinds the platform requires (e.g. YouTube/TikTok need a video). */
  requiresKind?: "video" | "image" | null;
  maxImages: number;
  maxVideos: number;
  imageMimeTypes: string[];
  videoMimeTypes: string[];
  weightedCount: boolean;
  /** Count user-perceived characters (graphemes) instead of code points. */
  graphemeCount?: boolean;
}

export type ConnectionType = "oauth" | "credentials";
export type PlatformGroup = "social" | "video" | "community" | "messaging" | "web";

export interface PlatformInfo {
  label: string;
  short: string;
  color: string;
  docs: string;
  group: PlatformGroup;
  connection: ConnectionType;
  /** What we can do through the official API (shown honestly in the UI). */
  can: { publish: boolean; comments: "read_reply" | "read" | "none"; mentions: boolean; metrics: boolean; importPosts: boolean };
  /** One line for customers: what this app does here. */
  note: string;
  /** Operator-only detail (approvals, billing, server requirements), shown to admins. */
  adminNote?: string;
}

export const PLATFORM_META: Record<Platform, PlatformInfo> = {
  linkedin: {
    label: "LinkedIn",
    short: "in",
    color: "#0A66C2",
    docs: "https://learn.microsoft.com/linkedin/marketing/community-management/shares/posts-api",
    group: "social",
    connection: "oauth",
    can: { publish: true, comments: "read_reply", mentions: false, metrics: true, importPosts: false },
    note: "Post text, up to 20 photos, a video or a link card to your LinkedIn profile, with an optional first comment.",
    adminNote: "Comments, replies and analytics need LinkedIn Community Management API approval (organization pages).",
  },
  instagram: {
    label: "Instagram",
    short: "ig",
    color: "#E1306C",
    docs: "https://developers.facebook.com/docs/instagram-platform/content-publishing",
    group: "social",
    connection: "oauth",
    can: { publish: true, comments: "read_reply", mentions: false, metrics: true, importPosts: true },
    note: "Post photos, carousels, Reels and Stories to an Instagram Business or Creator account, reply to comments and send keyword DMs.",
    adminNote: "Instagram downloads media from a public HTTPS URL, so APP_BASE_URL must be your public domain.",
  },
  x: {
    label: "X",
    short: "x",
    color: "#e7e9ea",
    docs: "https://docs.x.com/x-api/posts/create-post",
    group: "social",
    connection: "oauth",
    can: { publish: true, comments: "read_reply", mentions: true, metrics: true, importPosts: true },
    note: "Post to X, including threads, and answer people who mention you.",
    adminNote: "Pay-per-use API: posts with links and every read cost credits on your X developer account.",
  },
  facebook: {
    label: "Facebook Pages",
    short: "fb",
    color: "#1877F2",
    docs: "https://developers.facebook.com/docs/pages-api/posts",
    group: "social",
    connection: "oauth",
    can: { publish: true, comments: "read_reply", mentions: false, metrics: true, importPosts: true },
    note: "Post to Facebook Pages you manage and reply to comments.",
  },
  threads: {
    label: "Threads",
    short: "th",
    color: "#ffffff",
    docs: "https://developers.facebook.com/docs/threads",
    group: "social",
    connection: "oauth",
    can: { publish: true, comments: "read_reply", mentions: true, metrics: true, importPosts: true },
    note: "Post text, photos and videos (up to 500 characters) and reply to comments.",
  },
  youtube: {
    label: "YouTube",
    short: "yt",
    color: "#FF0033",
    docs: "https://developers.google.com/youtube/v3/guides/uploading_a_video",
    group: "video",
    connection: "oauth",
    can: { publish: true, comments: "read_reply", mentions: false, metrics: true, importPosts: true },
    note: "Upload videos to your YouTube channel and reply to comments.",
    adminNote: "Unverified Google projects can only upload private videos; about 100 uploads a day per app.",
  },
  tiktok: {
    label: "TikTok",
    short: "tt",
    color: "#25F4EE",
    docs: "https://developers.tiktok.com/doc/content-posting-api-get-started",
    group: "video",
    connection: "oauth",
    can: { publish: true, comments: "none", mentions: false, metrics: true, importPosts: true },
    note: "Post videos to your TikTok account.",
    adminNote: "Until TikTok audits the app (Direct Post), new posts are private to the creator.",
  },
  pinterest: {
    label: "Pinterest",
    short: "pin",
    color: "#E60023",
    docs: "https://developers.pinterest.com/docs/api/v5/pins-create",
    group: "social",
    connection: "oauth",
    can: { publish: true, comments: "none", mentions: false, metrics: true, importPosts: false },
    note: "Create Pins with your photos on a board you choose.",
    adminNote: "Trial access creates sandbox Pins until Pinterest grants Standard access.",
  },
  reddit: {
    label: "Reddit",
    short: "rd",
    color: "#FF4500",
    docs: "https://www.reddit.com/dev/api/#POST_api_submit",
    group: "community",
    connection: "oauth",
    can: { publish: true, comments: "read_reply", mentions: true, metrics: true, importPosts: false },
    note: "Post to your profile or a subreddit you choose. Follow each subreddit's rules.",
    adminNote: "Reddit requires API approval for new apps; commercial use needs an agreement.",
  },
  bluesky: {
    label: "Bluesky",
    short: "bs",
    color: "#1185FE",
    docs: "https://docs.bsky.app/docs/advanced-guides/posts",
    group: "social",
    connection: "credentials",
    can: { publish: true, comments: "read_reply", mentions: true, metrics: true, importPosts: true },
    note: "Connect with an App Password (Settings → Privacy and security → App passwords), never your main password.",
  },
  mastodon: {
    label: "Mastodon",
    short: "md",
    color: "#6364FF",
    docs: "https://docs.joinmastodon.org/methods/statuses/",
    group: "social",
    connection: "credentials",
    can: { publish: true, comments: "read_reply", mentions: true, metrics: true, importPosts: true },
    note: "Connect with your instance URL and an access token from Preferences → Development (scopes: read, write).",
  },
  telegram: {
    label: "Telegram",
    short: "tg",
    color: "#26A5E4",
    docs: "https://core.telegram.org/bots/api#sendmessage",
    group: "messaging",
    connection: "credentials",
    can: { publish: true, comments: "none", mentions: false, metrics: false, importPosts: false },
    note: "Posts to a channel through your bot. Add the bot as a channel admin first.",
  },
  discord: {
    label: "Discord",
    short: "dc",
    color: "#5865F2",
    docs: "https://discord.com/developers/docs/resources/webhook#execute-webhook",
    group: "messaging",
    connection: "credentials",
    can: { publish: true, comments: "none", mentions: false, metrics: false, importPosts: false },
    note: "Posts to a channel through a webhook (Channel settings → Integrations → Webhooks).",
  },
  wordpress: {
    label: "WordPress / blog",
    short: "wp",
    color: "#3858E9",
    docs: "https://developer.wordpress.org/rest-api/reference/posts/",
    group: "web",
    connection: "credentials",
    can: { publish: true, comments: "read_reply", mentions: false, metrics: false, importPosts: true },
    note: "Publishes to your own WordPress site with an Application Password (Users → Profile).",
  },
  webhook: {
    label: "Your website",
    short: "web",
    color: "#a3e635",
    docs: "/help#webhooks",
    group: "web",
    connection: "credentials",
    can: { publish: true, comments: "none", mentions: false, metrics: false, importPosts: false },
    note: "Publish to your own website (not WordPress): your site reads a JSON or RSS feed, or FLOWT pushes signed JSON to your endpoint.",
  },
};

/* ───────────────────────── Per-destination publishing options ───────────────────────── */

/** Instagram post type. "auto": a carousel for 2+ files, a Reel for one video, else a feed photo. */
export const IG_FORMATS = ["auto", "feed", "reel", "story"] as const;
export type IgFormat = (typeof IG_FORMATS)[number];
export type ResolvedIgFormat = "feed" | "reel" | "story" | "carousel";

/** Options stored on each platform version of a post (content_variants.options). */
export interface VariantOptions {
  igFormat?: IgFormat;
  /** Posted as the first comment right after publishing (Instagram, LinkedIn; a reply on X). */
  firstComment?: string;
  /** Post title for blogs and websites (WordPress, Your website). Defaults to the first line. */
  title?: string;
}

/** Platforms whose posts have a title of their own. */
export const TITLED_PLATFORMS: readonly Platform[] = ["wordpress", "webhook"];

/** Platforms that can post a first comment on the new post through their API. */
export const FIRST_COMMENT_PLATFORMS: readonly Platform[] = ["instagram", "linkedin", "x"];
export const FIRST_COMMENT_MAX: Partial<Record<Platform, number>> = { instagram: 2200, linkedin: 1250, x: 280 };

export function resolveIgFormat(format: IgFormat | undefined, media: { kind: "image" | "video" }[]): ResolvedIgFormat {
  if (format === "story") return "story";
  if (media.length > 1) return "carousel";
  if (format === "reel" || media[0]?.kind === "video") return "reel";
  return "feed";
}

/** X threads: posts are separated by a line that contains only "---". */
const THREAD_SEPARATOR = /\r?\n[ \t]*-{3,}[ \t]*(?:\r?\n|$)/;
export const MAX_THREAD_POSTS = 25;

export function splitThread(text: string): string[] {
  const parts = text
    .split(THREAD_SEPARATOR)
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.length ? parts : [text.trim()];
}

export const joinThread = (parts: string[]) => parts.join("\n\n---\n\n");

/**
 * Break long text into posts that each fit `max` (X weighted length by default): whole paragraphs
 * first, then sentences, then words. Never splits inside a word unless the word alone is too long.
 */
export function autoSplitThread(text: string, max = 280, measure: (s: string) => number = xWeightedLength): string[] {
  const out: string[] = [];
  let cur = "";
  const flush = () => {
    if (cur.trim()) out.push(cur.trim());
    cur = "";
  };
  const place = (piece: string, joiner: string, level: 0 | 1 | 2) => {
    const next = cur ? cur + joiner + piece : piece;
    if (measure(next.trim()) <= max) return void (cur = next);
    if (measure(piece.trim()) <= max) {
      flush();
      cur = piece.trimStart();
      return;
    }
    // Too long on its own: break it into sentences, then words.
    if (level === 0) {
      const sentences = piece.match(/[^.!?\n]+(?:[.!?]+["')\]]*|\n|$)\s*/g) ?? [];
      if (sentences.length > 1) return sentences.forEach((s, i) => place(s, i === 0 ? joiner : "", 1));
    }
    if (level <= 1) {
      const words = piece.split(/(?<=\s)/);
      if (words.length > 1) return words.forEach((w, i) => place(w, i === 0 ? joiner : "", 2));
    }
    // One word longer than a whole post: hard cut.
    flush();
    for (let i = 0; i < piece.length; ) {
      let end = Math.min(piece.length, i + max);
      while (end > i + 1 && measure(piece.slice(i, end)) > max) end--;
      cur = piece.slice(i, end);
      flush();
      i = end;
    }
  };
  for (const para of splitThread(text).join("\n\n").split(/\n{2,}/)) if (para.trim()) place(para.trim(), "\n\n", 0);
  flush();
  return out;
}

const IMG_COMMON = ["image/jpeg", "image/png", "image/webp"];

const LIMITS: Record<Platform, PlatformLimits> = {
  // WebP is converted to JPEG automatically before upload. 2–20 images become a multi-image post.
  linkedin: { maxChars: 3000, maxHashtags: null, maxMentions: null, requiresMedia: false, maxImages: 20, maxVideos: 1, imageMimeTypes: [...IMG_COMMON, "image/gif"], videoMimeTypes: ["video/mp4"], weightedCount: false },
  // Instagram publishing accepts JPEG only; PNG/WebP are converted to JPEG automatically.
  // Up to 10 files make a carousel. Hashtags: Instagram cut the cap to 5 per post (December 2025).
  instagram: { maxChars: 2200, maxHashtags: 5, maxMentions: 20, requiresMedia: true, maxImages: 10, maxVideos: 10, imageMimeTypes: IMG_COMMON, videoMimeTypes: ["video/mp4", "video/quicktime"], weightedCount: false },
  x: { maxChars: 280, maxHashtags: null, maxMentions: null, requiresMedia: false, maxImages: 4, maxVideos: 1, imageMimeTypes: [...IMG_COMMON, "image/gif"], videoMimeTypes: ["video/mp4"], weightedCount: true },
  facebook: { maxChars: 63206, maxHashtags: null, maxMentions: null, requiresMedia: false, maxImages: 1, maxVideos: 1, imageMimeTypes: [...IMG_COMMON, "image/gif"], videoMimeTypes: ["video/mp4", "video/quicktime"], weightedCount: false },
  threads: { maxChars: 500, maxHashtags: 1, maxMentions: null, requiresMedia: false, maxImages: 1, maxVideos: 1, imageMimeTypes: IMG_COMMON, videoMimeTypes: ["video/mp4", "video/quicktime"], weightedCount: false },
  youtube: { maxChars: 5000, maxHashtags: 15, maxMentions: null, requiresMedia: true, requiresKind: "video", maxImages: 0, maxVideos: 1, imageMimeTypes: [], videoMimeTypes: ["video/mp4", "video/quicktime"], weightedCount: false },
  tiktok: { maxChars: 2200, maxHashtags: null, maxMentions: null, requiresMedia: true, requiresKind: "video", maxImages: 0, maxVideos: 1, imageMimeTypes: [], videoMimeTypes: ["video/mp4", "video/quicktime"], weightedCount: false },
  pinterest: { maxChars: 500, maxHashtags: null, maxMentions: null, requiresMedia: true, requiresKind: "image", maxImages: 1, maxVideos: 0, imageMimeTypes: IMG_COMMON, videoMimeTypes: [], weightedCount: false },
  reddit: { maxChars: 40000, maxHashtags: null, maxMentions: null, requiresMedia: false, maxImages: 0, maxVideos: 0, imageMimeTypes: [], videoMimeTypes: [], weightedCount: false },
  bluesky: { maxChars: 300, maxHashtags: null, maxMentions: null, requiresMedia: false, maxImages: 4, maxVideos: 0, imageMimeTypes: IMG_COMMON, videoMimeTypes: [], weightedCount: false, graphemeCount: true },
  mastodon: { maxChars: 500, maxHashtags: null, maxMentions: null, requiresMedia: false, maxImages: 4, maxVideos: 1, imageMimeTypes: [...IMG_COMMON, "image/gif"], videoMimeTypes: ["video/mp4", "video/quicktime"], weightedCount: false },
  telegram: { maxChars: 4096, maxHashtags: null, maxMentions: null, requiresMedia: false, maxImages: 1, maxVideos: 1, imageMimeTypes: [...IMG_COMMON, "image/gif"], videoMimeTypes: ["video/mp4"], weightedCount: false },
  discord: { maxChars: 2000, maxHashtags: null, maxMentions: null, requiresMedia: false, maxImages: 4, maxVideos: 1, imageMimeTypes: [...IMG_COMMON, "image/gif"], videoMimeTypes: ["video/mp4", "video/quicktime"], weightedCount: false },
  wordpress: { maxChars: 100000, maxHashtags: null, maxMentions: null, requiresMedia: false, maxImages: 1, maxVideos: 0, imageMimeTypes: [...IMG_COMMON, "image/gif"], videoMimeTypes: [], weightedCount: false },
  webhook: { maxChars: 100000, maxHashtags: null, maxMentions: null, requiresMedia: false, maxImages: 10, maxVideos: 4, imageMimeTypes: [...IMG_COMMON, "image/gif"], videoMimeTypes: ["video/mp4", "video/quicktime"], weightedCount: false },
};

export function platformLimits(platform: Platform, opts: { xMaxLength?: number } = {}): PlatformLimits {
  const l = LIMITS[platform];
  return platform === "x" && opts.xMaxLength ? { ...l, maxChars: opts.xMaxLength } : l;
}

export const isPlatform = (v: unknown): v is Platform => typeof v === "string" && (PLATFORMS as readonly string[]).includes(v);

const URL_RE = /\bhttps?:\/\/[^\s<>"']+/gi;
const HASHTAG_RE = /(^|\s)#[\p{L}\p{N}_]+/gu;
const MENTION_RE = /(^|\s)@[\w.]+/g;

/**
 * X counts text with weights: URLs are always 23 chars (t.co), code points in the
 * "light" ranges count 1, everything else (CJK, most emoji) counts 2. Text is NFC-normalized.
 * Mirrors twitter-text v3 config: ranges 0–4351, 8192–8205, 8208–8223, 8242–8247.
 */
export function xWeightedLength(text: string): number {
  const normalized = text.normalize("NFC");
  let length = 0;
  let rest = normalized;
  const urls = normalized.match(URL_RE) ?? [];
  for (const url of urls) {
    length += 23;
    rest = rest.replace(url, "");
  }
  for (const ch of rest) {
    const cp = ch.codePointAt(0) ?? 0;
    const light =
      (cp >= 0 && cp <= 4351) || (cp >= 8192 && cp <= 8205) || (cp >= 8208 && cp <= 8223) || (cp >= 8242 && cp <= 8247);
    length += light ? 1 : 2;
  }
  return length;
}

export function countHashtags(text: string): number {
  return (text.match(HASHTAG_RE) ?? []).length;
}

export function countMentions(text: string): number {
  return (text.match(MENTION_RE) ?? []).length;
}

export function composeFinalText(body: string, hashtags: string[] = []): string {
  const tags = hashtags
    .map((h) => h.trim().replace(/^#*/, ""))
    .filter(Boolean)
    .filter((h) => !new RegExp(`(^|\\s)#${escapeRegExp(h)}(\\b|$)`, "iu").test(body))
    .map((h) => `#${h}`);
  return tags.length ? `${body.trimEnd()}\n\n${tags.join(" ")}` : body;
}

/** Platforms where caption links aren't clickable (or a separate link field is used instead). */
export const NO_INLINE_LINKS: ReadonlySet<Platform> = new Set<Platform>(["instagram", "tiktok", "pinterest"]);

/**
 * Exactly the text that will be sent to a platform: body + hashtags + link.
 * Links are appended for LinkedIn and X (Instagram captions can't hold clickable links).
 * Used by the composer, pre-publish validation and the executor so they never disagree.
 */
export function finalPostText(platform: Platform, body: string, hashtags: string[] = [], linkUrl?: string | null): string {
  const text = composeFinalText(body, hashtags);
  if (linkUrl && !NO_INLINE_LINKS.has(platform) && !text.includes(linkUrl)) return `${text}\n\n${linkUrl}`;
  return text;
}

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function validateMedia(platform: Platform, media: { kind: "image" | "video"; mimeType: string }[], options: VariantOptions = {}): ValidationIssue[] {
  const limits = platformLimits(platform);
  const label = PLATFORM_META[platform].label;
  const issues: ValidationIssue[] = [];
  const images = media.filter((m) => m.kind === "image");
  const videos = media.filter((m) => m.kind === "video");
  if (platform === "instagram") {
    const fmt = resolveIgFormat(options.igFormat, media);
    if (fmt === "story" && media.length > 1) issues.push({ level: "error", code: "story_one_file", message: "An Instagram Story takes one photo or video. Remove the extra files or post them as separate stories." });
    if (options.igFormat === "reel" && (media.length !== 1 || videos.length !== 1)) issues.push({ level: "error", code: "reel_needs_video", message: "An Instagram Reel needs exactly one video." });
    if (fmt === "carousel" && media.length > 10) issues.push({ level: "error", code: "too_many_items", message: "An Instagram carousel holds up to 10 photos or videos." });
  } else {
    if (images.length > limits.maxImages) issues.push({ level: "error", code: "too_many_images", message: `${label} supports up to ${limits.maxImages} image(s) per post here.` });
    if (videos.length > limits.maxVideos) issues.push({ level: "error", code: "too_many_videos", message: `${label} supports ${limits.maxVideos} video per post.` });
    if (images.length && videos.length) issues.push({ level: "error", code: "mixed_media", message: `${label} posts can't mix images and video here.` });
  }
  if (limits.requiresKind && media.length && !media.some((m) => m.kind === limits.requiresKind)) {
    issues.push({ level: "error", code: "media_kind", message: `${label} needs ${limits.requiresKind === "video" ? "a video" : "an image"}.` });
  }
  for (const m of media) {
    const allowed = m.kind === "image" ? limits.imageMimeTypes : limits.videoMimeTypes;
    if (!allowed.includes(m.mimeType)) issues.push({ level: "error", code: "media_format", message: `${label} doesn't accept ${m.mimeType}.` });
  }
  return issues;
}

export interface ValidationIssue {
  level: "error" | "warning";
  code: string;
  message: string;
}

export function graphemeLength(text: string): number {
  const Seg = (Intl as unknown as { Segmenter?: new (l?: string, o?: { granularity: string }) => { segment(s: string): Iterable<unknown> } }).Segmenter;
  if (!Seg) return [...text].length;
  let n = 0;
  for (const _ of new Seg(undefined, { granularity: "grapheme" }).segment(text)) n++;
  return n;
}

export function textLength(platform: Platform, text: string): number {
  if (platform === "x") return xWeightedLength(text);
  if (LIMITS[platform].graphemeCount) return graphemeLength(text);
  return [...text].length;
}

export function validateText(
  platform: Platform,
  text: string,
  opts: { mediaCount?: number; xMaxLength?: number; options?: VariantOptions } = {},
): ValidationIssue[] {
  const limits = platformLimits(platform, opts);
  const issues: ValidationIssue[] = [];
  const label = PLATFORM_META[platform].label;
  const thread = platform === "x" ? splitThread(text) : [text];
  const len = Math.max(...thread.map((t) => textLength(platform, t)));
  const firstComment = opts.options?.firstComment?.trim();
  if (firstComment && FIRST_COMMENT_PLATFORMS.includes(platform)) {
    const max = FIRST_COMMENT_MAX[platform] ?? limits.maxChars;
    const n = textLength(platform, firstComment);
    if (n > max) issues.push({ level: "error", code: "first_comment_too_long", message: `${label} first comment allows ${max} characters; this has ${n}.` });
  }
  const story = platform === "instagram" && opts.options?.igFormat === "story";
  if (story && text.trim()) issues.push({ level: "warning", code: "story_caption", message: "Instagram Stories don't show a caption. The text stays in FLOWT only." });
  if (text.trim().length === 0 && !(opts.mediaCount && platform !== "linkedin")) {
    issues.push({ level: "error", code: "empty", message: `${label} post text is empty.` });
  }
  if (thread.length > 1) {
    if (thread.length > MAX_THREAD_POSTS) issues.push({ level: "error", code: "thread_too_long", message: `X threads here are limited to ${MAX_THREAD_POSTS} posts; this has ${thread.length}.` });
    thread.forEach((t, i) => {
      const n = textLength(platform, t);
      if (n > limits.maxChars) issues.push({ level: "error", code: "too_long", message: `Post ${i + 1} of ${thread.length} in the thread is ${n}/${limits.maxChars} (weighted).` });
    });
  } else if (len > limits.maxChars) {
    issues.push({
      level: "error",
      code: "too_long",
      message: `${label} allows ${limits.maxChars} characters${limits.weightedCount ? " (weighted)" : ""}; this has ${len}.`,
    });
  } else if (len > limits.maxChars * 0.9) {
    issues.push({ level: "warning", code: "near_limit", message: `${label} text is close to the ${limits.maxChars} limit.` });
  }
  const tags = countHashtags(text);
  if (limits.maxHashtags !== null && tags > limits.maxHashtags) {
    issues.push({ level: "error", code: "too_many_hashtags", message: `${label} allows at most ${limits.maxHashtags} hashtags.` });
  } else if (tags > 5 && platform !== "instagram") {
    issues.push({ level: "warning", code: "many_hashtags", message: `${tags} hashtags may look spammy on ${label}.` });
  }
  if (limits.maxMentions !== null && countMentions(text) > limits.maxMentions) {
    issues.push({ level: "error", code: "too_many_mentions", message: `${label} allows at most ${limits.maxMentions} @mentions.` });
  }
  if (limits.requiresMedia && !opts.mediaCount) {
    const what = limits.requiresKind === "video" ? "a video" : limits.requiresKind === "image" ? "an image" : "an image or video";
    issues.push({ level: "error", code: "media_required", message: `${label} posts require ${what}.` });
  }
  return issues;
}
