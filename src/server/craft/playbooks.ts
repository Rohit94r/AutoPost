import { PLAYBOOK_TEXT, type PlaybookId } from "@/data/craft/playbooks";
import type { PlaybookMeta, PlaybookSection } from "@/lib/craft";

/**
 * The thirteen playbooks from the MIT-licensed instagram-agent-skill, registered as generation
 * modes. Markdown prompt bodies live in src/data/craft/playbooks and are compiled by
 * scripts/build-craft-playbooks.mjs.
 */

interface Entry extends PlaybookMeta {
  id: PlaybookId;
  /** Extra machine-readable rules appended to the prompt for a management tool. */
  guardrails: string;
}

const COMMON_GUARDRAILS = [
  "Never invent metrics, clients, outcomes, names or dates. If a number is needed and was not given, write {{your number}} and flag it.",
  "Return the deliverable only. No preamble about what you are about to do.",
  "The platform limits and the linter verdict in this request override anything in the playbook.",
].join(" ");

export const PLAYBOOKS: Entry[] = [
  {
    id: "ig-reel",
    section: "create",
    title: "Reel",
    command: "/ig-reel",
    description: "One idea into a Reel: three scored hooks from 26 formulas, the script, on-screen text and a timed beat sheet.",
    manual: false,
    guardrails: COMMON_GUARDRAILS,
  },
  {
    id: "ig-carousel",
    section: "create",
    title: "Carousel",
    command: "/ig-carousel",
    description: "Swipe posts: the cover that earns the swipe, slide copy and the 1080x1350 files.",
    manual: false,
    guardrails: COMMON_GUARDRAILS,
  },
  {
    id: "ig-story",
    section: "create",
    title: "Story",
    command: "/ig-story",
    description: "The daily story sequence, which sticker does which job, and the DM funnel that starts when they reply.",
    manual: false,
    guardrails: COMMON_GUARDRAILS,
  },
  {
    id: "ig-caption",
    section: "create",
    title: "Caption",
    command: "/ig-caption",
    description: "The caption, linted: the 125 characters the feed shows before the tap, then the checks.",
    manual: false,
    guardrails: COMMON_GUARDRAILS,
  },
  {
    id: "ig-human",
    section: "create",
    title: "Humanizer",
    command: "/ig-human",
    description: "Strips invisible characters, typography and stock vocabulary, then scores what is left.",
    manual: false,
    guardrails: COMMON_GUARDRAILS,
  },
  {
    id: "ig-plan",
    section: "plan",
    title: "Week plan",
    command: "/ig-plan",
    description: "The week: what to post, which format, when, and the accounts to engage with.",
    manual: false,
    guardrails: COMMON_GUARDRAILS,
  },
  {
    id: "ig-repurpose",
    section: "plan",
    title: "Repurpose",
    command: "/ig-repurpose",
    description: "One video, podcast or newsletter into a week of reels and carousels that each stand alone.",
    manual: false,
    guardrails: COMMON_GUARDRAILS,
  },
  {
    id: "ig-viral",
    section: "grow",
    title: "Viral research",
    command: "/ig-viral",
    description: "Find what is working in your niche and rank it by multiple over each account's own median.",
    manual: true,
    guardrails: `${COMMON_GUARDRAILS} You cannot read other accounts' view counts through the official API. Only rank data the user captured, and say which rows are hand-collected.`,
  },
  {
    id: "ig-profile",
    section: "grow",
    title: "Profile score",
    command: "/ig-profile",
    description: "Scores your profile against the 12-part rubric out of 100, then rewrites in fix-first order.",
    manual: false,
    guardrails: COMMON_GUARDRAILS,
  },
  {
    id: "ig-reply",
    section: "engage",
    title: "Replies",
    command: "/ig-reply",
    description: "The thread under your own post, sorted into keyword, lead, substance, question, support and noise.",
    manual: false,
    guardrails: COMMON_GUARDRAILS,
  },
  {
    id: "ig-comment",
    section: "engage",
    title: "Comment worksheet",
    command: "/ig-comment",
    description: "Nine comment types picked by what the post actually is. A worksheet, not automation: the API cannot comment on other accounts.",
    manual: true,
    guardrails: `${COMMON_GUARDRAILS} There is no official API for reading or commenting on other accounts' posts. Produce copy the user pastes themselves, and never suggest browser automation.`,
  },
  {
    id: "ig-dm",
    section: "engage",
    title: "DM flows",
    command: "/ig-dm",
    description: "Keyword delivery, the first message, the collab pitch and two follow-ups. Fires only after they message you.",
    manual: false,
    guardrails: `${COMMON_GUARDRAILS} Instagram only allows a reply inside 24 hours of the user's last message. Never write a message that pretends they spoke first.`,
  },
  {
    id: "ig-audit",
    section: "measure",
    title: "Post-mortem",
    command: "/ig-audit",
    description: "Ranks what you already posted by outlier multiple and sends per reach, not views.",
    manual: false,
    guardrails: COMMON_GUARDRAILS,
  },
];

export type PlaybookEntry = Entry;

export function getPlaybook(id: string): Entry | undefined {
  return PLAYBOOKS.find((p) => p.id === id);
}

export function playbookPrompt(id: PlaybookId | string): string | null {
  const entry = getPlaybook(id);
  if (!entry) return null;
  return `${PLAYBOOK_TEXT[entry.id].trim()}\n\n## Product guardrails\n${entry.guardrails}`;
}

export function playbooksBySection(section: PlaybookSection): Entry[] {
  return PLAYBOOKS.filter((p) => p.section === section);
}

export { PLAYBOOK_TEXT };
export type { PlaybookId };
