"use client";
import { RefreshCw, Sparkles, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { GlassCard } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api-client";
import type { Platform } from "@/lib/platforms";
import { PLATFORM_META } from "@/lib/platforms";

export interface CaptionSuggestion {
  angle: string;
  idea: string;
  variants: { platform: Platform; text: string; hashtags: string[] }[];
}

/** "Suggest captions for me": three ready ideas the user can adopt with one click. */
export function CaptionSuggestions({
  platforms,
  mediaIds,
  aiBase,
  disabled,
  onUse,
}: {
  platforms: Platform[];
  mediaIds: string[];
  aiBase: () => Record<string, unknown>;
  disabled?: boolean;
  onUse: (s: CaptionSuggestion) => void;
}) {
  const [hint, setHint] = useState("");
  const [busy, setBusy] = useState(false);
  const [items, setItems] = useState<CaptionSuggestion[] | null>(null);

  async function run() {
    if (!platforms.length) return toast.error("Pick at least one platform first.");
    setBusy(true);
    try {
      const r = await api<{ suggestions: CaptionSuggestion[] }>("/ai/suggest-captions", { method: "POST", json: { ...aiBase(), platforms, mediaIds, hint: hint.trim() || undefined } });
      setItems(r.suggestions);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mb-4 rounded-xl border border-moss/30 bg-moss/5 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input aria-label="Optional hint for caption suggestions" className="min-w-48 flex-1" value={hint} maxLength={500} onChange={(e) => setHint(e.target.value)} placeholder="Optional: what is this post about? Leave empty and we'll suggest" />
        <Button onClick={run} loading={busy} disabled={disabled || busy}>
          {items ? <RefreshCw /> : <Sparkles />} {items ? "Regenerate" : "Suggest captions for me"}
        </Button>
        {items && (
          <button type="button" onClick={() => setItems(null)} aria-label="Close suggestions" className="text-stone hover:text-white">
            <X className="size-4" />
          </button>
        )}
      </div>
      {items && (
        <div className="mt-3 grid gap-3 lg:grid-cols-3" role="list" aria-live="polite">
          {items.map((s, i) => (
            <GlassCard key={`${s.angle}-${i}`} className="flex flex-col gap-2 p-3" role="listitem">
              <p className="text-xs font-semibold tracking-wide text-moss uppercase">{s.angle}</p>
              <p className="text-sm text-white">{s.idea}</p>
              <ul className="space-y-1.5 text-xs text-fog">
                {s.variants.map((v) => (
                  <li key={v.platform}>
                    <span className="font-medium text-mist">{PLATFORM_META[v.platform].label}:</span> <span className="line-clamp-3 whitespace-pre-line">{v.text}</span>
                  </li>
                ))}
              </ul>
              <Button size="sm" className="mt-auto self-start" onClick={() => onUse(s)}>
                Use this
              </Button>
            </GlassCard>
          ))}
        </div>
      )}
    </div>
  );
}
