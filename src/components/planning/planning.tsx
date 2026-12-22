"use client";
import { CalendarClock, FileSpreadsheet, Recycle, Rss, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { CardTitle, GlassCard, Notice } from "@/components/ui/misc";
import { Switch } from "@/components/ui/overlay";
import { api, errorMessage } from "@/lib/api-client";
import { COMMON_TIMEZONES } from "@/lib/time";
import { cn } from "@/lib/utils";

export interface PlanAccount { id: string; label: string; platform: string }
export interface Slot { id: string; socialAccountId: string; dayOfWeek: number; timeLocal: string; timezone: string }
export interface Feed { id: string; name: string; url: string; mode: string; useAi: boolean; active: boolean; lastFetchedAt: string | null; lastError: string | null; socialAccountIds: string[] }
export interface Rule { id: string; name: string; socialAccountId: string; minAgeDays: number; maxRepeats: number; tag: string | null; active: boolean; lastRunAt: string | null }

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function useAction() {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  return {
    busy,
    async run(key: string, fn: () => Promise<unknown>, ok: string) {
      setBusy(key);
      try {
        await fn();
        toast.success(ok);
        router.refresh();
      } catch (err) {
        toast.error(errorMessage(err));
      } finally {
        setBusy(null);
      }
    },
  };
}

function SlotsCard({ accounts, slots, timezone, canEdit }: { accounts: PlanAccount[]; slots: Slot[]; timezone: string; canEdit: boolean }) {
  const { busy, run } = useAction();
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [days, setDays] = useState<number[]>([1, 3, 5]);
  const [times, setTimes] = useState("10:00");
  const [tz, setTz] = useState(timezone);
  const mine = slots.filter((s) => s.socialAccountId === accountId);
  const byTime = [...new Set(mine.map((s) => s.timeLocal))].sort();

  return (
    <GlassCard>
      <CardTitle icon={<CalendarClock />} description="Pick the days and times each account posts. Then choose “Next slot” when you schedule and FLOWT fills the earliest free one.">
        Posting schedule
      </CardTitle>
      {accounts.length === 0 ? (
        <Notice tone="info">Connect an account first, then set when it should post.</Notice>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Account" htmlFor="sl-acc">
              <Select id="sl-acc" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
              </Select>
            </Field>
            <Field label="Times (HH:mm, comma separated)" htmlFor="sl-times">
              <Input id="sl-times" value={times} onChange={(e) => setTimes(e.target.value)} placeholder="09:00, 17:30" />
            </Field>
            <Field label="Time zone" htmlFor="sl-tz">
              <Select id="sl-tz" value={tz} onChange={(e) => setTz(e.target.value)}>
                {[...new Set([timezone, ...COMMON_TIMEZONES])].map((z) => <option key={z}>{z}</option>)}
              </Select>
            </Field>
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Days of the week">
            {DAYS.map((d, i) => {
              const on = days.includes(i + 1);
              return (
                <button key={d} type="button" aria-pressed={on} onClick={() => setDays(on ? days.filter((x) => x !== i + 1) : [...days, i + 1])} className={cn("rounded-lg border px-3 py-1.5 text-sm", on ? "border-white/30 bg-white/15 text-white" : "border-white/10 text-fog")}>
                  {d}
                </button>
              );
            })}
          </div>
          <Button
            disabled={!canEdit || !days.length}
            loading={busy === "slots"}
            onClick={() => run("slots", () => api("/planning/slots", { method: "POST", json: { socialAccountId: accountId, days, times: times.split(",").map((t) => t.trim()).filter(Boolean), timezone: tz } }), "Schedule saved")}
          >
            Add slots
          </Button>
          {mine.length > 0 && (
            <div className="overflow-x-auto rounded-xl bg-black/20 p-3">
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-stone">
                  <tr><th className="py-1 pr-3 font-medium">Time</th>{DAYS.map((d) => <th key={d} className="px-2 font-medium">{d}</th>)}</tr>
                </thead>
                <tbody>
                  {byTime.map((t) => (
                    <tr key={t} className="border-t border-white/5">
                      <td className="py-1.5 pr-3 text-mist">{t}</td>
                      {DAYS.map((_, i) => {
                        const s = mine.find((x) => x.timeLocal === t && x.dayOfWeek === i + 1);
                        return (
                          <td key={i} className="px-2">
                            {s ? (
                              <button type="button" disabled={!canEdit} aria-label={`Remove ${DAYS[i]} ${t}`} title="Remove slot" onClick={() => run(`rm-${s.id}`, () => api(`/planning/slots/${s.id}`, { method: "DELETE" }), "Slot removed")} className="rounded bg-moss-strong/30 px-2 py-0.5 text-xs text-white hover:bg-red-500/40">●</button>
                            ) : <span className="text-white/10">·</span>}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </GlassCard>
  );
}

function FeedsCard({ accounts, feeds, canAdmin }: { accounts: PlanAccount[]; feeds: Feed[]; canAdmin: boolean }) {
  const { busy, run } = useAction();
  const [form, setForm] = useState({ name: "", url: "", accountIds: [] as string[], mode: "review", useAi: true });
  return (
    <GlassCard>
      <CardTitle icon={<Rss />} description="New posts from an RSS or Atom feed become drafts in your brand voice. They wait for your review unless you opt in to auto-scheduling.">
        Feed to drafts
      </CardTitle>
      <ul className="mb-4 space-y-2">
        {feeds.map((f) => (
          <li key={f.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-black/20 px-3 py-2.5 text-sm">
            <div className="min-w-0 flex-1">
              <p className="truncate text-mist">{f.name} <span className="text-xs text-stone">· {f.mode === "review" ? "review first" : "auto-schedule"}{f.useAi ? " · AI drafts" : ""}</span></p>
              <p className="truncate text-xs text-stone">{f.url}</p>
              {f.lastError ? <p className="text-xs text-red-300">Last check failed: {f.lastError}</p> : f.lastFetchedAt ? <p className="text-xs text-stone">Checked {new Date(f.lastFetchedAt).toLocaleString()}</p> : null}
            </div>
            <Switch checked={f.active} label={`${f.name} active`} onCheckedChange={(v) => canAdmin && run(`f-${f.id}`, () => api(`/planning/feeds/${f.id}`, { method: "PATCH", json: { active: v } }), v ? "Feed resumed" : "Feed paused")} />
            <Button size="sm" variant="glass" disabled={!canAdmin} loading={busy === `run-${f.id}`} onClick={() => run(`run-${f.id}`, () => api(`/planning/feeds/${f.id}/run`, { method: "POST" }), "Checked now")}>Check now</Button>
            <Button size="sm" variant="ghost" aria-label={`Delete ${f.name}`} disabled={!canAdmin} onClick={() => run(`d-${f.id}`, () => api(`/planning/feeds/${f.id}`, { method: "DELETE" }), "Feed removed")}><Trash2 /></Button>
          </li>
        ))}
        {feeds.length === 0 && <li className="text-sm text-fog">No feeds yet.</li>}
      </ul>
      {canAdmin && accounts.length > 0 && (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run("feed", () => api("/planning/feeds", { method: "POST", json: { name: form.name, url: form.url, socialAccountIds: form.accountIds, mode: form.mode, useAi: form.useAi } }), "Feed added").then(() => setForm({ ...form, name: "", url: "" }));
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name" htmlFor="fd-name"><Input id="fd-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Company blog" /></Field>
            <Field label="Feed URL (https)" htmlFor="fd-url"><Input id="fd-url" required type="url" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://example.com/feed.xml" /></Field>
          </div>
          <fieldset className="flex flex-wrap gap-2">
            <legend className="mb-1.5 text-[13px] font-medium text-fog">Prepare drafts for</legend>
            {accounts.map((a) => {
              const on = form.accountIds.includes(a.id);
              return <button key={a.id} type="button" aria-pressed={on} onClick={() => setForm({ ...form, accountIds: on ? form.accountIds.filter((x) => x !== a.id) : [...form.accountIds, a.id] })} className={cn("rounded-lg border px-3 py-1.5 text-sm", on ? "border-white/30 bg-white/15 text-white" : "border-white/10 text-fog")}>{a.label}</button>;
            })}
          </fieldset>
          <div className="flex flex-wrap items-center gap-4">
            <Field label="After import" htmlFor="fd-mode" className="w-56">
              <Select id="fd-mode" value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value })}>
                <option value="review">Wait for my review</option>
                <option value="auto_schedule">Auto-schedule in next slot</option>
              </Select>
            </Field>
            <label className="flex items-center gap-2 pt-5 text-sm text-fog"><Switch checked={form.useAi} onCheckedChange={(v) => setForm({ ...form, useAi: v })} label="Draft with AI" /> Draft with AI in my brand voice</label>
            <Button type="submit" className="mt-5" loading={busy === "feed"} disabled={!form.accountIds.length}>Add feed</Button>
          </div>
        </form>
      )}
    </GlassCard>
  );
}

function RecycleCard({ accounts, rules, canAdmin }: { accounts: PlanAccount[]; rules: Rule[]; canAdmin: boolean }) {
  const { busy, run } = useAction();
  const [form, setForm] = useState({ name: "", accountId: accounts[0]?.id ?? "", minAgeDays: 60, maxRepeats: 2, tag: "evergreen" });
  const label = (id: string) => accounts.find((a) => a.id === id)?.label ?? "Account";
  return (
    <GlassCard>
      <CardTitle icon={<Recycle />} description="Opt in per account. At most one old post a day is copied into your next free slot, never more than your repeat limit, and only posts that published successfully.">
        Evergreen recycling
      </CardTitle>
      <ul className="mb-4 space-y-2">
        {rules.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-black/20 px-3 py-2.5 text-sm">
            <div className="min-w-0 flex-1">
              <p className="text-mist">{r.name} <span className="text-xs text-stone">· {label(r.socialAccountId)}</span></p>
              <p className="text-xs text-stone">Posts older than {r.minAgeDays} days{r.tag ? ` tagged “${r.tag}”` : ""}, up to {r.maxRepeats} repeat{r.maxRepeats > 1 ? "s" : ""}. Recycled copies are labeled “recycled”.</p>
            </div>
            <Switch checked={r.active} label={`${r.name} active`} onCheckedChange={(v) => canAdmin && run(`r-${r.id}`, () => api(`/planning/recycle/${r.id}`, { method: "PATCH", json: { active: v } }), v ? "Rule resumed" : "Rule paused")} />
            <Button size="sm" variant="ghost" aria-label={`Delete ${r.name}`} disabled={!canAdmin} onClick={() => run(`rd-${r.id}`, () => api(`/planning/recycle/${r.id}`, { method: "DELETE" }), "Rule removed")}><Trash2 /></Button>
          </li>
        ))}
        {rules.length === 0 && <li className="text-sm text-fog">Recycling is off. Nothing is ever re-posted unless you add a rule.</li>}
      </ul>
      {canAdmin && accounts.length > 0 && (
        <form className="grid gap-3 sm:grid-cols-5 sm:items-end" onSubmit={(e) => { e.preventDefault(); void run("rule", () => api("/planning/recycle", { method: "POST", json: { name: form.name, socialAccountId: form.accountId, minAgeDays: form.minAgeDays, maxRepeats: form.maxRepeats, tag: form.tag || null } }), "Rule added").then(() => setForm({ ...form, name: "" })); }}>
          <Field label="Name" htmlFor="rc-name"><Input id="rc-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Account" htmlFor="rc-acc"><Select id="rc-acc" value={form.accountId} onChange={(e) => setForm({ ...form, accountId: e.target.value })}>{accounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</Select></Field>
          <Field label="Min age (days)" htmlFor="rc-age"><Input id="rc-age" type="number" min={14} max={730} value={form.minAgeDays} onChange={(e) => setForm({ ...form, minAgeDays: Number(e.target.value) })} /></Field>
          <Field label="Max repeats" htmlFor="rc-max"><Input id="rc-max" type="number" min={1} max={10} value={form.maxRepeats} onChange={(e) => setForm({ ...form, maxRepeats: Number(e.target.value) })} /></Field>
          <Field label="Only tag" htmlFor="rc-tag"><Input id="rc-tag" value={form.tag} onChange={(e) => setForm({ ...form, tag: e.target.value })} placeholder="evergreen" /></Field>
          <Button type="submit" className="sm:col-span-5 sm:w-fit" loading={busy === "rule"}>Add rule</Button>
        </form>
      )}
    </GlassCard>
  );
}

function CsvCard({ accounts, canEdit }: { accounts: PlanAccount[]; canEdit: boolean }) {
  const { busy, run } = useAction();
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [csv, setCsv] = useState("");
  const [report, setReport] = useState<string | null>(null);
  return (
    <GlassCard>
      <CardTitle icon={<FileSpreadsheet />} description="Paste or upload a CSV with a header row. Columns: text (required), title, link, hashtags, tags. Each row becomes a draft waiting for review.">
        Bulk import (CSV)
      </CardTitle>
      {accounts.length === 0 || !canEdit ? (
        <p className="text-sm text-fog">Connect an account to import posts.</p>
      ) : (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Account" htmlFor="csv-acc"><Select id="csv-acc" value={accountId} onChange={(e) => setAccountId(e.target.value)}>{accounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</Select></Field>
            <Field label="CSV file" htmlFor="csv-file"><Input id="csv-file" type="file" accept=".csv,text/csv" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setCsv(await f.text()); }} /></Field>
          </div>
          <Textarea aria-label="CSV contents" rows={5} value={csv} onChange={(e) => setCsv(e.target.value)} placeholder={"text,link,hashtags\nWe just shipped weekly slots,https://example.com,launch"} />
          <Button
            disabled={!csv.trim()}
            loading={busy === "csv"}
            onClick={() =>
              run("csv", async () => {
                const r = await api<{ created: number; failed: number; results: { row: number; ok: boolean; error?: string }[] }>("/content/import", { method: "POST", json: { csv, socialAccountId: accountId } });
                setReport(`${r.created} draft${r.created === 1 ? "" : "s"} created${r.failed ? `, ${r.failed} skipped: ${r.results.filter((x) => !x.ok).slice(0, 5).map((x) => `row ${x.row} (${x.error})`).join("; ")}` : ""}.`);
                if (r.created) setCsv("");
              }, "Import finished")
            }
          >
            Import drafts
          </Button>
          {report && <p className="text-sm text-fog" role="status">{report}</p>}
        </div>
      )}
    </GlassCard>
  );
}

export interface BestTimes { sample: number; needed: number; buckets: { weekday: number; hour: number; posts: number; avgInteractions: number }[] }

function BestTimesCard({ data }: { data: BestTimes }) {
  return (
    <GlassCard>
      <CardTitle description="Estimated from your own published posts only. Not a guarantee, and never based on other people's data.">Best times to post</CardTitle>
      {data.buckets.length === 0 ? (
        <p className="text-sm text-fog">Not enough history yet ({data.sample} of {data.needed} published posts with metrics). Keep posting and this fills in.</p>
      ) : (
        <ol className="space-y-1.5 text-sm">
          {data.buckets.map((b) => (
            <li key={`${b.weekday}-${b.hour}`} className="flex justify-between rounded-lg bg-black/20 px-3 py-2">
              <span className="text-mist">{DAYS[b.weekday - 1]} around {String(b.hour).padStart(2, "0")}:00</span>
              <span className="text-xs text-stone">{b.avgInteractions} avg interactions · {b.posts} posts</span>
            </li>
          ))}
        </ol>
      )}
    </GlassCard>
  );
}

export function Planning(props: { accounts: PlanAccount[]; slots: Slot[]; feeds: Feed[]; rules: Rule[]; best: BestTimes; timezone: string; canEdit: boolean; canAdmin: boolean }) {
  return (
    <div className="space-y-4">
      <SlotsCard accounts={props.accounts} slots={props.slots} timezone={props.timezone} canEdit={props.canEdit} />
      <BestTimesCard data={props.best} />
      <FeedsCard accounts={props.accounts} feeds={props.feeds} canAdmin={props.canAdmin} />
      <CsvCard accounts={props.accounts} canEdit={props.canEdit} />
      <RecycleCard accounts={props.accounts} rules={props.rules} canAdmin={props.canAdmin} />
    </div>
  );
}
