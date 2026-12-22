import { BarChart3, CheckCircle2, Info, Percent, XCircle } from "lucide-react";
import Link from "next/link";
import { PublishedChart } from "@/components/analytics/published-chart";
import { CardTitle, GlassCard, PageHeader, Stat } from "@/components/ui/misc";
import { PlatformBadge } from "@/components/ui/platform";
import { PLATFORM_META } from "@/lib/platforms";
import { cn, pct, timeAgo } from "@/lib/utils";
import { platformMetrics, postMortem, publishingSummary } from "@/server/analytics/service";
import { requirePageContext } from "@/server/auth/session";

export const metadata = { title: "Analytics" };
export const dynamic = "force-dynamic";

const RANGES = [7, 30, 90];
const REASON: Record<string, string> = {
  permission_missing: "permission not granted",
  unsupported: "not provided for this post type",
  unavailable: "not collected",
};

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const ctx = await requirePageContext();
  const sp = await searchParams;
  const days = RANGES.includes(Number(sp.days)) ? Number(sp.days) : 30;
  const to = new Date();
  const from = new Date(to.getTime() - days * 86400_000);
  const [pub, allPlatforms] = await Promise.all([publishingSummary(ctx.workspace.id, from, to), platformMetrics(ctx.workspace.id, from, to)]);
  const mortem = await postMortem(ctx.workspace.id, from, to);
  // Only show platforms with activity in this range.
  const platforms = allPlatforms.filter((p) => {
    const b = pub.byPlatform.find((x) => x.platform === p.platform);
    return p.posts > 0 || Boolean(b && (b.published || b.failed || b.scheduled || b.cancelled));
  });
  const series = Object.values(
    pub.series.reduce<Record<string, { day: string; n: number }>>((acc, r) => {
      acc[r.day] = { day: r.day, n: (acc[r.day]?.n ?? 0) + r.n };
      return acc;
    }, {}),
  );

  return (
    <>
      <PageHeader
        eyebrow="Analytics"
        title="Performance"
        description="Publishing numbers come from FLOWT's own records. Engagement comes only from platform APIs, and missing data is labelled rather than estimated."
        actions={
          <nav className="inline-flex rounded-xl bg-black/25 p-1" aria-label="Date range">
            {RANGES.map((r) => (
              <Link key={r} href={`/analytics?days=${r}`} aria-current={r === days ? "page" : undefined} className={cn("rounded-lg px-3 py-1.5 text-sm", r === days ? "bg-white/12 text-white" : "text-fog hover:text-white")}>
                {r} days
              </Link>
            ))}
            <a href={`/api/v1/analytics/export?days=${days}`} download className="rounded-lg px-3 py-1.5 text-sm text-fog hover:text-white">Export CSV</a>
          </nav>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label="Published" value={pub.totals.published} hint="Confirmed by platform APIs" icon={<CheckCircle2 />} />
        <Stat label="Failed" value={pub.totals.failed} hint="Includes needs-reconnection" icon={<XCircle />} tone={pub.totals.failed ? "bad" : "default"} />
        <Stat label="Success rate" value={pct(pub.totals.successRate)} hint="published ÷ (published + failed)" icon={<Percent />} />
      </div>

      <GlassCard className="mt-4">
        <CardTitle icon={<BarChart3 />} description={`Last ${days} days`}>
          Posts published per day
        </CardTitle>
        <PublishedChart series={series} days={days} end={to.toISOString()} />
      </GlassCard>

      {platforms.length === 0 && (
        <GlassCard className="mt-4">
          <p className="text-sm text-fog">No platform activity in this period yet. Publish or connect accounts to see per-platform analytics.</p>
        </GlassCard>
      )}
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        {platforms.map((p) => {
          const pp = pub.byPlatform.find((b) => b.platform === p.platform)!;
          return (
            <GlassCard key={p.platform}>
              <div className="mb-4 flex items-center justify-between">
                <PlatformBadge platform={p.platform} withLabel />
                <span className="text-xs text-stone">{p.lastCollectedAt ? `Metrics updated ${timeAgo(p.lastCollectedAt)}` : "No metrics collected yet"}</span>
              </div>
              <dl className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-black/20 p-2">
                  <dt className="text-[11px] text-stone">Published</dt>
                  <dd className="font-display text-2xl text-white">{pp.published}</dd>
                </div>
                <div className="rounded-xl bg-black/20 p-2">
                  <dt className="text-[11px] text-stone">Failed</dt>
                  <dd className="font-display text-2xl text-white">{pp.failed}</dd>
                </div>
                <div className="rounded-xl bg-black/20 p-2">
                  <dt className="text-[11px] text-stone">Success</dt>
                  <dd className="font-display text-2xl text-white">{pct(pp.successRate)}</dd>
                </div>
              </dl>
              <h3 className="mb-2 mt-5 text-xs font-medium uppercase tracking-wider text-stone">Platform metrics · {p.posts} post{p.posts === 1 ? "" : "s"}</h3>
              {p.metrics.length === 0 ? (
                <p className="text-sm text-fog">No engagement data yet. Metrics are collected for posts from the last 30 days, every 12 hours.</p>
              ) : (
                <table className="w-full text-sm">
                  <tbody>
                    {p.metrics.map((m) => (
                      <tr key={m.metric} className="border-t border-white/6">
                        <td className="py-1.5 capitalize text-fog">{m.metric.replace(/_/g, " ")}</td>
                        <td className="py-1.5 text-right tabular-nums text-white">
                          {m.total === null ? <span className="text-xs text-stone">{m.reasons.map((r) => REASON[r] ?? r).join(", ") || "n/a"}</span> : m.total.toLocaleString()}
                          {m.total !== null && m.postsWithout > 0 && <span className="ml-1 text-[10px] text-stone">({m.postsWithout} without data)</span>}
                        </td>
                      </tr>
                    ))}
                    <tr className="border-t border-white/6">
                      <td className="py-1.5 text-fog">Engagement rate</td>
                      <td className="py-1.5 text-right tabular-nums text-white">
                        {p.engagement.rate === null ? <span className="text-xs text-stone">not calculable</span> : `${pct(p.engagement.rate)}`}
                        {p.engagement.rate !== null && <span className="ml-1 text-[10px] text-stone">÷ {p.engagement.basis}, {p.engagement.postsUsed} posts</span>}
                      </td>
                    </tr>
                  </tbody>
                </table>
              )}
              {p.notes.length > 0 && (
                <p className="mt-3 flex gap-1.5 text-xs text-stone">
                  <Info className="mt-0.5 size-3.5 shrink-0" /> {p.notes.join(" ")}
                </p>
              )}
              <p className="sr-only">{PLATFORM_META[p.platform].label} summary</p>
            </GlassCard>
          );
        })}
      </div>
      <GlassCard className="mt-4">
        <CardTitle
          icon={<BarChart3 />}
          description="Every post with data in this range. Rate is interactions ÷ reach, or ÷ views when reach is not reported."
        >
          Post-mortem
        </CardTitle>
        {mortem.tracked === 0 ? (
          <p className="text-sm text-fog">No post metrics yet in this range. Metrics are collected for posts from the last 30 days, every 12 hours.</p>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-3">
              <Stat label="Posts with data" value={mortem.tracked} hint="Of all published in range" />
              <Stat label="Interactions" value={mortem.totals.interactions.toLocaleString()} hint="Likes + comments + shares + saves" />
              <Stat label="Avg rate" value={mortem.totals.avgRate == null ? "—" : `${mortem.totals.avgRate.toFixed(2)}%`} hint="Interactions ÷ impressions" />
            </div>
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              <div>
                <h3 className="mb-2 text-xs font-medium uppercase tracking-wider text-stone">Best posts</h3>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-[11px] uppercase tracking-wide text-stone">
                      <th className="pb-1">Post</th>
                      <th className="pb-1 text-right">Rate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {mortem.top.map((p) => (
                      <tr key={p.id} className="border-t border-white/6">
                        <td className="max-w-64 py-1.5 pr-2">
                          <span className="block truncate text-white">{p.title ?? p.text?.slice(0, 60) ?? "Imported post"}</span>
                          <span className="text-[11px] text-stone">
                            {PLATFORM_META[p.platform].label} · {p.format}
                            {p.hookVerdict ? ` · hook ${p.hookVerdict.toLowerCase()}` : ""}
                          </span>
                        </td>
                        <td className="py-1.5 text-right tabular-nums text-white">{p.engagementRate == null ? "—" : `${p.engagementRate.toFixed(2)}%`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="space-y-3 text-sm">
                <div>
                  <h3 className="mb-1 text-xs font-medium uppercase tracking-wider text-stone">By format</h3>
                  <ul className="space-y-1">
                    {mortem.byFormat.map((f) => (
                      <li key={f.key} className="flex items-center justify-between gap-2">
                        <span className="capitalize text-fog">{f.key} <span className="text-stone">· {f.count}</span></span>
                        <span className="tabular-nums text-white">{f.rate.toFixed(2)}%</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h3 className="mb-1 text-xs font-medium uppercase tracking-wider text-stone">By day (UTC)</h3>
                  <ul className="space-y-1">
                    {mortem.byWeekday.map((d) => (
                      <li key={d.key} className="flex items-center justify-between gap-2">
                        <span className="text-fog">{d.key} <span className="text-stone">· {d.count}</span></span>
                        <span className="tabular-nums text-white">{d.rate.toFixed(2)}%</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h3 className="mb-1 text-xs font-medium uppercase tracking-wider text-stone">Hook score vs rate</h3>
                  <ul className="space-y-1">
                    {mortem.hookBuckets.map((h) => (
                      <li key={h.key} className="flex items-center justify-between gap-2">
                        <span className="capitalize text-fog">{h.key} <span className="text-stone">· {h.count}</span></span>
                        <span className="tabular-nums text-white">{h.rate.toFixed(2)}%</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-1 text-[11px] text-stone">Correlation, not proof. The hook scorer is a checklist, not a view predictor.</p>
                </div>
              </div>
            </div>
          </>
        )}
      </GlassCard>
    </>
  );
}
