import { Team } from "@/components/settings/team";
import { SettingsNav } from "@/components/settings/settings-nav";
import { PageHeader } from "@/components/ui/misc";
import { PLANS, type PlanId } from "@/lib/plans";
import { requirePageContext } from "@/server/auth/session";
import { listTeam } from "@/server/workspaces/team";
import { roleAtLeast } from "@/server/workspaces/service";

export const metadata = { title: "Team" };
export const dynamic = "force-dynamic";

export default async function TeamPage() {
  const ctx = await requirePageContext();
  const team = await listTeam(ctx.workspace.id);
  return (
    <>
      <PageHeader eyebrow="Settings" title="Team & roles" description="Invite people and control what they can do." />
      <SettingsNav />
      <Team members={team.members} invites={JSON.parse(JSON.stringify(team.invites))} canAdmin={roleAtLeast(ctx.role, "admin")} selfId={ctx.user.id} limit={(PLANS[ctx.workspace.plan as PlanId] ?? PLANS.free).limits.members} />
    </>
  );
}
