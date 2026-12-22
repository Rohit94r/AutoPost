import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/server/db";
import { users, workspaceMembers, workspaces } from "@/server/db/schema";
import { acceptInvite, changeRole, createInvite, listTeam, removeMember } from "@/server/workspaces/team";
import { createTestDb, seedUserWorkspace } from "../helpers/db";

let t: Awaited<ReturnType<typeof createTestDb>>;
let db: Database;
beforeAll(async () => {
  t = await createTestDb();
  db = t.db;
});
afterAll(async () => t.close());

const token = (link: string) => link.split("/invite/")[1]!;

describe("team invites", () => {
  it("invites by email, binds the token to that address, single use", async () => {
    const owner = await seedUserWorkspace(db, { plan: "team" });
    const guest = await seedUserWorkspace(db);
    const other = await seedUserWorkspace(db);
    const [g] = await db.select().from(users).where(eq(users.id, guest.userId));
    const ctx = { workspaceId: owner.workspaceId, userId: owner.userId, inviterName: "Owner" };
    const { link } = await createInvite(ctx, { email: g!.email, role: "editor" });
    const [o] = await db.select().from(users).where(eq(users.id, other.userId));
    await expect(acceptInvite({ id: other.userId, email: o!.email }, token(link))).rejects.toThrow(/sent to/);
    await expect(acceptInvite({ id: guest.userId, email: g!.email }, "x".repeat(43))).rejects.toThrow(/invalid/);
    await acceptInvite({ id: guest.userId, email: g!.email }, token(link));
    await expect(acceptInvite({ id: guest.userId, email: g!.email }, token(link))).rejects.toThrow(/invalid|used/);
    const team = await listTeam(owner.workspaceId);
    expect(team.members.map((m) => m.userId)).toContain(guest.userId);
    expect(team.invites).toHaveLength(0);
  });
  it("enforces the plan's seat limit, expiry and role rules", async () => {
    const owner = await seedUserWorkspace(db, { plan: "free" }); // 1 seat
    const ctx = { workspaceId: owner.workspaceId, userId: owner.userId, inviterName: "O" };
    await expect(createInvite(ctx, { email: "a@example.test", role: "editor" })).rejects.toMatchObject({ code: "quota_exceeded" });
    const team = await seedUserWorkspace(db, { plan: "team" });
    const tctx = { workspaceId: team.workspaceId, userId: team.userId, inviterName: "O" };
    const { link } = await createInvite(tctx, { email: "late@example.test", role: "viewer" });
    await db.update((await import("@/server/db/schema")).workspaceInvites).set({ expiresAt: new Date(Date.now() - 1000) });
    await expect(acceptInvite({ id: team.userId, email: "late@example.test" }, token(link))).rejects.toThrow(/expired|invalid/);
    const ownerRow = (await listTeam(team.workspaceId)).members[0]!;
    await expect(changeRole({ workspaceId: team.workspaceId, userId: "someone" }, ownerRow.id, "viewer")).rejects.toThrow(/owner/);
    await expect(removeMember({ workspaceId: team.workspaceId, userId: "someone" }, ownerRow.id)).rejects.toThrow(/owner/);
    // cross-workspace member ids are not reachable
    await expect(removeMember({ workspaceId: owner.workspaceId, userId: owner.userId }, ownerRow.id)).rejects.toThrow(/not found/i);
    void workspaces; void workspaceMembers;
  });
});
