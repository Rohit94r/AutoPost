import { eq } from "drizzle-orm";
import { Grow } from "@/components/grow/grow";
import { PageHeader } from "@/components/ui/misc";
import type { Platform } from "@/lib/platforms";
import { requirePageContext } from "@/server/auth/session";
import { db } from "@/server/db";
import { socialAccounts } from "@/server/db/schema";

export const metadata = { title: "Grow" };
export const dynamic = "force-dynamic";

export default async function GrowPage() {
  const ctx = await requirePageContext();
  const rows = await db
    .select({
      id: socialAccounts.id,
      platform: socialAccounts.platform,
      username: socialAccounts.username,
      displayName: socialAccounts.displayName,
    })
    .from(socialAccounts)
    .where(eq(socialAccounts.workspaceId, ctx.workspace.id));

  return (
    <div>
      <PageHeader
        eyebrow="Grow"
        title="Grow"
        description="Study what already works and fix the profile it points at. The swipe file ranks by each account's own median; the audit scores twelve things you can change today."
      />
      <Grow
        accounts={rows.map((r) => ({
          id: r.id,
          platform: r.platform as Platform,
          username: r.username,
          displayName: r.displayName,
        }))}
      />
    </div>
  );
}
