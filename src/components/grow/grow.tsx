"use client";

import { AlertTriangle, BarChart3, Gauge, Loader2, Plus, RefreshCw, Trash2, TrendingUp, UserRound } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { CardTitle, EmptyState, GlassCard, Notice } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api-client";
import type { ProfileInput, ProfileScore, RankedOutlier, SwipeReport } from "@/lib/craft";
import { PLATFORM_META, type Platform } from "@/lib/platforms";
import { cn } from "@/lib/utils";

interface GrowAccount {
  id: string;
  platform: Platform;
  username: string | null;
  displayName: string;
}

interface SwipeItem extends RankedOutlier {
  id: string;
  capturedAt: string;
}

type Tab = "swipe" | "profile";

export function Grow({ accounts }: { accounts: GrowAccount[] }) {
  const [tab, setTab] = useState<Tab>("swipe");

  return (
    <div className="space-y-4">
      <div className="flex gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1">
        {(
          [
            { id: "swipe" as const, label: "Swipe file", icon: TrendingUp },
            { id: "profile" as const, label: "Profile audit", icon: UserRound },
          ]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={cn(
              "inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm transition sm:flex-none",
              tab === t.id ? "bg-white/12 text-white" : "text-zinc-400 hover:text-white",
            )}
          >
            <t.icon className="size-4" /> {t.label}
          </button>
        ))}
      </div>
      {tab === "swipe" ? <SwipeFile /> : <ProfileAudit accounts={accounts} />}
    </div>
  );
}

/* ───────────────────────────── Swipe file ───────────────────────────── */

interface DraftRow {
  account: string;
  hook: string;
  views: string;
  median: string;
  followers: string;
  url: string;
}

const emptyRow: DraftRow = { account: "", hook: "", views: "", median: "", followers: "", url: "" };

function SwipeFile() {
  const [items, setItems] = useState<SwipeItem[]>([]);
  const [report, setReport] = useState<SwipeReport | null>(null);
  const [rows, setRows] = useState<DraftRow[]>([emptyRow]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const fetchSwipe = useCallback(async (): Promise<{ items: SwipeItem[]; report: SwipeReport } | null> => {
    try {
      return await api<{ items: SwipeItem[]; report: SwipeReport }>("/grow/swipe");
    } catch (e) {
      toast.error(errorMessage(e));
      return null;
    }
  }, []);

  const load = useCallback(
    () =>
      fetchSwipe().then((res) => {
        if (res) {
          setItems(res.items);
          setReport(res.report);
        }
        setLoading(false);
      }),
    [fetchSwipe],
  );

  useEffect(() => {
    let alive = true;
    fetchSwipe().then((res) => {
      if (!alive) return;
      setLoading(false);
      if (res) {
        setItems(res.items);
        setReport(res.report);
      }
    });
    return () => {
      alive = false;
    };
  }, [fetchSwipe]);

  const update = (i: number, patch: Partial<DraftRow>) =>
    setRows((prev) => prev.map((r, n) => (n === i ? { ...r, ...patch } : r)));

  async function add() {
    const parsed = rows
      .filter((r) => r.account.trim() && r.hook.trim() && r.views.trim())
      .map((r) => ({
        platform: "instagram" as Platform,
        account: r.account.trim(),
        hook: r.hook.trim(),
        views: Number(r.views),
        medianViews: r.median.trim() ? Number(r.median) : null,
        followers: r.followers.trim() ? Number(r.followers) : null,
        url: r.url.trim() || null,
      }));
    if (!parsed.length) return toast.error("Add at least one reel: account, hook and view count.");
    if (parsed.some((r) => !Number.isFinite(r.views))) return toast.error("Views must be numbers.");
    setSaving(true);
    try {
      const res = await api<{ items: SwipeItem[]; report: SwipeReport }>("/grow/swipe", { method: "POST", json: { items: parsed } });
      setItems(res.items);
      setReport(res.report);
      setRows([emptyRow]);
      toast.success("Ranked. The baseline is each account's own median.");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  async function remove(id: string) {
    try {
      await api(`/grow/swipe/${id}`, { method: "DELETE" });
      await load();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-4">
        <GlassCard>
          <CardTitle icon={<TrendingUp />} description="Enter the numbers you can see on the post. Leave the median blank and the file uses follower count instead.">
            Add reels you studied
          </CardTitle>
          <div className="space-y-3">
            {rows.map((r, i) => (
              <div key={i} className="grid gap-2 rounded-xl border border-white/8 bg-black/20 p-3 sm:grid-cols-2">
                <Field label="Account">
                  <Input value={r.account} onChange={(e) => update(i, { account: e.target.value })} placeholder="@account" />
                </Field>
                <Field label="Views">
                  <Input type="number" inputMode="numeric" value={r.views} onChange={(e) => update(i, { views: e.target.value })} placeholder="412000" />
                </Field>
                <Field className="sm:col-span-2" label="Hook (first line)">
                  <Input value={r.hook} onChange={(e) => update(i, { hook: e.target.value })} placeholder="I lost $18,000 on my first proposal" />
                </Field>
                <Field label="Their median views">
                  <Input type="number" inputMode="numeric" value={r.median} onChange={(e) => update(i, { median: e.target.value })} placeholder="11000" />
                </Field>
                <Field label="Followers">
                  <Input type="number" inputMode="numeric" value={r.followers} onChange={(e) => update(i, { followers: e.target.value })} placeholder="48000" />
                </Field>
                <Field className="sm:col-span-2" label="Post link (optional)">
                  <Input value={r.url} onChange={(e) => update(i, { url: e.target.value })} placeholder="https://instagram.com/reel/…" />
                </Field>
              </div>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="glass" type="button" onClick={() => setRows((r) => [...r, emptyRow])}>
              <Plus /> Add row
            </Button>
            <Button type="button" onClick={add} disabled={saving}>
              {saving ? <Loader2 className="animate-spin" /> : <BarChart3 />} Rank and save
            </Button>
          </div>
          <Notice tone="warn" className="mt-3">
            Instagram&apos;s official API does not expose other accounts&apos; view counts. This is a manual capture, and the ranking is honest about it.
          </Notice>
        </GlassCard>

        <GlassCard>
          <CardTitle icon={<BarChart3 />} description="Ranked by multiple over each account's own median, not raw views.">
            Swipe file
          </CardTitle>
          {loading ? (
            <p className="text-sm text-zinc-500">Loading…</p>
          ) : items.length === 0 ? (
            <EmptyState icon={<TrendingUp />} title="No reels yet" description="Add three from accounts of different sizes; raw views would just rank the biggest account first." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-zinc-500">
                  <tr>
                    <th className="py-1.5 pr-2">Account</th>
                    <th className="py-1.5 pr-2">Hook</th>
                    <th className="py-1.5 pr-2 text-right">Views</th>
                    <th className="py-1.5 pr-2 text-right">×</th>
                    <th className="py-1.5 pr-2">Formula</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {items.map((r) => (
                    <tr key={r.id} className="border-t border-white/6 align-top">
                      <td className="py-2 pr-2 text-zinc-300">{r.account}</td>
                      <td className="max-w-56 py-2 pr-2 text-zinc-200">
                        {r.url ? (
                          <a href={r.url} target="_blank" rel="noreferrer" className="underline decoration-white/25 underline-offset-2 hover:text-white">
                            {r.hook}
                          </a>
                        ) : (
                          r.hook
                        )}
                      </td>
                      <td className="py-2 pr-2 text-right tabular-nums text-zinc-400">{r.views.toLocaleString()}</td>
                      <td className="py-2 pr-2 text-right tabular-nums font-medium text-white">{r.outlier != null ? `${r.outlier}×` : "—"}</td>
                      <td className="py-2 pr-2 text-zinc-500">{r.formula}</td>
                      <td className="py-2 text-right">
                        <button type="button" onClick={() => remove(r.id)} className="text-zinc-500 hover:text-red-300" aria-label="Delete row">
                          <Trash2 className="size-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </GlassCard>
      </div>

      <div className="space-y-4">
        <GlassCard>
          <CardTitle icon={<Gauge />}>What the file says</CardTitle>
          {report && report.n > 0 ? (
            <div className="space-y-3 text-sm">
              <p className="text-zinc-400">
                <span className="text-white">{report.n}</span> reels from <span className="text-white">{report.accounts}</span> accounts, ranked by{" "}
                <span className="text-white">{report.baseline}</span>.
              </p>
              {report.topHookScore != null && (
                <p className="text-zinc-400">
                  Hook scores run <span className="text-white">{Math.round(report.bottomHookScore ?? 0)}</span> to{" "}
                  <span className="text-white">{Math.round(report.topHookScore)}</span>.
                </p>
              )}
              {report.topWords != null && (
                <p className="text-zinc-400">
                  Winning scripts sit near <span className="text-white">{report.topWords}</span> words; the weakest near{" "}
                  <span className="text-white">{report.bottomWords ?? "—"}</span>.
                </p>
              )}
              <div>
                <p className="mb-1 text-xs uppercase tracking-wider text-zinc-500">Formulas that keep working</p>
                <ul className="space-y-1">
                  {report.reels.slice(0, 6).map((r) => (
                    <li key={`${r.account}-${r.hook}`} className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="truncate text-zinc-300">{r.formula}</span>
                      <span className="tabular-nums text-zinc-500">{r.hookScore != null ? Math.round(r.hookScore) : "—"}</span>
                    </li>
                  ))}
                </ul>
              </div>
              {report.unclassified > 0 && <p className="text-xs text-amber-300">{report.unclassified} hook(s) did not match a known formula.</p>}
            </div>
          ) : (
            <p className="text-sm text-zinc-500">Add reels and the summary appears here.</p>
          )}
        </GlassCard>
        <GlassCard className="text-xs text-zinc-400">
          <p className="mb-1 font-medium text-zinc-200">Why multiple, not views</p>
          <p>
            A 2M-follower account gets 400k views by default. A 4k account getting the same is the outlier worth studying. The file divides each reel by
            its own account&apos;s median so the second one surfaces.
          </p>
        </GlassCard>
      </div>
    </div>
  );
}

/* ───────────────────────────── Profile audit ───────────────────────────── */

const defaultProfile = {
  socialAccountId: "",
  handle: "",
  name: "",
  biography: "",
  website: "",
  followers: "",
  mediaCount: "",
  pinnedCount: "",
  highlights: "",
  category: "",
  contactEnabled: false,
  hasProfilePhoto: true,
  coversLegible: false,
  lastStoryAt: "",
  refresh: true,
};

function ProfileAudit({ accounts }: { accounts: GrowAccount[] }) {
  const [form, setForm] = useState(defaultProfile);
  const [score, setScore] = useState<ProfileScore | null>(null);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<{ id: string; handle: string | null; score: number; total: number; createdAt: string; platform: Platform }[]>([]);

  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  useEffect(() => {
    api<{ audits: { id: string; handle: string | null; score: number; total: number; createdAt: string; platform: Platform }[] }>("/grow/profile")
      .then((r) => setHistory(r.audits))
      .catch(() => {});
  }, []);

  const selectedAccount = useMemo(() => accounts.find((a) => a.id === form.socialAccountId), [accounts, form.socialAccountId]);

  async function run() {
    setBusy(true);
    try {
      const profile: ProfileInput & { refresh: boolean; socialAccountId?: string | null; platform: Platform } = {
        socialAccountId: form.socialAccountId || null,
        platform: selectedAccount?.platform ?? "instagram",
        handle: form.handle.trim() || null,
        name: form.name.trim() || null,
        biography: form.biography.trim() || null,
        website: form.website.trim() || null,
        followers: form.followers ? Number(form.followers) : null,
        mediaCount: form.mediaCount ? Number(form.mediaCount) : null,
        pinnedCount: form.pinnedCount ? Number(form.pinnedCount) : null,
        highlights: form.highlights.split(",").map((s) => s.trim()).filter(Boolean),
        category: form.category.trim() || null,
        contactEnabled: form.contactEnabled,
        hasProfilePhoto: form.hasProfilePhoto,
        coversLegible: form.coversLegible,
        lastStoryAt: form.lastStoryAt || null,
        refresh: form.refresh,
      };
      const res = await api<{ score: ProfileScore }>("/grow/profile", { method: "POST", json: profile });
      setScore(res.score);
      const list = await api<{ audits: typeof history }>("/grow/profile");
      setHistory(list.audits);
      toast.success("Profile scored.");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
      <GlassCard>
        <CardTitle icon={<UserRound />} description="Twelve items, each worth points. The fixes are ordered by what costs the most.">
          Score a profile
        </CardTitle>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field className="sm:col-span-2" label="Connected account" hint="Pick one to pull followers, post count and the last post date.">
            <Select value={form.socialAccountId} onChange={(e) => {
              const account = accounts.find((a) => a.id === e.target.value);
              set({ socialAccountId: e.target.value, handle: account?.username ?? form.handle, name: account?.displayName ?? form.name });
            }}>
              <option value="">Manual entry</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.displayName} · {PLATFORM_META[a.platform].label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Display name">
            <Input value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="Dana Ruiz | Proposal templates" />
          </Field>
          <Field label="Handle">
            <Input value={form.handle} onChange={(e) => set({ handle: e.target.value })} placeholder="danaruiz" />
          </Field>
          <Field className="sm:col-span-2" label="Bio">
            <Textarea rows={3} value={form.biography} onChange={(e) => set({ biography: e.target.value })} placeholder="What you do, who for, the proof, the next step." />
          </Field>
          <Field label="Website">
            <Input value={form.website} onChange={(e) => set({ website: e.target.value })} placeholder="https://…" />
          </Field>
          <Field label="Category">
            <Input value={form.category} onChange={(e) => set({ category: e.target.value })} placeholder="Business consultant" />
          </Field>
          <Field label="Followers">
            <Input type="number" value={form.followers} onChange={(e) => set({ followers: e.target.value })} />
          </Field>
          <Field label="Posts">
            <Input type="number" value={form.mediaCount} onChange={(e) => set({ mediaCount: e.target.value })} />
          </Field>
          <Field label="Pinned posts">
            <Input type="number" value={form.pinnedCount} onChange={(e) => set({ pinnedCount: e.target.value })} placeholder="0–3" />
          </Field>
          <Field label="Highlights" hint="Comma separated.">
            <Input value={form.highlights} onChange={(e) => set({ highlights: e.target.value })} placeholder="Pricing, Results, How it works" />
          </Field>
          <Field label="Last story (ISO or empty)" hint="Instagram does not expose this; leave blank if unsure.">
            <Input value={form.lastStoryAt} onChange={(e) => set({ lastStoryAt: e.target.value })} placeholder="2026-06-01T09:00:00Z" />
          </Field>
        </div>
        <div className="mt-3 flex flex-wrap gap-4 text-xs text-zinc-300">
          {(
            [
              ["hasProfilePhoto", "Profile photo"],
              ["coversLegible", "Covers readable at thumbnail"],
              ["contactEnabled", "Contact button on"],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="inline-flex items-center gap-2">
              <input type="checkbox" checked={form[key]} onChange={(e) => set({ [key]: e.target.checked })} className="size-4 accent-white" />
              {label}
            </label>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button onClick={run} disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <Gauge />} Score profile
          </Button>
          <span className="inline-flex items-center gap-1 text-xs text-zinc-500">
            <RefreshCw className="size-3" /> Live numbers pulled when an account is selected
          </span>
        </div>
      </GlassCard>

      <div className="space-y-4">
        {score ? (
          <GlassCard>
            <CardTitle icon={<Gauge />} action={<span className="text-sm font-semibold text-white">{score.score}/{score.total}</span>}>
              Score
            </CardTitle>
            <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className={cn("h-full rounded-full", score.score >= 70 ? "bg-emerald-400" : score.score >= 45 ? "bg-amber-400" : "bg-red-400")} style={{ width: `${score.score}%` }} />
            </div>
            <ul className="space-y-1.5">
              {score.items.map((i) => (
                <li key={i.id} className="flex items-start gap-2 text-xs">
                  <span className={cn("mt-1 size-1.5 shrink-0 rounded-full", i.status === "full" ? "bg-emerald-400" : i.status === "partial" ? "bg-amber-400" : "bg-red-400")} />
                  <span className="flex-1 text-zinc-300">{i.label}</span>
                  <span className="tabular-nums text-zinc-500">{i.earned}/{i.points}</span>
                </li>
              ))}
            </ul>
            {score.fixes.length > 0 && (
              <div className="mt-4 border-t border-white/8 pt-3">
                <p className="mb-1.5 text-xs uppercase tracking-wider text-zinc-500">Do these first</p>
                <ul className="space-y-2">
                  {score.fixes.slice(0, 5).map((f) => (
                    <li key={f.id} className="flex gap-2 text-xs text-zinc-300">
                      <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-300" /> {f.fix}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </GlassCard>
        ) : (
          <GlassCard>
            <CardTitle icon={<Gauge />}>No score yet</CardTitle>
            <p className="text-sm text-zinc-500">Fill the form and run the audit. It saves each run so you can see the score move.</p>
          </GlassCard>
        )}
        {history.length > 0 && (
          <GlassCard>
            <CardTitle icon={<BarChart3 />}>Recent runs</CardTitle>
            <ul className="space-y-1.5 text-xs">
              {history.slice(0, 6).map((h) => (
                <li key={h.id} className="flex items-center justify-between gap-2">
                  <span className="truncate text-zinc-400">{h.handle ?? "—"} · {PLATFORM_META[h.platform]?.label ?? h.platform}</span>
                  <span className="tabular-nums text-zinc-300">{h.score}/{h.total}</span>
                </li>
              ))}
            </ul>
          </GlassCard>
        )}
      </div>
    </div>
  );
}
