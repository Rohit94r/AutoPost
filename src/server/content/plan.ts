import "server-only";
import { and, eq, gte, inArray, isNotNull, lt } from "drizzle-orm";
import { z } from "zod";
import { CONTENT_FORMATS } from "@/lib/craft";
import { PLATFORMS, type Platform } from "@/lib/platforms";
import { createContent } from "@/server/content/service";
import { db } from "@/server/db";
import { contentItems } from "@/server/db/schema";
import { badRequest, conflict } from "@/server/errors";
import { buildCraftSnapshot } from "@/server/ai/craft-generator";

/**
 * Plan the week (/ig-plan). Creates one draft per slot with the format, the job that slot does,
 * and the playbook that should write it. Bodies start as a brief rather than finished copy: the
 * plan decides what the week is for, the writer decides the words.
 */

export const planInput = z.object({
  weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use yyyy-mm-dd"),
  platforms: z.array(z.enum(PLATFORMS)).min(1).max(4).default(["instagram"]),
  postsPerWeek: z.number().int().min(1).max(14).default(5),
  theme: z.string().trim().max(300).nullish(),
  replace: z.boolean().default(false),
});

export type PlanInput = z.infer<typeof planInput>;

interface Slot {
  day: number; // 0 = Monday
  time: string;
  format: (typeof CONTENT_FORMATS)[number];
  playbookId: string;
  job: string;
  prompt: string;
}

const SLOTS: Slot[] = [
  { day: 0, time: "08:30", format: "carousel", playbookId: "ig-carousel", job: "Proof", prompt: "One result you can show with a number, the before state, and the three steps that connect them." },
  { day: 1, time: "12:15", format: "post", playbookId: "ig-caption", job: "Point of view", prompt: "The thing you believe about this work that most people in it would argue with. Take a side." },
  { day: 2, time: "17:45", format: "reel", playbookId: "ig-reel", job: "Reach", prompt: "The question you get asked most, answered in under 30 seconds with one concrete example." },
  { day: 3, time: "09:00", format: "story", playbookId: "ig-story", job: "Relationship", prompt: "A behind-the-scenes frame that ends in a question sticker people will actually answer." },
  { day: 4, time: "11:30", format: "carousel", playbookId: "ig-carousel", job: "Offer", prompt: "What you sell, who it is for, what happens in the first week, and one reason to say no." },
  { day: 5, time: "10:00", format: "post", playbookId: "ig-caption", job: "Trust", prompt: "A mistake you made, what it cost, and the rule you use now because of it." },
  { day: 6, time: "18:00", format: "story", playbookId: "ig-story", job: "Recap", prompt: "The best question from the week and the answer, plus one thing coming next week." },
];

const addDays = (iso: string, days: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
};

const atTime = (iso: string, day: number, time: string) => {
  const d = addDays(iso, day);
  const [h = "0", m = "0"] = time.split(":");
  d.setUTCHours(Number(h), Number(m), 0, 0);
  return d;
};

export async function planWeek(ctx: { workspaceId: string; userId: string }, input: PlanInput) {  const start = new Date(`${input.weekStart}T00:00:00Z`);
  if (Number.isNaN(start.getTime())) throw badRequest("Invalid week start date.");
  const end = addDays(input.weekStart, 7);
  const platform = input.platforms[0] as Platform;

  const existing = await db
    .select({ id: contentItems.id })
    .from(contentItems)
    .where(
      and(
        eq(contentItems.workspaceId, ctx.workspaceId),
        gte(contentItems.scheduledAt, start),
        lt(contentItems.scheduledAt, end),
        inArray(contentItems.format, ["carousel", "reel", "story", "post"]),
      ),
    );
  if (existing.length && !input.replace) {
    throw conflict(`${existing.length} post(s) already scheduled that week. Tick "replace" to replan it.`);
  }
  if (existing.length && input.replace) {
    await db.delete(contentItems).where(inArray(contentItems.id, existing.map((e) => e.id)));
  }

  // Spread the requested number of posts evenly across the seven days rather than taking the top N,
  // so a 3-post week still lands on proof / reach / offer instead of three proof posts in a row.
  const picks: Slot[] = [];
  for (let i = 0; i < input.postsPerWeek; i++) {
    const idx = Math.round((i * (SLOTS.length - 1)) / Math.max(1, input.postsPerWeek - 1));
    picks.push(SLOTS[idx]!);
  }

  const theme = input.theme?.trim() || "your work this week";
  const created = [];
  for (const slot of picks) {
    const scheduledAt = atTime(input.weekStart, slot.day, slot.time);
    const body = [
      `[Week plan · ${slot.job}]`,
      "",
      `Goal: ${slot.prompt}`,
      `Theme: ${theme}`,
      `Playbook: /${slot.playbookId} · ${slot.format} · ${platform}`,
      "",
      "Fill in before drafting:",
      "- The one specific thing this post is about:",
      "- The proof or number:",
      "- What the reader should do next:",
    ].join("\n");

    const craft = buildCraftSnapshot({ text: body, platform, playbookId: slot.playbookId, format: slot.format, notes: [`Planned for ${slot.job}`] });
    const row = await createContent(
      { workspaceId: ctx.workspaceId, userId: ctx.userId },
      {
        title: `${slot.job} · ${theme}`.slice(0, 120),
        body,
        hashtags: [],
        format: slot.format,
        aiGenerated: false,
        isTemplate: false,
        mediaIds: [],
        variants: [],
        tags: ["week-plan", slot.job.toLowerCase()],
        linkUrl: null,
        callToAction: null,
        brandProfileId: null,
        sourceDocumentId: null,
        campaign: theme.slice(0, 100),
      },
    );
    const [full] = await db.update(contentItems).set({ scheduledAt, craft }).where(eq(contentItems.id, row.id)).returning();
    created.push({ ...(full ?? row), playbookId: slot.playbookId, job: slot.job });
  }

  return { weekStart: input.weekStart, created, playbooks: [...new Set(picks.map((p) => p.playbookId))] };
}

/** Planned drafts for a window — the plan board, separate from scheduled publishing jobs. */
export async function listPlanned(workspaceId: string, from?: string | null, to?: string | null) {
  const conditions = [eq(contentItems.workspaceId, workspaceId), isNotNull(contentItems.scheduledAt)];
  const start = from ? new Date(`${from}T00:00:00Z`) : null;
  const end = to ? new Date(`${to}T00:00:00Z`) : null;
  if (start) conditions.push(gte(contentItems.scheduledAt, start));
  if (end) conditions.push(lt(contentItems.scheduledAt, end));
  return db
    .select({
      id: contentItems.id,
      title: contentItems.title,
      body: contentItems.body,
      format: contentItems.format,
      status: contentItems.status,
      scheduledAt: contentItems.scheduledAt,
      campaign: contentItems.campaign,
      tags: contentItems.tags,
      craft: contentItems.craft,
    })
    .from(contentItems)
    .where(and(...conditions))
    .orderBy(contentItems.scheduledAt)
    .limit(200);
}
