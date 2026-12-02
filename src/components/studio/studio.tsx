"use client";

import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Check,
  ClipboardCopy,
  Gauge,
  Loader2,
  RotateCcw,
  Sparkles,
  Wand2,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { CardTitle, GlassCard, Notice } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api-client";
import type { BeatSheet, CaptionLint, CraftSnapshot, DetectResult, HookResult, PlaybookMeta, ProfileScore } from "@/lib/craft";
import { CONTENT_FORMATS, type ContentFormat } from "@/lib/craft";
import { FOCUS_PLATFORMS, PLATFORM_META, type Platform } from "@/lib/platforms";
import { cn } from "@/lib/utils";

interface GenResult {
  playbookId: string;
  playbookTitle: string;
  platform: Platform;
  text: string;
  hashtags: string[];
  finalText: string;
  notes: string | null;
  craft: CraftSnapshot;
  issues: { level: string; code: string; message: string }[];
}

const SECTION_LABEL: Record<string, string> = {
  create: "Create",
  plan: "Plan",
  grow: "Grow",
  engage: "Engage",
  measure: "Measure",
};

const FORMAT_BY_PLAYBOOK: Record<string, ContentFormat> = {
  "ig-reel": "reel",
  "ig-carousel": "carousel",
  "ig-story": "story",
  "ig-caption": "post",
  "ig-human": "post",
  "ig-plan": "post",
  "ig-repurpose": "carousel",
  "ig-audit": "post",
  "ig-reply": "post",
  "ig-comment": "post",
  "ig-dm": "post",
  "ig-profile": "post",
  "ig-viral": "post",
};

const PLATFORM_OPTIONS = FOCUS_PLATFORMS.filter((p) => p !== "webhook");

export function Studio({ playbooks }: { playbooks: PlaybookMeta[] }) {
  const [selectedId, setSelectedId] = useState("ig-reel");
  const [platform, setPlatform] = useState<Platform>("instagram");
  const [format, setFormat] = useState<ContentFormat>("reel");
  const [brief, setBrief] = useState("");
  const [text, setText] = useState("");
  const [hashtags, setHashtags] = useState("");
  const [result, setResult] = useState<GenResult | null>(null);
  const [issues, setIssues] = useState<GenResult["issues"]>([]);
  const [busy, setBusy] = useState<"generate" | "check" | "save" | "humanize" | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);

  const selected = playbooks.find((p) => p.id === selectedId) ?? playbooks[0]!;
  const grouped = useMemo(() => {
    const out = new Map<string, PlaybookMeta[]>();
    for (const p of playbooks) out.set(p.section, [...(out.get(p.section) ?? []), p]);
    return [...out.entries()];
  }, [playbooks]);

  function choose(p: PlaybookMeta) {
    setSelectedId(p.id);
    setFormat(FORMAT_BY_PLAYBOOK[p.id] ?? "post");
    setResult(null);
    setIssues([]);
    setSavedId(null);
  }

  async function generate() {
    if (brief.trim().length < 3) return toast.error("Describe what the piece is about first.");
    setBusy("generate");
    setSavedId(null);
    try {
      const res = await api<GenResult>("/craft/generate", {
        method: "POST",
        json: { playbookId: selected.id, brief, platform, format },
      });
      setResult(res);
      setText(res.text);
      setHashtags(res.hashtags.join(" "));
      setIssues(res.issues);
      if (res.notes) toast.info(res.notes);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function recheck() {
    if (!text.trim()) return;
    setBusy("check");
    try {
      const res = await api<{ result: { detect: DetectResult; caption: CaptionLint; invisible: { name: string; count: number }[]; structures: { name: string; count: number }[] } }>("/craft", {
        method: "POST",
        json: { tool: "report", text: `${text}\n${hashtags}`, platform },
      });
      setResult((r) =>
        r
          ? { ...r, craft: { ...r.craft, detect: res.result.detect, caption: res.result.caption, notes: [...res.result.invisible.map((i) => `${i.count}× ${i.name}`), ...res.result.structures.map((s) => `structure: ${s.name}`)] } }
          : r,
      );
      toast.success("Checks re-run on the current text.");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function humanizeDraft() {
    if (!text.trim()) return;
    setBusy("humanize");
    try {
      const res = await api<{ result: { text: string; removed: number } }>("/craft", { method: "POST", json: { tool: "humanize", text } });
      setText(res.result.text);
      toast.success(res.result.removed ? `Removed ${res.result.removed} machine tell(s).` : "Nothing to clean.");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    if (!text.trim()) return;
    setBusy("save");
    try {
      const res = await api<{ content: { id: string } }>("/craft/save", {
        method: "POST",
        json: {
          contentId: savedId,
          playbookId: selected.id,
          platform,
          format,
          text,
          hashtags: hashtags.split(/[\s,]+/).map((t) => t.replace(/^#/, "")).filter(Boolean),
          brief,
        },
      });
      setSavedId(res.content.id);
      toast.success("Saved as a draft with its craft report.");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const craft = result?.craft;

  return (
    <div className="grid gap-4 lg:grid-cols-[250px_minmax(0,1fr)]">
      <aside className="space-y-4">
        <GlassCard className="p-3">
          <p className="mb-2 px-2 text-[11px] font-medium uppercase tracking-[0.16em] text-stone">Playbooks</p>
          <div className="space-y-3">
            {grouped.map(([section, items]) => (
              <div key={section}>
                <p className="px-2 pb-1 text-[10px] uppercase tracking-wider text-zinc-500">{SECTION_LABEL[section] ?? section}</p>
                <ul className="space-y-0.5">
                  {items.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        onClick={() => choose(p)}
                        className={cn(
                          "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] transition",
                          p.id === selectedId ? "bg-white/12 text-white" : "text-zinc-400 hover:bg-white/6 hover:text-white",
                        )}
                      >
                        <span className="flex-1 truncate">{p.title}</span>
                        {p.manual && <span className="rounded bg-amber-400/15 px-1 text-[9px] font-medium text-amber-300">manual</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </GlassCard>
        <GlassCard className="p-4 text-xs text-zinc-400">
          <p className="mb-1 font-medium text-zinc-200">{selected.command}</p>
          <p>{selected.description}</p>
          {selected.manual && (
            <p className="mt-2 text-amber-300/90">This one produces copy or a worksheet you paste yourself: the official API cannot read other accounts.</p>
          )}
        </GlassCard>
      </aside>

      <div className="min-w-0 space-y-4">
        <GlassCard>
          <CardTitle
            icon={<BookOpen />}
            description={selected.description}
            action={
              <span className="rounded-lg border border-white/10 px-2 py-1 text-[11px] text-zinc-400">
                {selected.manual ? "Worksheet" : "Generates a draft"}
              </span>
            }
          >
            {selected.title}
          </CardTitle>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Platform">
              <Select value={platform} onChange={(e) => setPlatform(e.target.value as Platform)}>
                {PLATFORM_OPTIONS.map((p) => (
                  <option key={p} value={p}>
                    {PLATFORM_META[p].label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Format">
              <Select value={format} onChange={(e) => setFormat(e.target.value as ContentFormat)}>
                {CONTENT_FORMATS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field className="mt-3" label="Brief" hint="Every fact in the draft comes from here. Names, numbers, the actual story.">
            <Textarea
              rows={4}
              value={brief}
              onChange={(e) => setBrief(e.target.value)}
              placeholder="What is this piece about? Who is it for? The one number or example that makes it real?"
            />
          </Field>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button onClick={generate} disabled={busy !== null}>
              {busy === "generate" ? <Loader2 className="animate-spin" /> : <Sparkles />}
              Generate with {selected.command}
            </Button>
            <Button variant="glass" onClick={humanizeDraft} disabled={busy !== null || !text.trim()}>
              {busy === "humanize" ? <Loader2 className="animate-spin" /> : <Wand2 />}
              Humanize
            </Button>
            <Button variant="ghost" onClick={recheck} disabled={busy !== null || !text.trim()}>
              {busy === "check" ? <Loader2 className="animate-spin" /> : <RotateCcw />}
              Re-check
            </Button>
          </div>
          {!result && (
            <Notice tone="info" className="mt-3">
              Drafting needs an AI key. The checks below are deterministic and run either way.
            </Notice>
          )}
        </GlassCard>

        {text && (
          <GlassCard>
            <CardTitle
              icon={<Gauge />}
              description="Edit freely. Save writes the draft and its craft report as one content item."
              action={
                <div className="flex gap-2">
                  <Button size="sm" variant="glass" onClick={() => navigator.clipboard.writeText(`${text}\n\n${hashtags}`).then(() => toast.success("Copied."))}>
                    <ClipboardCopy /> Copy
                  </Button>
                  <Button size="sm" onClick={save} disabled={busy !== null}>
                    {busy === "save" ? <Loader2 className="animate-spin" /> : <Check />} {savedId ? "Update draft" : "Save draft"}
                  </Button>
                </div>
              }
            >
              Draft
            </CardTitle>
            <Textarea rows={10} value={text} onChange={(e) => setText(e.target.value)} className="font-mono text-[13px]" />
            <Field className="mt-3" label="Hashtags" hint="Space or comma separated.">
              <Input value={hashtags} onChange={(e) => setHashtags(e.target.value)} placeholder="proposal freelancing templates" />
            </Field>
            {savedId && (
              <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
                <span className="text-emerald-300">Saved.</span>
                <Link className="inline-flex items-center gap-1 text-white underline decoration-white/30 underline-offset-4" href={`/compose?id=${savedId}`}>
                  Open in composer <ArrowRight className="size-3.5" />
                </Link>
              </div>
            )}
            {issues.length > 0 && (
              <ul className="mt-3 space-y-1.5">
                {issues.map((i, n) => (
                  <li key={`${i.code}-${n}`} className="flex items-start gap-2 text-xs text-amber-200">
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> {i.message}
                  </li>
                ))}
              </ul>
            )}
          </GlassCard>
        )}

        {craft && (
          <div className="grid gap-4 lg:grid-cols-2">
            <DetectCard detect={craft.detect ?? null} />
            <HookCard hook={craft.hook ?? null} />
            {craft.caption && <CaptionCard lint={craft.caption} />}
            {craft.beats && <BeatsCard beats={craft.beats} />}
            {craft.profile && <ProfileCard profile={craft.profile} />}
            {craft.notes && craft.notes.length > 0 && (
              <GlassCard className="lg:col-span-2">
                <CardTitle icon={<AlertTriangle />}>Notes</CardTitle>
                <ul className="space-y-1 text-sm text-zinc-300">
                  {craft.notes.map((n, i) => (
                    <li key={i}>· {n}</li>
                  ))}
                </ul>
              </GlassCard>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function ScoreBar({ score }: { score: number }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
      <div className={cn("h-full rounded-full", score >= 70 ? "bg-emerald-400" : score >= 50 ? "bg-amber-400" : "bg-red-400")} style={{ width: `${Math.max(4, Math.min(100, score))}%` }} />
    </div>
  );
}

function DetectCard({ detect }: { detect: DetectResult | null }) {
  if (!detect) return null;
  return (
    <GlassCard>
      <CardTitle icon={<Gauge />} description="Local heuristics, not a commercial detector." action={<span className={cn("text-xs font-semibold", detect.verdict === "PASS" ? "text-emerald-300" : detect.verdict === "REVIEW" ? "text-amber-300" : "text-red-300")}>{detect.verdict} · {Math.round(detect.score)}/100</span>}>
        AI-tell score
      </CardTitle>
      <ScoreBar score={detect.score} />
      <ul className="mt-3 space-y-2">
        {Object.entries(detect.checks).map(([name, check]) => (
          <li key={name}>
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <span className="font-medium text-zinc-300">{name}</span>
              <span className="tabular-nums text-zinc-500">{Math.round(check.score)}</span>
            </div>
            <p className="text-[11px] leading-relaxed text-zinc-500">{check.detail}</p>
          </li>
        ))}
      </ul>
    </GlassCard>
  );
}

function HookCard({ hook }: { hook: HookResult | null }) {
  if (!hook) return null;
  return (
    <GlassCard>
      <CardTitle icon={<Sparkles />} description="Five properties, not a view prediction." action={<span className={cn("text-xs font-semibold", hook.verdict === "STRONG" ? "text-emerald-300" : hook.verdict === "OK" ? "text-amber-300" : "text-red-300")}>{hook.verdict} · {Math.round(hook.score)}/100</span>}>
        Hook
      </CardTitle>
      <p className="mb-2 rounded-lg bg-black/30 px-3 py-2 text-sm text-zinc-200">“{hook.hook}”</p>
      <ScoreBar score={hook.score} />
      <ul className="mt-3 space-y-1.5">
        {Object.entries(hook.checks).map(([name, check]) => (
          <li key={name} className="flex items-start justify-between gap-2 text-xs">
            <div>
              <span className={cn("font-medium", name === hook.weakest ? "text-amber-300" : "text-zinc-300")}>{name}</span>
              <p className="text-[11px] text-zinc-500">{check.detail}</p>
            </div>
            <span className="tabular-nums text-zinc-500">{Math.round(check.score)}</span>
          </li>
        ))}
      </ul>
      {hook.flags.length > 0 && (
        <ul className="mt-2 space-y-1 border-t border-white/8 pt-2">
          {hook.flags.map((f) => (
            <li key={f} className="flex gap-1.5 text-[11px] text-red-300">
              <AlertTriangle className="mt-0.5 size-3 shrink-0" /> {f}
            </li>
          ))}
        </ul>
      )}
    </GlassCard>
  );
}

function CaptionCard({ lint }: { lint: CaptionLint }) {
  return (
    <GlassCard className="lg:col-span-2">
      <CardTitle icon={<Gauge />} description={`First ${lint.truncateAt} characters · ${lint.characters}/${lint.limit} total`} action={<span className={cn("text-xs font-semibold", lint.verdict === "READY" ? "text-emerald-300" : lint.verdict === "REVIEW" ? "text-amber-300" : "text-red-300")}>{lint.verdict}</span>}>
        Caption lint
      </CardTitle>
      <p className="mb-3 rounded-lg border border-dashed border-white/15 bg-black/30 px-3 py-2 text-sm text-zinc-200">
        {lint.visible}
        {lint.truncated && <span className="text-zinc-500">… more</span>}
      </p>
      <ul className="grid gap-1.5 sm:grid-cols-2">
        {lint.checks.map((c) => (
          <li key={c.check} className="flex items-start gap-2 text-xs">
            <span className={cn("mt-1 size-1.5 shrink-0 rounded-full", c.status === "PASS" ? "bg-emerald-400" : c.status === "WARN" ? "bg-amber-400" : "bg-red-400")} />
            <div>
              <span className="font-medium text-zinc-300">{c.check}</span>
              <p className="text-[11px] text-zinc-500">{c.detail}</p>
            </div>
          </li>
        ))}
      </ul>
    </GlassCard>
  );
}

function BeatsCard({ beats }: { beats: BeatSheet }) {
  return (
    <GlassCard className="lg:col-span-2">
      <CardTitle icon={<Gauge />} description={`${beats.totalSeconds.toFixed(1)}s at ${beats.wpm} wpm${beats.target ? ` · target ${beats.target}s` : ""}`}>
        Beat sheet
      </CardTitle>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="text-zinc-500">
            <tr>
              <th className="py-1 pr-2">#</th>
              <th className="py-1 pr-2">At</th>
              <th className="py-1 pr-2">Dur</th>
              <th className="py-1 pr-2">Line</th>
              <th className="py-1">Role</th>
            </tr>
          </thead>
          <tbody>
            {beats.beats.map((b) => (
              <tr key={b.n} className="border-t border-white/6 align-top">
                <td className="py-1.5 pr-2 tabular-nums text-zinc-500">{b.n}</td>
                <td className="py-1.5 pr-2 tabular-nums text-zinc-400">{b.start.toFixed(1)}s</td>
                <td className="py-1.5 pr-2 tabular-nums text-zinc-400">{b.dur.toFixed(1)}s</td>
                <td className="py-1.5 pr-2 text-zinc-200">{b.text}</td>
                <td className="py-1.5 text-zinc-500">
                  {b.label}
                  {b.flags.length > 0 && <span className="ml-1 text-amber-300">!</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {beats.notes.length > 0 && (
        <ul className="mt-3 space-y-1 border-t border-white/8 pt-2 text-[11px] text-zinc-400">
          {beats.notes.map((n) => (
            <li key={n}>· {n}</li>
          ))}
        </ul>
      )}
    </GlassCard>
  );
}

function ProfileCard({ profile }: { profile: ProfileScore }) {
  return (
    <GlassCard>
      <CardTitle icon={<Gauge />} description={`${profile.fixes.length} fix(es) in priority order`} action={<span className="text-xs font-semibold text-zinc-300">{profile.score}/{profile.total}</span>}>
        Profile score
      </CardTitle>
      <ScoreBar score={profile.score} />
      <ul className="mt-3 space-y-1.5">
        {profile.items.map((i) => (
          <li key={i.id} className="flex items-start gap-2 text-xs">
            <span className={cn("mt-1 size-1.5 shrink-0 rounded-full", i.status === "full" ? "bg-emerald-400" : i.status === "partial" ? "bg-amber-400" : "bg-red-400")} />
            <span className="flex-1 text-zinc-300">{i.label}</span>
            <span className="tabular-nums text-zinc-500">{i.earned}/{i.points}</span>
          </li>
        ))}
      </ul>
    </GlassCard>
  );
}
