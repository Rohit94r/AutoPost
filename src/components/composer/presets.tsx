"use client";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Select } from "@/components/ui/field";
import { api, errorMessage } from "@/lib/api-client";
import type { UtmParams } from "@/lib/utm";

export interface Preset {
  id: string;
  kind: "hashtags" | "utm";
  name: string;
  hashtags: string[];
  utm: UtmParams;
}

/** Apply or save workspace presets: hashtag sets and UTM link tags. */
export function PresetPicker({ kind, presets, onChange, onApply, current }: { kind: Preset["kind"]; presets: Preset[]; onChange: (p: Preset[]) => void; onApply: (p: Preset) => void; current: { hashtags?: string[]; link?: string } }) {
  const mine = presets.filter((p) => p.kind === kind);

  async function save() {
    const name = window.prompt(kind === "hashtags" ? "Name this hashtag set" : "Name this UTM preset");
    if (!name?.trim()) return;
    let body: object;
    if (kind === "hashtags") {
      if (!current.hashtags?.length) return toast.error("Add some hashtags first");
      body = { kind, name: name.trim(), hashtags: current.hashtags };
    } else {
      const source = window.prompt("utm_source (e.g. linkedin)", "");
      const campaign = window.prompt("utm_campaign (e.g. spring-launch)", "");
      const medium = window.prompt("utm_medium (e.g. social)", "social");
      const utm = Object.fromEntries(Object.entries({ source, medium, campaign }).filter(([, v]) => v && v.trim()).map(([k, v]) => [k, v!.trim()]));
      if (!Object.keys(utm).length) return;
      body = { kind, name: name.trim(), utm };
    }
    try {
      const r = await api<{ preset: Preset }>("/presets", { method: "POST", json: body });
      onChange([...presets.filter((p) => p.id !== r.preset.id), r.preset]);
      toast.success("Preset saved");
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function remove(id: string) {
    await api(`/presets/${id}`, { method: "DELETE" }).then(() => onChange(presets.filter((p) => p.id !== id))).catch((e) => toast.error(errorMessage(e)));
  }

  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
      {mine.length > 0 && (
        <Select aria-label={kind === "hashtags" ? "Insert hashtag set" : "Apply UTM preset"} className="h-8 w-44 text-xs" value="" onChange={(e) => { const p = mine.find((x) => x.id === e.target.value); if (p) onApply(p); }}>
          <option value="">{kind === "hashtags" ? "Hashtag sets…" : "UTM presets…"}</option>
          {mine.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
      )}
      <button type="button" className="text-stone underline-offset-2 hover:text-white hover:underline" onClick={save}>{kind === "hashtags" ? "Save as set" : "Save UTM preset"}</button>
      {mine.length > 0 && (
        <button type="button" aria-label="Delete the last preset" title="Delete the most recent preset" className="text-stone hover:text-red-300" onClick={() => remove(mine[mine.length - 1]!.id)}><Trash2 className="size-3.5" /></button>
      )}
    </div>
  );
}
