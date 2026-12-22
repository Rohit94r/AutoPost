import "server-only";
import { and, eq, gte, inArray } from "drizzle-orm";
import { formatInTimeZone } from "date-fns-tz";
import { z } from "zod";
import { isValidTimeZone, zonedLocalToUtc } from "@/lib/time";
import { audit } from "@/server/audit";
import { db } from "@/server/db";
import { postingSlots, publishingJobs, socialAccounts } from "@/server/db/schema";
import { badRequest, notFound } from "@/server/errors";

export const slotInput = z.object({
  socialAccountId: z.string().uuid(),
  /** ISO weekdays, 1 = Monday … 7 = Sunday. One slot row is created per day. */
  days: z.array(z.number().int().min(1).max(7)).min(1).max(7),
  times: z.array(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:mm")).min(1).max(8),
  timezone: z.string().max(64).refine(isValidTimeZone, "Unknown time zone"),
});

export interface SlotLike {
  dayOfWeek: number;
  timeLocal: string;
  timezone: string;
}

const MIN_LEAD_MS = 2 * 60_000;

/**
 * Upcoming instants that match a weekly slot template, in chronological order.
 * `taken` holds epoch-minutes already used by other jobs, so a slot is never double-booked.
 * Pure and deterministic; tested with fixed dates across DST changes.
 */
export function upcomingSlotTimes(slots: SlotLike[], after: Date, count: number, taken: Set<number> = new Set(), horizonDays = 120): Date[] {
  const out: Date[] = [];
  const seen = new Set<number>();
  const earliest = after.getTime() + MIN_LEAD_MS;
  const zones = [...new Set(slots.map((s) => s.timezone))];
  for (const tz of zones) {
    const [y, m, d] = formatInTimeZone(after, tz, "yyyy-MM-dd").split("-").map(Number) as [number, number, number];
    for (let i = 0; i <= horizonDays; i++) {
      const day = new Date(Date.UTC(y, m - 1, d + i));
      const iso = day.getUTCDay() === 0 ? 7 : day.getUTCDay();
      const ymd = day.toISOString().slice(0, 10);
      for (const s of slots) {
        if (s.timezone !== tz || s.dayOfWeek !== iso) continue;
        const at = zonedLocalToUtc(`${ymd}T${s.timeLocal}`, tz);
        const minute = Math.floor(at.getTime() / 60_000);
        if (at.getTime() < earliest || taken.has(minute) || seen.has(minute)) continue;
        seen.add(minute);
        out.push(at);
      }
    }
  }
  return out.sort((a, b) => a.getTime() - b.getTime()).slice(0, count);
}

async function assertAccount(workspaceId: string, accountId: string) {
  const [a] = await db.select({ id: socialAccounts.id }).from(socialAccounts).where(and(eq(socialAccounts.id, accountId), eq(socialAccounts.workspaceId, workspaceId)));
  if (!a) throw notFound("Account");
}

export async function listSlots(workspaceId: string) {
  return db.select().from(postingSlots).where(eq(postingSlots.workspaceId, workspaceId)).orderBy(postingSlots.dayOfWeek, postingSlots.timeLocal);
}

export async function addSlots(ctx: { workspaceId: string; userId: string }, input: z.infer<typeof slotInput>) {
  await assertAccount(ctx.workspaceId, input.socialAccountId);
  const rows = input.days.flatMap((dayOfWeek) =>
    input.times.map((timeLocal) => ({ workspaceId: ctx.workspaceId, socialAccountId: input.socialAccountId, dayOfWeek, timeLocal, timezone: input.timezone })),
  );
  const created = await db.insert(postingSlots).values(rows).onConflictDoUpdate({ target: [postingSlots.socialAccountId, postingSlots.dayOfWeek, postingSlots.timeLocal], set: { timezone: input.timezone, active: true } }).returning();
  await audit({ workspaceId: ctx.workspaceId, actorUserId: ctx.userId, action: "slots.saved", targetType: "social_account", targetId: input.socialAccountId, metadata: { count: created.length } });
  return created;
}

export async function removeSlot(ctx: { workspaceId: string; userId: string }, id: string) {
  const res = await db.delete(postingSlots).where(and(eq(postingSlots.id, id), eq(postingSlots.workspaceId, ctx.workspaceId))).returning({ id: postingSlots.id });
  if (!res.length) throw notFound("Slot");
  await audit({ workspaceId: ctx.workspaceId, actorUserId: ctx.userId, action: "slots.removed", targetType: "posting_slot", targetId: id });
}

/** Epoch-minutes of future jobs already holding a time on these accounts. */
async function takenMinutes(workspaceId: string, accountIds: string[], from: Date) {
  const rows = await db
    .select({ at: publishingJobs.scheduledAt })
    .from(publishingJobs)
    .where(and(eq(publishingJobs.workspaceId, workspaceId), inArray(publishingJobs.socialAccountId, accountIds), gte(publishingJobs.scheduledAt, from), inArray(publishingJobs.status, ["queued", "scheduled"])));
  return new Set(rows.map((r) => Math.floor(r.at.getTime() / 60_000)));
}

/**
 * The next free slot that is valid for ALL given accounts' templates combined (union). With several
 * destinations the post goes out together at the earliest time any selected account has free.
 */
export async function nextFreeSlots(workspaceId: string, accountIds: string[], count = 1, now = new Date()) {
  if (!accountIds.length) throw badRequest("Pick at least one account.");
  const slots = await db
    .select()
    .from(postingSlots)
    .where(and(eq(postingSlots.workspaceId, workspaceId), inArray(postingSlots.socialAccountId, accountIds), eq(postingSlots.active, true)));
  if (!slots.length) throw badRequest("No posting slots are set for the selected accounts. Add a weekly schedule first.", { code: "no_slots" });
  const taken = await takenMinutes(workspaceId, accountIds, now);
  return upcomingSlotTimes(slots, now, count, taken);
}
