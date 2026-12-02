import rubric from "@/data/craft/rubric.json";
import type { ProfileInput, ProfileItemScore, ProfileScore } from "@/lib/craft";

/**
 * Scoring for the 12-part Instagram profile rubric (MIT, see NOTICE). The upstream rubric is
 * prose written for a human reviewer; this turns each item into a deterministic check against
 * profile fields the official API actually returns, and returns the same fix-first ordering.
 */

const ITEMS = rubric.items as { id: string; points: number; full_marks: string; common_fail: string }[];

const LABELS: Record<string, string> = {
  name_field: "Name field",
  bio_first_line: "Bio first line",
  bio_body: "Bio body",
  pinned_three: "Pinned three",
  link: "Link",
  highlights: "Highlights",
  grid_legibility: "Grid legibility",
  photo: "Profile photo",
  handle: "Handle",
  category_contact: "Category + contact",
  recent_activity: "Recent activity",
  story_presence: "Stories",
};

/** Generic highlight names that answer no buyer question. */
const GENERIC_HIGHLIGHTS = new Set(["random", "life", "faves", "favs", "me", "fun", "vibes", "other", "misc", "stuff", "daily"]);
const LINK_AGGREGATORS = ["linktr.ee", "beacons.ai", "linkin.bio", "bio.link", "allmylinks", "campsite.bio"];

const DAY = 86_400_000;

function daysSince(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return (Date.now() - t) / DAY;
}

function item(
  id: string,
  earned: number,
  detail: string,
  fix: string | null,
): ProfileItemScore {
  const def = ITEMS.find((i) => i.id === id);
  const points = def?.points ?? 0;
  const clamped = Math.max(0, Math.min(points, earned));
  const status: ProfileItemScore["status"] = clamped >= points ? "full" : clamped > 0 ? "partial" : "missing";
  return { id, label: LABELS[id] ?? id, points, earned: Math.round(clamped * 10) / 10, status, detail, fix: status === "full" ? null : fix };
}

function scoreNameField(p: ProfileInput) {
  const name = (p.name ?? "").trim();
  const handle = (p.handle ?? "").replace(/^@/, "").trim();
  if (!name) return item("name_field", 0, "No name field set.", "Put your name plus what you do in searchable words: 'Dana Ruiz | Proposal templates'. Instagram indexes this field.");
  const descriptive = /[|•·—–-]/.test(name) || name.split(/\s+/).length > 3;
  const sameAsHandle = handle && name.toLowerCase().replace(/\s+/g, "") === handle.toLowerCase();
  if (sameAsHandle) return item("name_field", 0, `The name field repeats the handle (${handle}).`, "The name field is indexed by search. Spend it on what you do, not your handle.");
  if (descriptive) return item("name_field", 12, `"${name}" carries a name and a role.`, null);
  return item("name_field", 7, `"${name}" is a name only.`, "Add the thing people search for: 'Name | what you do'.");
}

function scoreBio(p: ProfileInput) {
  const bio = (p.biography ?? "").trim();
  const [firstLine = "", ...rest] = bio.split(/\r?\n/);
  const line = firstLine.trim();
  const body = rest.join("\n").trim();
  const pipeList = (line.match(/[|•·]/g) ?? []).length >= 2;
  const emojiCount = (line.match(/[\u{1F300}-\u{1FAFF}]/gu) ?? []).length;

  let first: ProfileItemScore;
  if (!line) first = item("bio_first_line", 0, "The bio opens on a blank line.", "Line one should name who this is for and what changes for them.");
  else if (pipeList && emojiCount >= 2) first = item("bio_first_line", 3, "Line one is a pipe-separated, emoji-led list.", "Replace the label list with one sentence a stranger would recognise themselves in.");
  else if (pipeList) first = item("bio_first_line", 7, "Line one is a pipe-separated list of labels.", "Say who it is for and what changes for them, in their words.");
  else if (line.length < 20) first = item("bio_first_line", 7, `Line one is only ${line.length} characters.`, "Use the line for who it is for and what changes for them.");
  else first = item("bio_first_line", 12, `Line one: "${line.slice(0, 80)}"`, null);

  let bodyScore: ProfileItemScore;
  if (!body) bodyScore = item("bio_body", 0, "The rest of the bio is empty.", "Add one piece of proof or one specific offer in the remaining characters.");
  else if (/\n/.test(body) || /[.!?]/.test(body)) bodyScore = item("bio_body", 8, "The bio body reads as sentences with proof or an offer.", null);
  else bodyScore = item("bio_body", 5, "The bio body is a single line with no sentence structure.", "Add a concrete proof point or offer, written as a sentence.");

  return { first, bodyScore };
}

function scorePinned(p: ProfileInput) {
  const pinned = p.pinnedCount ?? 0;
  if (pinned >= 3) return item("pinned_three", 10, `${pinned} posts pinned.`, null);
  if (pinned > 0) return item("pinned_three", 5, `${pinned} post(s) pinned, not three.`, "Pin three posts doing three different jobs: best proof, clearest offer, best introduction.");
  return item("pinned_three", 0, "Nothing pinned, so the top of the grid is whatever was posted last.", "Pin your best proof, your clearest offer and your best introduction.");
}

function scoreLink(p: ProfileInput) {
  const url = (p.website ?? "").trim();
  if (!url) return item("link", 0, "No link in the bio.", "Add one destination that matches what the bio promises.");
  const aggregator = LINK_AGGREGATORS.some((a) => url.toLowerCase().includes(a));
  if (aggregator) return item("link", 3, "The link is a link aggregator, which is a menu rather than a door.", "Send the link to one destination that delivers the promise in the bio. Put the rest in highlights.");
  return item("link", 8, `Link set to ${url}.`, null);
}

function scoreHighlights(p: ProfileInput) {
  const highlights = (p.highlights ?? []).map((h) => h.trim().toLowerCase()).filter(Boolean);
  if (!highlights.length) return item("highlights", 0, "No highlights.", "Add four to six named for the questions a buyer asks: Pricing, Results, How it works, About.");
  const useful = highlights.filter((h) => !GENERIC_HIGHLIGHTS.has(h));
  if (useful.length >= 4 && useful.length <= 6) return item("highlights", 8, `${useful.length} useful highlights.`, null);
  if (useful.length >= 3) return item("highlights", 5, `${useful.length} useful highlight(s).`, "Aim for four to six named after buyer questions, in a consistent style.");
  return item("highlights", 2, `${highlights.length} highlight(s), mostly generic names.`, "Rename them for the questions a buyer asks: Pricing, Results, How it works, About.");
}

function scoreGrid(p: ProfileInput) {
  if (p.coversLegible === true) return item("grid_legibility", 8, "Covers are legible at thumbnail size.", null);
  if (p.coversLegible === false) return item("grid_legibility", 2, "Covers are not legible at thumbnail size.", "Choose reel covers deliberately: large text, one idea, readable at 40 pixels.");
  return item("grid_legibility", 4, "Not enough information to judge the grid covers.", "Check the first nine covers at thumbnail size; if you cannot read them, rewrite them.");
}

function scorePhoto(p: ProfileInput) {
  if (p.hasProfilePhoto === true) return item("photo", 6, "Profile photo present.", null);
  if (p.hasProfilePhoto === false) return item("photo", 0, "No profile photo.", "Use a face filling about 60% of the circle, shot in the last two years.");
  return item("photo", 3, "Could not read the profile photo.", "Use a face filling about 60% of the circle, shot in the last two years.");
}

function scoreHandle(p: ProfileInput) {
  const handle = (p.handle ?? "").replace(/^@/, "").trim();
  if (!handle) return item("handle", 0, "No handle.", "Choose something readable and sayable, matching your other platforms.");
  const stacked = handle.includes("__") || /\d{4,}/.test(handle);
  const long = handle.length > 20;
  if (stacked || long) return item("handle", 2, `@${handle} is hard to spell after hearing it once.`, "Drop the underscores and number runs so the handle survives being said out loud.");
  return item("handle", 6, `@${handle} is short and readable.`, null);
}

function scoreCategory(p: ProfileInput) {
  const hasCategory = Boolean((p.category ?? "").trim());
  const contact = p.contactEnabled === true;
  if (hasCategory && contact) return item("category_contact", 6, `Category "${p.category}" with contact buttons.`, null);
  if (hasCategory) return item("category_contact", 4, `Category "${p.category}" set; contact buttons not detected.`, "Turn on the contact button and use an email you actually check.");
  if (contact) return item("category_contact", 3, "Contact button on, no category.", "Set a category that matches the offer and switch to a professional account.");
  return item("category_contact", 0, "No category or contact button detected.", "Switch to a professional account, set the category that matches your offer, and enable contact.");
}

function scoreActivity(p: ProfileInput) {
  const days = daysSince(p.lastPostAt);
  if (days == null) return item("recent_activity", 3, "No post dates available.", "Post something this week so the profile does not read as closed.");
  if (days <= 7) return item("recent_activity", 10, `Posted ${Math.max(0, Math.round(days))} day(s) ago.`, null);
  if (days <= 30) return item("recent_activity", 5, `Last post ${Math.round(days)} days ago.`, "Post this week, and reply to the comments on the most recent post.");
  return item("recent_activity", 0, `Last post ${Math.round(days)} days ago; the account reads as closed.`, "Post this week, and clear the unanswered comments.");
}

function scoreStories(p: ProfileInput) {
  const days = daysSince(p.lastStoryAt);
  if (days == null) return item("story_presence", 3, "No story activity detected.", "Post a story most days. It is the difference between a profile and a person.");
  if (days <= 1) return item("story_presence", 6, "Story up in the last 24 hours.", null);
  if (days <= 7) return item("story_presence", 3, `Last story ${Math.round(days)} days ago.`, "Post a story most days, even a single frame.");
  return item("story_presence", 0, "No story ring this week.", "Post a story most days, even a single frame.");
}

export const RUBRIC_NOTE = rubric.note;
export const RUBRIC_TOTAL = rubric.total;

export function scoreProfile(input: ProfileInput): ProfileScore {
  const bio = scoreBio(input);
  const items: ProfileItemScore[] = [
    scoreNameField(input),
    bio.first,
    bio.bodyScore,
    scorePinned(input),
    scoreLink(input),
    scoreHighlights(input),
    scoreGrid(input),
    scorePhoto(input),
    scoreHandle(input),
    scoreCategory(input),
    scoreActivity(input),
    scoreStories(input),
  ];
  const score = Math.round(items.reduce((a, i) => a + i.earned, 0) * 10) / 10;
  const fixes = items
    .filter((i) => i.status !== "full")
    .sort((a, b) => b.points - b.earned - (a.points - a.earned));
  return { score, total: RUBRIC_TOTAL, items, fixes };
}
