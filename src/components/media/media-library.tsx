"use client";
import { Crop, Film, Folder, Search, Tag, Trash2, Upload } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, TagInput } from "@/components/ui/field";
import { EmptyState, GlassCard, Spinner } from "@/components/ui/misc";
import { Dialog } from "@/components/ui/overlay";
import { api, errorMessage } from "@/lib/api-client";
import { uploadFile } from "@/lib/upload";
import { cn, formatBytes } from "@/lib/utils";

interface Media {
  id: string;
  kind: "image" | "video";
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  originalFilename: string;
  altText: string | null;
  folder: string | null;
  tags: string[];
  url: string;
  thumbnailUrl: string | null;
}

/** Platform-friendly crops. Ratios are width / height. */
export const CROPS = [
  { id: "1:1", label: "Square 1:1", note: "Instagram, LinkedIn, X", ratio: 1 },
  { id: "4:5", label: "Portrait 4:5", note: "Instagram feed (tallest allowed)", ratio: 4 / 5 },
  { id: "1.91:1", label: "Landscape 1.91:1", note: "Link cards, LinkedIn, Instagram (widest allowed)", ratio: 1.91 },
  { id: "16:9", label: "Wide 16:9", note: "X, YouTube thumbnails", ratio: 16 / 9 },
] as const;

/** Largest centred rectangle of the given ratio inside w×h, shifted by a 0..1 focus point. Pure. */
export function cropRect(w: number, h: number, ratio: number, fx = 0.5, fy = 0.5) {
  let cw = w;
  let ch = w / ratio;
  if (ch > h) {
    ch = h;
    cw = h * ratio;
  }
  return { x: Math.round((w - cw) * fx), y: Math.round((h - ch) * fy), w: Math.round(cw), h: Math.round(ch) };
}

function CropDialog({ media, onClose, onDone }: { media: Media; onClose: () => void; onDone: () => void }) {
  const [ratio, setRatio] = useState<(typeof CROPS)[number]>(CROPS[0]);
  const [fx, setFx] = useState(0.5);
  const [fy, setFy] = useState(0.5);
  const [busy, setBusy] = useState(false);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const i = new Image();
    i.onload = () => setImg(i);
    i.src = media.url;
  }, [media.url]);

  const rect = img ? cropRect(img.naturalWidth, img.naturalHeight, ratio.ratio, fx, fy) : null;

  useEffect(() => {
    if (!img || !rect || !canvas.current) return;
    const c = canvas.current;
    const scale = Math.min(1, 480 / rect.w);
    c.width = Math.round(rect.w * scale);
    c.height = Math.round(rect.h * scale);
    c.getContext("2d")?.drawImage(img, rect.x, rect.y, rect.w, rect.h, 0, 0, c.width, c.height);
  }, [img, rect]);

  async function save() {
    if (!img || !rect) return;
    setBusy(true);
    try {
      const out = document.createElement("canvas");
      out.width = rect.w;
      out.height = rect.h;
      out.getContext("2d")!.drawImage(img, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h);
      const type = media.mimeType === "image/png" ? "image/png" : "image/jpeg";
      const blob = await new Promise<Blob | null>((r) => out.toBlob(r, type, 0.92));
      if (!blob) throw new Error("Couldn't create the cropped image.");
      const base = media.originalFilename.replace(/\.[^.]+$/, "");
      const file = new File([blob], `${base}-${ratio.id.replace(":", "x")}.${type === "image/png" ? "png" : "jpg"}`, { type });
      const r = await uploadFile<{ media: Media }>(file, "media", { altText: media.altText ?? undefined });
      if (media.folder || media.tags.length) await api(`/media/${r.media.id}`, { method: "PATCH", json: { folder: media.folder, tags: media.tags } });
      toast.success("Saved as a new image. The original is untouched.");
      onDone();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Crop for a platform"
      description="Creates a new image; your original stays in the library."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={save} loading={busy} disabled={!img}>Save crop</Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Aspect ratio">
          {CROPS.map((c) => (
            <button key={c.id} type="button" role="radio" aria-checked={ratio.id === c.id} onClick={() => setRatio(c)} className={cn("rounded-lg border px-3 py-1.5 text-sm", ratio.id === c.id ? "border-white/30 bg-white/15 text-white" : "border-white/10 text-fog")}>
              {c.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-stone">{ratio.note}</p>
        <div className="grid place-items-center rounded-xl bg-black/30 p-3">
          {img ? <canvas ref={canvas} className="max-h-72 max-w-full rounded" aria-label="Crop preview" /> : <Spinner className="size-6 text-moss" />}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Horizontal position" htmlFor="cx"><input id="cx" type="range" min={0} max={1} step={0.01} value={fx} onChange={(e) => setFx(Number(e.target.value))} className="w-full" /></Field>
          <Field label="Vertical position" htmlFor="cy"><input id="cy" type="range" min={0} max={1} step={0.01} value={fy} onChange={(e) => setFy(Number(e.target.value))} className="w-full" /></Field>
        </div>
      </div>
    </Dialog>
  );
}

export function MediaLibrary({ canEdit }: { canEdit: boolean }) {
  const [items, setItems] = useState<Media[] | null>(null);
  const [facets, setFacets] = useState<{ folders: string[]; tags: string[] }>({ folders: [], tags: [] });
  const [q, setQ] = useState("");
  const [folder, setFolder] = useState("");
  const [tag, setTag] = useState("");
  const [unused, setUnused] = useState(false);
  const [active, setActive] = useState<Media | null>(null);
  const [cropping, setCropping] = useState<Media | null>(null);
  const [uploading, setUploading] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const qs = new URLSearchParams({ facets: "1" });
    if (q.trim()) qs.set("q", q.trim());
    if (folder) qs.set("folder", folder);
    if (tag) qs.set("tag", tag);
    if (unused) qs.set("unused", "1");
    try {
      const r = await api<{ media: Media[]; facets: { folders: string[]; tags: string[] } }>(`/media?${qs}`);
      setItems(r.media);
      setFacets(r.facets);
      setActive((a) => r.media.find((m) => m.id === a?.id) ?? null);
    } catch (err) {
      toast.error(errorMessage(err));
      setItems([]);
    }
  }, [q, folder, tag, unused]);

  useEffect(() => {
    const t = setTimeout(() => void load(), q ? 250 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  async function upload(files: FileList) {
    setUploading(true);
    for (const f of Array.from(files)) {
      try {
        await uploadFile(f, "media", {});
      } catch (err) {
        toast.error(`${f.name}: ${errorMessage(err)}`);
      }
    }
    setUploading(false);
    await load();
  }

  async function save(m: Media, patch: Partial<Pick<Media, "altText" | "folder" | "tags">>) {
    try {
      await api(`/media/${m.id}`, { method: "PATCH", json: patch });
      await load();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function remove(m: Media) {
    if (!window.confirm(`Delete ${m.originalFilename}? This can't be undone.`)) return;
    try {
      await api(`/media/${m.id}`, { method: "DELETE" });
      toast.success("Deleted");
      setActive(null);
      await load();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end gap-2">
        <div className="relative min-w-52 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-stone" aria-hidden />
          <Input aria-label="Search media" className="pl-9" placeholder="Search file name or alt text" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Select aria-label="Folder" className="w-44" value={folder} onChange={(e) => setFolder(e.target.value)}>
          <option value="">All folders</option>
          <option value="__none">No folder</option>
          {facets.folders.map((f) => <option key={f}>{f}</option>)}
        </Select>
        <Select aria-label="Tag" className="w-40" value={tag} onChange={(e) => setTag(e.target.value)}>
          <option value="">All tags</option>
          {facets.tags.map((t) => <option key={t}>{t}</option>)}
        </Select>
        <button type="button" aria-pressed={unused} onClick={() => setUnused(!unused)} className={cn("h-10 rounded-xl border px-3 text-sm", unused ? "border-white/30 bg-white/15 text-white" : "border-white/10 text-fog")}>Unused only</button>
        {canEdit && (
          <>
            <Button onClick={() => input.current?.click()} loading={uploading}><Upload /> Upload</Button>
            <input ref={input} type="file" hidden multiple accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime" onChange={(e) => e.target.files && upload(e.target.files)} />
          </>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <GlassCard className="p-3">
          {items === null ? (
            <div className="grid place-items-center py-16"><Spinner className="size-6 text-moss" /></div>
          ) : items.length === 0 ? (
            <EmptyState icon={<Upload />} title="No media found" description="Upload photos or videos once, then reuse them in any post." />
          ) : (
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 xl:grid-cols-5">
              {items.map((m) => (
                <li key={m.id}>
                  <button type="button" onClick={() => setActive(m)} aria-pressed={active?.id === m.id} className={cn("relative block aspect-square w-full overflow-hidden rounded-lg bg-black/30 ring-2 transition", active?.id === m.id ? "ring-moss" : "ring-transparent hover:ring-white/30")}>
                    {m.kind === "image" ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={m.thumbnailUrl ?? m.url} alt={m.altText ?? m.originalFilename} className="size-full object-cover" loading="lazy" />
                    ) : (
                      <span className="grid size-full place-items-center text-fog"><Film className="size-6" /></span>
                    )}
                    {m.kind === "image" && !m.altText && <span className="absolute top-1 left-1 rounded bg-amber-400/90 px-1 text-[10px] font-medium text-black">no alt</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </GlassCard>

        {active ? (
          <GlassCard className="h-fit space-y-3" key={active.id}>
            <p className="truncate text-sm font-medium text-white">{active.originalFilename}</p>
            <p className="text-xs text-stone">{active.mimeType} · {formatBytes(active.sizeBytes)}{active.width ? ` · ${active.width}×${active.height}` : ""}</p>
            <Field label="Alt text" htmlFor="m-alt" hint="Describe the image for people using screen readers. Platforms that support it will use this.">
              <Input id="m-alt" defaultValue={active.altText ?? ""} disabled={!canEdit} maxLength={1000} onBlur={(e) => e.target.value !== (active.altText ?? "") && save(active, { altText: e.target.value })} />
            </Field>
            <Field label={<span className="inline-flex items-center gap-1"><Folder className="size-3.5" /> Folder</span>} htmlFor="m-folder">
              <Input id="m-folder" list="folders" defaultValue={active.folder ?? ""} disabled={!canEdit} maxLength={60} placeholder="e.g. Product launch" onBlur={(e) => e.target.value !== (active.folder ?? "") && save(active, { folder: e.target.value || null })} />
              <datalist id="folders">{facets.folders.map((f) => <option key={f} value={f} />)}</datalist>
            </Field>
            <Field label={<span className="inline-flex items-center gap-1"><Tag className="size-3.5" /> Tags</span>}>
              <TagInput value={active.tags} onChange={(t) => canEdit && save(active, { tags: t })} placeholder="Add a tag and press Enter" max={20} />
            </Field>
            {canEdit && (
              <div className="flex flex-wrap gap-2 pt-1">
                {active.kind === "image" && <Button variant="glass" size="sm" onClick={() => setCropping(active)}><Crop /> Crop for a platform</Button>}
                <Button variant="ghost" size="sm" onClick={() => remove(active)}><Trash2 /> Delete</Button>
              </div>
            )}
          </GlassCard>
        ) : (
          <GlassCard className="h-fit"><EmptyState title="Select a file" description="Edit its alt text, folder and tags, or crop it for a platform." /></GlassCard>
        )}
      </div>
      {cropping && <CropDialog media={cropping} onClose={() => setCropping(null)} onDone={() => { setCropping(null); void load(); }} />}
    </div>
  );
}
