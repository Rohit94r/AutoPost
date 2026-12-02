import { AlertTriangle, CalendarClock, CheckCircle2, FileScan, Link2, PenSquare, Rocket, XCircle } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { CardTitle, EmptyState, GlassCard, PageHeader, Stat } from "@/components/ui/misc";
import { PlatformBadge, PlatformIcon, StatusBadge } from "@/components/ui/platform";
import { COMING_SOON_PLATFORMS, FOCUS_PLATFORMS, PLATFORM_META } from "@/lib/platforms";
import { formatInZone } from "@/lib/time";
import { timeAgo } from "@/lib/utils";
import { isAdmin } from "@/server/admin/service";
import { requirePageContext } from "@/server/auth/session";
import { channelSummaries, dashboardData } from "@/server/dashboard/service";
import { integrationStatus } from "@/server/env";
import { setupProgress } from "@/server/setup/service";

export const metadata = { title: "Dashboard" };

const ACTION_LABEL: Record<string, string> = {
  "content.created": "created a post",
  "content.deleted": "deleted a draft",
  "content.archived": "archived a post",
  "publishing.requested": "published a post",
  "publishing.scheduled": "scheduled a post",
  "publishing.cancelled": "cancelled a destination",
  "publishing.rescheduled": "rescheduled a destination",
  "publishing.retried": "retried a destination",
  "social_account.connected": "connected an account",
  "social_account.disconnected": "disconnected an account",
  "media.uploaded": "uploaded media",
  "document.uploaded": "uploaded a document",
  "workspace.updated": "updated workspace settings",
};

const NEXT_STEP: Record<string, string> = {
  brand: "tell FLOWT how you write",
  apps: "connect your apps",
  post: "create your first post",
  publish: "publish or schedule it",
  autopilot: "let autopilot answer comments",
  inbox: "reply to a comment",
};

export default async function DashboardPage() {
  const ctx = await requirePageContext();
  const [d, channels, setup] = await Promise.all([
    dashboardData(ctx.workspace.id),
    channelSummaries(ctx.workspace.id),
    setupProgress(ctx.user.id, ctx.workspace.id),
  ]);
  const nextStep = setup.steps.find((s) => !s.done && !s.skipped);
  const ai = d.usage.items.find((i) => i.key === "ai")!;
  const integrations = integrationStatus();
  const hour = Number(formatInZone(new Date(), ctx.workspace.timezone, "H"));
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return (
    <>
      <PageHeader
        eyebrow={ctx.workspace.name}
        title={`${greeting}, ${ctx.user.name.split(" ")[0]}`}
        description="Your daily publishing overview across LinkedIn, X, Instagram, and your website."
        actions={
          <>
            <Button asChild variant="glass">
              <Link href="/compose?start=document">
                <FileScan /> From a document
              </Link>
            </Button>
            <Button asChild>
              <Link href="/compose">
                <PenSquare /> Create post
              </Link>
            </Button>
          </>
        }
      />

      {!setup.hidden && nextStep && (
        <GlassCard className="mb-4 flex flex-wrap items-center gap-4">
          <span className="grid size-10 place-items-center rounded-xl bg-sun/15 text-sun">
            <Rocket className="size-5" />
          </span>
          <div className="min-w-48 flex-1">
            <p className="font-semibold text-white">Finish setting up</p>
            <p className="text-sm text-fog">
              {setup.steps.length - setup.remaining} of {setup.steps.length} steps done. Next: {NEXT_STEP[nextStep.id]}.
            </p>
          </div>
          <Button asChild>
            <Link href="/setup">Continue setup</Link>
          </Button>
        </GlassCard>
      )}

      {isAdmin(ctx.user.email) && !integrations.groq && !integrations.gemini && (
        <div className="mb-4 rounded-xl border border-amber-300/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">
          AI providers aren&apos;t configured on this server yet. Add <code>GROQ_API_KEY</code> and/or <code>GEMINI_API_KEY</code> to enable writing and document features.
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Connected"
          value={d.accounts.filter((a) => a.status === "connected").length}
          hint={`${d.accounts.length} account${d.accounts.length === 1 ? "" : "s"} total`}
          icon={<Link2 />}
        />
        <Stat
          label="Scheduled"
          value={d.stats.scheduled}
          hint={d.stats.processing ? `${d.stats.processing} publishing now` : "Waiting to go out"}
          icon={<CalendarClock />}
        />
        <Stat label="Published" value={d.stats.published} hint="Confirmed by platforms" icon={<CheckCircle2 />} tone="good" />
        <Stat
          label="Failed"
          value={d.stats.failed}
          hint={d.stats.failed ? "Needs attention" : "All clear"}
          icon={<XCircle />}
          tone={d.stats.failed ? "bad" : "default"}
        />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <GlassCard className="lg:col-span-2">
          <CardTitle
            icon={<CalendarClock />}
            description={`Times in ${ctx.workspace.timezone}`}
            action={
              <Link href="/calendar" className="text-sm text-moss hover:underline">
                Calendar &rarr;
              </Link>
            }
          >
            Upcoming queue
          </CardTitle>
          {d.upcoming.length === 0 ? (
            <EmptyState
              title="Nothing scheduled"
              description="Schedule a post and it will show up here."
              action={
                <Button asChild size="sm">
                  <Link href="/compose">Schedule a post</Link>
                </Button>
              }
            />
          ) : (
            <ul className="divide-y divide-white/6">
              {d.upcoming.map((u) => (
                <li key={u.id} className="flex items-center gap-3 py-3">
                  <PlatformBadge platform={u.platform} />
                  <div className="min-w-0 flex-1">
                    <Link href={`/compose?id=${u.contentId}`} className="block truncate text-sm text-white hover:underline">
                      {u.title}
                    </Link>
                    <p className="text-xs text-stone">{u.account}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm text-mist">{formatInZone(u.scheduledAt, ctx.workspace.timezone, "EEE d MMM, HH:mm")}</p>
                    <StatusBadge status={u.status} className="mt-0.5" />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </GlassCard>

        <div className="space-y-4">
          <GlassCard>
            <CardTitle
              icon={<Link2 />}
              action={
                <Link href="/accounts" className="text-sm text-moss hover:underline">
                  Manage &rarr;
                </Link>
              }
            >
              Connected accounts
            </CardTitle>
            {d.accounts.length === 0 ? (
              <p className="text-sm text-fog">
                No accounts yet.{" "}
                <Link href="/accounts" className="text-moss hover:underline">
                  Connect LinkedIn, X, Instagram or Website
                </Link>
                .
              </p>
            ) : (
              <ul className="space-y-2.5">
                {d.accounts.map((a) => (
                  <li key={a.id} className="flex items-center gap-2.5">
                    <PlatformBadge platform={a.platform} size="sm" />
                    <span className="min-w-0 flex-1 truncate text-sm text-mist">{a.displayName}</span>
                    {a.status !== "connected" ? (
                      <AlertTriangle className="size-4 text-sun" aria-label={a.status} />
                    ) : (
                      <span className="size-2 rounded-full bg-moss" aria-label="connected" />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </GlassCard>

          <GlassCard>
            <CardTitle
              action={
                <Link href="/settings/usage" className="text-xs text-stone hover:text-mist">
                  Details
                </Link>
              }
            >
              Monthly usage
            </CardTitle>
            <Meter used={ai.used} limit={ai.limit} />
            <p className="mt-2 text-xs text-fog">
              {Math.max(0, ai.limit - ai.used).toLocaleString()} of {ai.limit.toLocaleString()} AI requests left ({d.usage.plan})
            </p>
          </GlassCard>
        </div>
      </div>

      {channels.length > 0 && (
        <GlassCard className="mt-4">
          <CardTitle
            action={
              <Link href="/inbox" className="text-sm text-moss hover:underline">
                Open inbox &rarr;
              </Link>
            }
          >
            Active channels
          </CardTitle>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {channels.map((ch) => (
              <li key={ch.platform}>
                <Link
                  href={`/channels/${ch.platform}`}
                  className="group flex items-center justify-between rounded-2xl border border-white/8 bg-black/20 p-3.5 transition hover:border-white/20"
                >
                  <span className="flex items-center gap-2.5">
                    <span
                      className="grid size-8 place-items-center rounded-xl text-white"
                      style={{ backgroundColor: `${PLATFORM_META[ch.platform].color}33` }}
                    >
                      <PlatformIcon platform={ch.platform} className="size-4" />
                    </span>
                    <span>
                      <span className="block text-sm font-medium text-white">{PLATFORM_META[ch.platform].label}</span>
                      <span className="block text-xs text-stone">{ch.posts30d} posts &middot; 30d</span>
                    </span>
                  </span>
                  {ch.openComments > 0 && (
                    <span className="rounded-full bg-dawn/90 px-2 py-0.5 text-[11px] font-semibold text-ink">
                      {ch.openComments}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </GlassCard>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <GlassCard>
          <CardTitle description="LinkedIn, X, Instagram, and your Website are live. Additional networks are coming soon.">
            Platforms
          </CardTitle>
          <div className="flex flex-wrap gap-2">
            {FOCUS_PLATFORMS.map((p) => (
              <Link
                key={p}
                href="/accounts"
                className="inline-flex items-center gap-2 rounded-xl border border-moss/30 bg-moss/8 px-3 py-1.5 text-xs font-medium text-white transition hover:border-moss/60"
              >
                <PlatformIcon platform={p} className="size-3.5" />
                {PLATFORM_META[p].label}
                <span className="rounded-full bg-moss/20 px-1.5 py-0.5 text-[10px] uppercase text-moss">Live</span>
              </Link>
            ))}
          </div>
          <p className="mt-4 mb-2 text-[11px] font-medium uppercase tracking-[0.16em] text-stone">Coming soon</p>
          <div className="flex flex-wrap gap-1.5">
            {COMING_SOON_PLATFORMS.map((p) => (
              <span
                key={p}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/6 bg-black/20 px-2.5 py-1 text-xs text-stone"
                title={`${PLATFORM_META[p].label} is coming soon`}
              >
                <PlatformIcon platform={p} className="size-3 opacity-60" />
                {PLATFORM_META[p].label}
              </span>
            ))}
          </div>
        </GlassCard>

        <GlassCard>
          <CardTitle
            action={
              <Link href="/history" className="text-sm text-moss hover:underline">
                History &rarr;
              </Link>
            }
          >
            Recent activity
          </CardTitle>
          {d.recent.length === 0 ? (
            <p className="text-sm text-fog">Activity from your workspace will appear here.</p>
          ) : (
            <ul className="space-y-2.5">
              {d.recent.slice(0, 6).map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 text-sm">
                  <span className="truncate text-mist">
                    <span className="text-white">{r.actor ?? "System"}</span>{" "}
                    {ACTION_LABEL[r.action] ?? r.action.replace(/[._]/g, " ")}
                  </span>
                  <span className="shrink-0 text-xs text-stone">{timeAgo(r.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </GlassCard>
      </div>
    </>
  );
}

function Meter({ used, limit }: { used: number; limit: number }) {
  const p = Math.min(100, Math.round((used / Math.max(1, limit)) * 100));
  return (
    <div
      className="h-2 overflow-hidden rounded-full bg-white/10"
      role="meter"
      aria-valuenow={used}
      aria-valuemin={0}
      aria-valuemax={limit}
      aria-label="AI usage"
    >
      <div
        className={`h-full rounded-full ${p > 90 ? "bg-dawn" : p > 70 ? "bg-sun" : "bg-linear-to-r from-moss to-moss-strong"}`}
        style={{ width: `${p}%` }}
      />
    </div>
  );
}
