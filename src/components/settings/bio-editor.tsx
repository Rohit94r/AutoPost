"use client";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { GlassCard } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api-client";

interface Page { slug: string; title: string; bio: string; links: { label: string; url: string }[]; published: boolean }

export function BioEditor({ initial, origin, canEdit }: { initial: Page | null; origin: string; canEdit: boolean }) {
  const [p, setP] = useState<Page>(initial ?? { slug: "", title: "", bio: "", links: [{ label: "", url: "" }], published: false });
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Page>(k: K, v: Page[K]) => setP((x) => ({ ...x, [k]: v }));
  async function save(published = p.published) {
    setBusy(true);
    try {
      await api("/bio", { method: "PUT", json: { ...p, published, links: p.links.filter((l) => l.label.trim() && l.url.trim()) } });
      set("published", published);
      toast.success(published ? "Saved and live" : "Saved as a draft");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <GlassCard className="max-w-2xl space-y-4">
      <Field label="Page name" htmlFor="b-slug" hint={`${origin}/u/${p.slug || "your-name"}`}>
        <Input id="b-slug" value={p.slug} disabled={!canEdit} onChange={(e) => set("slug", e.target.value.toLowerCase())} placeholder="acme" />
      </Field>
      <Field label="Title" htmlFor="b-title"><Input id="b-title" value={p.title} disabled={!canEdit} maxLength={80} onChange={(e) => set("title", e.target.value)} /></Field>
      <Field label="Short bio" htmlFor="b-bio"><Textarea id="b-bio" value={p.bio} disabled={!canEdit} maxLength={300} rows={3} onChange={(e) => set("bio", e.target.value)} /></Field>
      <div className="space-y-2">
        <p className="text-sm font-medium text-mist">Links</p>
        {p.links.map((l, i) => (
          <div key={i} className="flex gap-2">
            <Input aria-label={`Link ${i + 1} label`} placeholder="Label" value={l.label} disabled={!canEdit} onChange={(e) => set("links", p.links.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
            <Input aria-label={`Link ${i + 1} URL`} placeholder="https://…" value={l.url} disabled={!canEdit} onChange={(e) => set("links", p.links.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} />
            {canEdit && <Button variant="ghost" size="icon" aria-label="Remove link" onClick={() => set("links", p.links.filter((_, j) => j !== i))}><Trash2 /></Button>}
          </div>
        ))}
        {canEdit && p.links.length < 20 && <Button variant="glass" size="sm" onClick={() => set("links", [...p.links, { label: "", url: "" }])}><Plus /> Add link</Button>}
      </div>
      {canEdit ? (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => save(true)} loading={busy}>{p.published ? "Save" : "Publish"}</Button>
          {p.published && <Button variant="outline" onClick={() => save(false)} disabled={busy}>Unpublish</Button>}
          {p.published && p.slug && <a className="self-center text-sm text-moss underline" href={`/u/${p.slug}`} target="_blank" rel="noreferrer">View page</a>}
        </div>
      ) : (
        <p className="text-sm text-fog">Only workspace admins can edit this page.</p>
      )}
    </GlassCard>
  );
}
