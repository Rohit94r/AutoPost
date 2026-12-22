import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { PLATFORMS, type Platform } from "@/lib/platforms";
import { audit } from "@/server/audit";
import { db } from "@/server/db";
import { contactNotes, engagementItems, savedReplies, users, workspaceMembers } from "@/server/db/schema";
import { badRequest, notFound } from "@/server/errors";

export const savedReplyInput = z.object({ title: z.string().trim().min(1).max(80), body: z.string().trim().min(1).max(2000) });
export const assignInput = z.object({ userId: z.string().max(64).nullable() });
export const noteInput = z.object({ platform: z.enum(PLATFORMS), handle: z.string().trim().min(1).max(200), note: z.string().max(4000) });

export const contactKey = (handle: string) => handle.trim().replace(/^@/, "").toLowerCase();

export const listSavedReplies = (workspaceId: string) => db.select().from(savedReplies).where(eq(savedReplies.workspaceId, workspaceId)).orderBy(desc(savedReplies.createdAt));

export async function createSavedReply(ctx: { workspaceId: string; userId: string }, input: z.infer<typeof savedReplyInput>) {
  const [row] = await db.insert(savedReplies).values({ workspaceId: ctx.workspaceId, createdBy: ctx.userId, ...input }).returning();
  return row!;
}

export async function deleteSavedReply(workspaceId: string, id: string) {
  const res = await db.delete(savedReplies).where(and(eq(savedReplies.id, id), eq(savedReplies.workspaceId, workspaceId))).returning({ id: savedReplies.id });
  if (!res.length) throw notFound("Saved reply");
}

export async function listMembers(workspaceId: string) {
  return db.select({ id: users.id, name: users.name }).from(workspaceMembers).innerJoin(users, eq(users.id, workspaceMembers.userId)).where(eq(workspaceMembers.workspaceId, workspaceId));
}

/** Assign (or unassign) an inbox item. The assignee must be a member of the same workspace. */
export async function assignItem(ctx: { workspaceId: string; userId: string }, itemId: string, assignee: string | null) {
  const [item] = await db.select({ id: engagementItems.id }).from(engagementItems).where(and(eq(engagementItems.id, itemId), eq(engagementItems.workspaceId, ctx.workspaceId)));
  if (!item) throw notFound("Item");
  if (assignee) {
    const [m] = await db.select({ id: workspaceMembers.id }).from(workspaceMembers).where(and(eq(workspaceMembers.workspaceId, ctx.workspaceId), eq(workspaceMembers.userId, assignee)));
    if (!m) throw badRequest("That person isn't a member of this workspace.");
  }
  await db.update(engagementItems).set({ assignedTo: assignee }).where(eq(engagementItems.id, itemId));
  await audit({ workspaceId: ctx.workspaceId, actorUserId: ctx.userId, action: "engagement.assigned", targetType: "engagement_item", targetId: itemId, metadata: { assignee } });
}

export async function getNote(workspaceId: string, platform: Platform, handle: string) {
  const [row] = await db.select().from(contactNotes).where(and(eq(contactNotes.workspaceId, workspaceId), eq(contactNotes.platform, platform), eq(contactNotes.contactKey, contactKey(handle))));
  return { note: row?.note ?? "", updatedAt: row?.updatedAt ?? null };
}

export async function saveNote(ctx: { workspaceId: string; userId: string }, input: z.infer<typeof noteInput>) {
  const key = contactKey(input.handle);
  await db
    .insert(contactNotes)
    .values({ workspaceId: ctx.workspaceId, platform: input.platform, contactKey: key, note: input.note, updatedBy: ctx.userId })
    .onConflictDoUpdate({ target: [contactNotes.workspaceId, contactNotes.platform, contactNotes.contactKey], set: { note: input.note, updatedBy: ctx.userId, updatedAt: new Date() } });
}
