import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { audit } from "@/server/audit";
import { db } from "@/server/db";
import { contentComments, contentItems, users, workspaces } from "@/server/db/schema";
import { conflict, notFound } from "@/server/errors";

export const commentInput = z.object({ body: z.string().trim().min(1).max(2000) });
export const reviewAction = z.object({ action: z.enum(["submit", "approve", "request_changes"]), note: z.string().trim().max(2000).optional() });

type Status = (typeof contentItems.$inferSelect)["status"];

/** Allowed review transitions (pure; unit-tested). Approving needs admin, the rest need editor. */
export const REVIEW_TRANSITIONS: Record<z.infer<typeof reviewAction>["action"], { from: Status[]; to: Status; adminOnly: boolean }> = {
  submit: { from: ["draft"], to: "needs_review", adminOnly: false },
  approve: { from: ["draft", "needs_review"], to: "approved", adminOnly: true },
  request_changes: { from: ["needs_review", "approved"], to: "draft", adminOnly: true },
};

export async function reviewContent(ctx: { workspaceId: string; userId: string; isAdmin: boolean }, id: string, input: z.infer<typeof reviewAction>) {
  const t = REVIEW_TRANSITIONS[input.action];
  if (t.adminOnly && !ctx.isAdmin) throw conflict("Only an admin or owner can do that.", { code: "admin_required" });
  const [item] = await db.select().from(contentItems).where(and(eq(contentItems.id, id), eq(contentItems.workspaceId, ctx.workspaceId)));
  if (!item) throw notFound("Post");
  if (!t.from.includes(item.status)) throw conflict(`A post that is "${item.status}" can't be ${input.action.replace("_", " ")}d.`);
  await db.update(contentItems).set({ status: t.to }).where(eq(contentItems.id, id));
  if (input.note) await db.insert(contentComments).values({ workspaceId: ctx.workspaceId, contentId: id, authorId: ctx.userId, body: input.note });
  await audit({ workspaceId: ctx.workspaceId, actorUserId: ctx.userId, action: `content.review.${input.action}`, targetType: "content", targetId: id });
  return { status: t.to };
}

export async function listComments(workspaceId: string, contentId: string) {
  return db
    .select({ id: contentComments.id, body: contentComments.body, createdAt: contentComments.createdAt, authorName: users.name })
    .from(contentComments)
    .leftJoin(users, eq(users.id, contentComments.authorId))
    .where(and(eq(contentComments.workspaceId, workspaceId), eq(contentComments.contentId, contentId)))
    .orderBy(asc(contentComments.createdAt));
}

export async function addComment(ctx: { workspaceId: string; userId: string }, contentId: string, input: z.infer<typeof commentInput>) {
  const [item] = await db.select({ id: contentItems.id }).from(contentItems).where(and(eq(contentItems.id, contentId), eq(contentItems.workspaceId, ctx.workspaceId)));
  if (!item) throw notFound("Post");
  const [row] = await db.insert(contentComments).values({ workspaceId: ctx.workspaceId, contentId, authorId: ctx.userId, body: input.body }).returning();
  return row!;
}

export async function setRequireApproval(ctx: { workspaceId: string; userId: string }, value: boolean) {
  await db.update(workspaces).set({ requireApproval: value }).where(eq(workspaces.id, ctx.workspaceId));
  await audit({ workspaceId: ctx.workspaceId, actorUserId: ctx.userId, action: "workspace.require_approval", metadata: { value } });
}
