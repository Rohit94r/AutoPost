"use client";

import { CalendarPlus, ChevronRight, Loader2, Sparkles } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { CardTitle, GlassCard } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api-client";
import { FOCUS_PLATFORMS, PLATFORM_META, type Platform } from "@/lib/platforms";
import { cn } from "@/lib/utils";

interface Planned {
  id: string;
  title: string;
  format: string;
  scheduledAt: string;
  campaign: string | null;
  craft: { playbook?: string | null } | null;
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
const nextMonday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  const day = d.getDay();
  d.setDate(d.getDate() + ((8 - day) % 7 || 7));
  return iso(d);
};

export function PlanWeek() {
  const [weekStart, setWeekStart] = useState(nextMonday);
  const [platform, setPlatform] = useState<Platform>("instagram");
  const [posts, setPosts] = useState("5");
  const [theme, setTheme] = useState("");
  const [replace, setReplace] = useState(false);
  const [busy, setBusy] = useState(false);
  const [planned, setPlanned] = useState<Planned[]>([]);

  const fetchPlanned = useCallback(async (): Promise<Planned[] | null> => {
    try {
      const res = await api<{ items: Planned[] }>(`/plan/week?from=${weekStart}&to=${iso(addDays(weekStart, 7))}`);
      return res.items;
    } catch {
      return null; /* the panel is optional; the calendar still works */
    }
  }, [weekStart]);

  useEffect(() => {
    let alive = true;
    fetchPlanned().then((items) => {
      if (alive && items) setPlanned(items);
    });
    return () => {
      alive = false;
    };
  }, [fetchPlanned]);

  async function build() {
    setBusy(true);
    try {
      const res = await api<{ created: Planned[] }>("/plan/week", {
        method: "POST",
        json: { weekStart, platforms: [platform], postsPerWeek: Number(posts), theme: theme || null, replace },
      });
      setPlanned(res.created);
      toast.success(`${res.created.length} draft(s) planned. Open one to write it.`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <GlassCard className="mb-4">
      <CardTitle
        icon={<CalendarPlus />}
        description="Decide what the week is for. Each slot becomes a draft with its format, job and playbook attached — the words are still yours."
        action={
          <span className="hidden rounded-lg border border-white/10 px-2 py-1 text-[11px] text-zinc-400 sm:inline">
            {PLATFORM_META[platform].label}
          </span>
        }
      >
        Plan the week
      </CardTitle>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Week of">
          <Input type="date" value={weekStart} onChange={(e) => setWeekStart(e.target.value)} />
        </Field>
        <Field label="Platform">
          <Select value={platform} onChange={(e) => setPlatform(e.target.value as Platform)}>
            {FOCUS_PLATFORMS.filter((p) => p !== "webhook").map((p) => (
              <option key={p} value={p}>
                {PLATFORM_META[p].label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Posts">
          <Select value={posts} onChange={(e) => setPosts(e.target.value)}>
            {[3, 4, 5, 6, 7].map((n) => (
              <option key={n} value={n}>
                {n} posts
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Theme (optional)">
          <Input value={theme} onChange={(e) => setTheme(e.target.value)} placeholder="Launching the template pack" />
        </Field>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button onClick={build} disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : <Sparkles />} Build {posts}-post week
        </Button>
        <label className="inline-flex items-center gap-2 text-xs text-zinc-400">
          <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} className="size-4 accent-white" />
          Replace existing planned drafts that week
        </label>
      </div>
      {planned.length > 0 && (
        <ul className="mt-4 divide-y divide-white/6 border-t border-white/6">
          {planned.map((p) => (
            <li key={p.id} className="flex items-center gap-3 py-2 text-sm">
              <span className="w-20 shrink-0 font-mono text-[11px] tabular-nums text-zinc-500">
                {new Date(p.scheduledAt).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}
              </span>
              <span className="min-w-0 flex-1 truncate text-zinc-200">{p.title}</span>
              <span className="hidden rounded bg-white/6 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-zinc-400 sm:inline">{p.format}</span>
              {p.craft?.playbook && <span className="hidden text-[11px] text-zinc-500 md:inline">/{p.craft.playbook}</span>}
              <Link href={`/compose?id=${p.id}`} className={cn("inline-flex items-center gap-0.5 text-xs text-zinc-400 hover:text-white")}>
                Open <ChevronRight className="size-3" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </GlassCard>
  );
}

function addDays(day: string, days: number) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}
