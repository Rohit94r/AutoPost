import { desc, eq } from "drizzle-orm";
import { ShieldCheck } from "lucide-react";
import { Suspense } from "react";
import { Accounts, type AccountView, type PlatformView } from "@/components/accounts/accounts";
import { PageHeader } from "@/components/ui/misc";
import { PLATFORMS } from "@/lib/platforms";
import { daysUntil } from "@/lib/time";
import { requirePageContext } from "@/server/auth/session";
import { db } from "@/server/db";
import { socialAccounts } from "@/server/db/schema";
import { env } from "@/server/env";
import { getAdapter } from "@/server/platforms/registry";
import { isAdmin } from "@/server/admin/service";
import { roleAtLeast } from "@/server/workspaces/service";
import { feedUrls } from "@/server/platforms/webhook";
import { ensureFeedKey } from "@/server/website/feed";

export const metadata = { title: "Connected accounts" };

export default async function AccountsPage() {
  const ctx = await requirePageContext();
  const rows = await db.select().from(socialAccounts).where(eq(socialAccounts.workspaceId, ctx.workspace.id)).orderBy(desc(socialAccounts.createdAt));
  // Only safe fields go to the browser: tokens live in a separate encrypted table and are never selected here.
  // Website connections: their public feed (older ones get a feed key on first view).
  const feedKeys = new Map<string, string>();
  for (const r of rows) {
    if (r.platform !== "webhook" || r.status === "disconnected") continue;
    const key = await ensureFeedKey(r.id);
    if (key) feedKeys.set(r.id, key);
  }
  const accounts: AccountView[] = rows.map((r) => {
    const m = r.metadata as { settings?: Record<string, string>; boards?: { id: string; name: string }[]; url?: string; siteUrl?: string; realtime?: boolean };
    const fk = feedKeys.get(r.id);
    return {
      id: r.id,
      platform: r.platform,
      displayName: r.displayName,
      username: r.username,
      avatarUrl: r.avatarUrl,
      accountType: r.accountType,
      status: r.status,
      grantedScopes: r.grantedScopes,
      tokenExpiresAt: r.tokenExpiresAt?.toISOString() ?? null,
      daysLeft: daysUntil(r.tokenExpiresAt),
      lastError: r.lastError,
      createdAt: r.createdAt.toISOString(),
      settings: m.settings ?? {},
      boards: (m.boards ?? []).map((b) => ({ id: b.id, name: b.name })),
      website: fk ? { json: feedUrls(fk).json, rss: feedUrls(fk).rss, pushes: Boolean(m.url), siteUrl: m.siteUrl ?? null } : null,
      realtime: r.platform === "instagram" ? (m.realtime ?? null) : null,
    };
  });
  const platforms: PlatformView[] = PLATFORMS.map((p) => {
    const a = getAdapter(p);
    return { platform: p, configured: a.isConfigured(), credentialFields: a.credentialFields?.() ?? null };
  });
  return (
    <>
      <PageHeader
        eyebrow="Connections"
        title="Connected accounts"
        description={
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="size-4 text-moss" /> Official APIs only. Tokens are encrypted on the server and never sent to your browser.
          </span>
        }
      />
      <Suspense>
        <Accounts accounts={accounts} platforms={platforms} canManage={roleAtLeast(ctx.role, "admin")} baseUrl={env().APP_BASE_URL} isAdmin={isAdmin(ctx.user.email)} />
      </Suspense>
    </>
  );
}
