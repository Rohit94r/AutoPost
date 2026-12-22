import "server-only";
import { randomBytes } from "node:crypto";
import { and, count, eq, gt, isNull } from "drizzle-orm";
import { z } from "zod";
import { PLANS, type PlanId } from "@/lib/plans";
import { audit } from "@/server/audit";
import { sha256 } from "@/server/crypto";
import { db } from "@/server/db";
import { users, workspaceInvites, workspaceMembers, workspaces } from "@/server/db/schema";
import { env } from "@/server/env";
import { badRequest, conflict, forbidden, notFound, quotaExceeded } from "@/server/errors";
import { logger } from "@/server/logger";
import { actionEmail, emailConfigured, sendMail } from "@/server/mailer";

export const INVITE_TTL_MS = 7 * 86400_000;
export const inviteInput = z.object({ email: z.string().trim().toLowerCase().email().max(200), role: z.enum(["viewer", "editor", "admin"]).default("editor") });
export const roleInput = z.object({ role: z.enum(["viewer", "editor", "admin"]) });
export const acceptInput = z.object({ token: z.string().min(20).max(100) });

export async function listTeam(workspaceId: string) {
  const [members, invites] = await Promise.all([
    db.select({ id: workspaceMembers.id, userId: workspaceMembers.userId, role: workspaceMembers.role, name: users.name, email: users.email }).from(workspaceMembers).innerJoin(users, eq(users.id, workspaceMembers.userId)).where(eq(workspaceMembers.workspaceId, workspaceId)).orderBy(workspaceMembers.createdAt),
    db.select({ id: workspaceInvites.id, email: workspaceInvites.email, role: workspaceInvites.role, expiresAt: workspaceInvites.expiresAt }).from(workspaceInvites).where(and(eq(workspaceInvites.workspaceId, workspaceId), isNull(workspaceInvites.acceptedAt), gt(workspaceInvites.expiresAt, new Date()))),
  ]);
  return { members, invites };
}

/** Creates an invite and returns the one-time link. Email is sent when configured; the link is always returned so it can be shared by hand. */
export async function createInvite(ctx: { workspaceId: string; userId: string; inviterName: string }, input: z.infer<typeof inviteInput>) {
  const [ws] = await db.select({ name: workspaces.name, plan: workspaces.plan }).from(workspaces).where(eq(workspaces.id, ctx.workspaceId));
  if (!ws) throw notFound("Workspace");
  const [{ n: memberCount } = { n: 0 }] = await db.select({ n: count() }).from(workspaceMembers).where(eq(workspaceMembers.workspaceId, ctx.workspaceId));
  const [{ n: pending } = { n: 0 }] = await db.select({ n: count() }).from(workspaceInvites).where(and(eq(workspaceInvites.workspaceId, ctx.workspaceId), isNull(workspaceInvites.acceptedAt), gt(workspaceInvites.expiresAt, new Date())));
  const limit = (PLANS[ws.plan as PlanId] ?? PLANS.free).limits.members;
  if (memberCount + pending >= limit) throw quotaExceeded(`Your ${ws.plan} plan includes ${limit} workspace member${limit === 1 ? "" : "s"}.`, { kind: "members", used: memberCount + pending, limit });
  const [existing] = await db.select({ id: workspaceMembers.id }).from(workspaceMembers).innerJoin(users, eq(users.id, workspaceMembers.userId)).where(and(eq(workspaceMembers.workspaceId, ctx.workspaceId), eq(users.email, input.email)));
  if (existing) throw conflict("That person is already a member.");
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + INVITE_TTL_MS);
  await db.insert(workspaceInvites).values({ workspaceId: ctx.workspaceId, email: input.email, role: input.role, tokenHash: sha256(token), invitedBy: ctx.userId, expiresAt }).onConflictDoUpdate({ target: [workspaceInvites.workspaceId, workspaceInvites.email], set: { role: input.role, tokenHash: sha256(token), invitedBy: ctx.userId, expiresAt, acceptedAt: null } });
  const link = `${env().APP_BASE_URL}/invite/${token}`;
  if (emailConfigured()) {
    const m = actionEmail(`Join ${ws.name} on FLOWT`, `${ctx.inviterName} invited you to the “${ws.name}” workspace as ${input.role}.`, link, "Accept invitation");
    await sendMail({ to: input.email, subject: `You're invited to ${ws.name} on FLOWT`, ...m }).catch((err) => logger.warn({ err }, "invite email failed"));
  }
  await audit({ workspaceId: ctx.workspaceId, actorUserId: ctx.userId, action: "team.invited", metadata: { role: input.role } });
  return { link, emailed: emailConfigured(), expiresAt };
}

export async function revokeInvite(ctx: { workspaceId: string; userId: string }, id: string) {
  const res = await db.delete(workspaceInvites).where(and(eq(workspaceInvites.id, id), eq(workspaceInvites.workspaceId, ctx.workspaceId))).returning({ id: workspaceInvites.id });
  if (!res.length) throw notFound("Invite");
  await audit({ workspaceId: ctx.workspaceId, actorUserId: ctx.userId, action: "team.invite_revoked", targetId: id });
}

/** Accepts an invite for the signed-in user. The token is single-use and the account email must match the invited address. */
export async function acceptInvite(user: { id: string; email: string }, token: string) {
  const [inv] = await db.select().from(workspaceInvites).where(eq(workspaceInvites.tokenHash, sha256(token)));
  if (!inv || inv.acceptedAt || inv.expiresAt < new Date()) throw badRequest("This invitation is invalid or has expired.");
  if (inv.email.toLowerCase() !== user.email.toLowerCase()) throw forbidden(`This invitation was sent to ${inv.email}. Sign in with that address.`);
  const claimed = await db.update(workspaceInvites).set({ acceptedAt: new Date() }).where(and(eq(workspaceInvites.id, inv.id), isNull(workspaceInvites.acceptedAt))).returning({ id: workspaceInvites.id });
  if (!claimed.length) throw badRequest("This invitation was already used.");
  await db.insert(workspaceMembers).values({ workspaceId: inv.workspaceId, userId: user.id, role: inv.role }).onConflictDoNothing();
  await audit({ workspaceId: inv.workspaceId, actorUserId: user.id, action: "team.joined", metadata: { role: inv.role } });
  return { workspaceId: inv.workspaceId };
}

async function loadMember(workspaceId: string, memberId: string) {
  const [m] = await db.select().from(workspaceMembers).where(and(eq(workspaceMembers.id, memberId), eq(workspaceMembers.workspaceId, workspaceId)));
  if (!m) throw notFound("Member");
  return m;
}

export async function changeRole(ctx: { workspaceId: string; userId: string }, memberId: string, role: "viewer" | "editor" | "admin") {
  const m = await loadMember(ctx.workspaceId, memberId);
  if (m.role === "owner") throw forbidden("The owner's role can't be changed.");
  if (m.userId === ctx.userId) throw forbidden("You can't change your own role.");
  await db.update(workspaceMembers).set({ role }).where(eq(workspaceMembers.id, memberId));
  await audit({ workspaceId: ctx.workspaceId, actorUserId: ctx.userId, action: "team.role_changed", targetId: memberId, metadata: { role } });
}

export async function removeMember(ctx: { workspaceId: string; userId: string }, memberId: string) {
  const m = await loadMember(ctx.workspaceId, memberId);
  if (m.role === "owner") throw forbidden("The owner can't be removed.");
  await db.delete(workspaceMembers).where(eq(workspaceMembers.id, memberId));
  await audit({ workspaceId: ctx.workspaceId, actorUserId: ctx.userId, action: "team.removed", targetId: memberId });
}
