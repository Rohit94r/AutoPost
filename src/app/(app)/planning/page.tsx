import { and, eq } from "drizzle-orm";
import { Planning } from "@/components/planning/planning";
import { PageHeader } from "@/components/ui/misc";
import { requirePageContext } from "@/server/auth/session";
import { db } from "@/server/db";
import { socialAccounts } from "@/server/db/schema";
import { bestTimes } from "@/server/planning/insights";
import { listFeeds } from "@/server/planning/feeds";
import { listRules } from "@/server/planning/recycle";
import { listSlots } from "@/server/planning/slots";
import { roleAtLeast } from "@/server/workspaces/service";

export const metadata = { title: "Planning" };
export const dynamic = "force-dynamic";

export default async function PlanningPage() {
  const ctx = await requirePageContext();
  const [accounts, slots, feeds, rules, best] = await Promise.all([
    db.select().from(socialAccounts).where(and(eq(socialAccounts.workspaceId, ctx.workspace.id), eq(socialAccounts.status, "connected"))),
    listSlots(ctx.workspace.id),
    listFeeds(ctx.workspace.id),
    listRules(ctx.workspace.id),
    bestTimes(ctx.workspace.id, ctx.workspace.timezone),
  ]);
  return (
    <>
      <PageHeader eyebrow="Automate" title="Planning & automation" description="Weekly posting slots, feed-to-draft imports and opt-in evergreen recycling. Everything here is review-first and audited." />
      <Planning
        accounts={accounts.map((a) => ({ id: a.id, platform: a.platform, label: `${a.displayName ?? a.username ?? a.platform} (${a.platform})` }))}
        slots={JSON.parse(JSON.stringify(slots))}
        feeds={JSON.parse(JSON.stringify(feeds))}
        rules={JSON.parse(JSON.stringify(rules))}
        best={best}
        timezone={ctx.workspace.timezone}
        canEdit={roleAtLeast(ctx.role, "editor")}
        canAdmin={roleAtLeast(ctx.role, "admin")}
      />
    </>
  );
}
