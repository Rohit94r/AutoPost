"use client";
import { Bookmark, Heart, MessageCircle, Repeat2, Send, Share, ThumbsUp } from "lucide-react";
import { useState } from "react";
import { PlatformIcon } from "@/components/ui/platform";
import { resolveIgFormat, splitThread, type Platform, type VariantOptions } from "@/lib/platforms";
import { cn } from "@/lib/utils";
import type { MediaItem } from "./types";

/** Approximate visual previews. Platforms render differently; these are guides, not pixel-perfect replicas. */
export function PlatformPreview({ platform, text, media, name, handle, options = {} }: { platform: Platform; text: string; media: MediaItem[]; name: string; handle?: string | null; options?: VariantOptions }) {
  const [expanded, setExpanded] = useState(false);
  const fold = platform === "linkedin" ? 210 : platform === "instagram" ? 125 : Infinity;
  const shown = expanded || text.length <= fold ? text : `${text.slice(0, fold).trimEnd()}…`;
  const first = media[0];
  const firstComment = options.firstComment?.trim();
  const igFormat = platform === "instagram" ? resolveIgFormat(options.igFormat, media) : null;

  const body = (
    <p className="whitespace-pre-wrap break-words text-[13.5px] leading-relaxed text-mist">
      {renderTags(platform === "x" ? splitThread(shown)[0] ?? "" : shown)}
      {text.length > fold && !expanded && (
        <button type="button" className="ml-1 text-stone hover:underline" onClick={() => setExpanded(true)}>
          {platform === "instagram" ? "more" : "…see more"}
        </button>
      )}
    </p>
  );

  const mediaEl = first ? (
    <div className={cn("overflow-hidden bg-black/40", platform === "instagram" ? "aspect-[4/5]" : "rounded-xl", platform === "x" && "mt-2 border border-white/10")}>
      {first.kind === "image" ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={first.url} alt={first.altText ?? ""} className="size-full max-h-96 w-full object-cover" />
      ) : (
        <video src={first.url} className="max-h-96 w-full" controls muted />
      )}
    </div>
  ) : platform === "instagram" ? (
    <div className="grid aspect-[4/5] place-items-center bg-black/30 text-xs text-stone">Instagram needs an image or video</div>
  ) : null;

  const avatar = (
    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-linear-to-br from-sun/70 to-moss-strong/70 text-xs font-bold text-ink">{name.slice(0, 1).toUpperCase()}</span>
  );

  const commentLine = firstComment ? (
    <p className="mt-2 border-t border-white/8 pt-2 text-xs text-fog">
      <span className="mr-1.5 font-semibold text-white">{handle ?? name}</span>
      {renderTags(firstComment)}
      <span className="ml-1.5 text-[10px] uppercase tracking-wide text-stone">first comment</span>
    </p>
  ) : null;

  if (platform === "instagram") {
    if (igFormat === "story") {
      return (
        <div className="mx-auto w-56 overflow-hidden rounded-2xl border border-white/10 bg-black/60">
          <div className="relative aspect-[9/16]">
            {first ? (
              first.kind === "image" ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={first.url} alt={first.altText ?? ""} className="size-full object-cover" />
              ) : (
                <video src={first.url} className="size-full object-cover" muted />
              )
            ) : (
              <div className="grid size-full place-items-center text-xs text-stone">A Story needs a photo or video</div>
            )}
            <div className="absolute inset-x-0 top-0 flex items-center gap-2 bg-linear-to-b from-black/60 to-transparent p-2.5">
              <span className="h-0.5 flex-1 rounded bg-white/80" />
            </div>
            <span className="absolute left-2.5 top-4 text-xs font-semibold text-white">{handle ?? name}</span>
          </div>
          <p className="px-3 py-2 text-[11px] text-stone">Stories show the photo or video only, no caption.</p>
        </div>
      );
    }
    return (
      <div className="overflow-hidden rounded-2xl border border-white/10 bg-black/40">
        <div className="flex items-center gap-2.5 px-3 py-2.5">
          {avatar}
          <span className="text-sm font-semibold text-white">{handle ?? name}</span>
          <span className="ml-auto text-[10px] uppercase tracking-wide text-stone">{igFormat === "carousel" ? `Carousel · ${media.length}` : igFormat === "reel" ? "Reel" : "Post"}</span>
          <PlatformIcon platform="instagram" className="text-fog" />
        </div>
        {mediaEl}
        {igFormat === "carousel" && (
          <div className="flex justify-center gap-1 pt-2" aria-hidden>
            {media.slice(0, 10).map((m, i) => (
              <span key={m.id} className={cn("size-1.5 rounded-full", i === 0 ? "bg-sky-400" : "bg-white/30")} />
            ))}
          </div>
        )}
        <div className="flex gap-4 px-3 pt-3 text-white">
          <Heart className="size-5" />
          <MessageCircle className="size-5" />
          <Send className="size-5" />
          <Bookmark className="ml-auto size-5" />
        </div>
        <div className="px-3 pb-3 pt-2">
          <span className="mr-1.5 text-sm font-semibold text-white">{handle ?? name}</span>
          {body}
          {commentLine}
        </div>
      </div>
    );
  }
  if (platform === "x") {
    const posts = [...splitThread(text), ...(firstComment ? [firstComment] : [])];
    return (
      <div className="rounded-2xl border border-white/10 bg-black/40 p-4">
        {posts.map((p, i) => (
          <div key={i} className="flex gap-3">
            <div className="flex flex-col items-center">
              {avatar}
              {i < posts.length - 1 && <span className="my-1 w-0.5 flex-1 bg-white/15" />}
            </div>
            <div className={cn("min-w-0 flex-1", i < posts.length - 1 && "pb-4")}>
              <p className="text-sm">
                <span className="font-semibold text-white">{name}</span> <span className="text-stone">@{handle ?? "you"} · now</span>
                {posts.length > 1 && <span className="ml-2 text-[10px] text-stone">{i + 1}/{posts.length}</span>}
              </p>
              {i === 0 ? body : <p className="whitespace-pre-wrap break-words text-[13.5px] leading-relaxed text-mist">{renderTags(p)}</p>}
              {i === 0 && mediaEl}
              {i === posts.length - 1 && (
                <div className="mt-3 flex justify-between pr-6 text-stone">
                  <MessageCircle className="size-4" />
                  <Repeat2 className="size-4" />
                  <Heart className="size-4" />
                  <Share className="size-4" />
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="rounded-2xl border border-white/10 bg-black/40">
      <div className="flex items-center gap-2.5 p-4 pb-2">
        {avatar}
        <div>
          <p className="text-sm font-semibold text-white">{name}</p>
          <p className="text-xs text-stone">Now · 🌐</p>
        </div>
      </div>
      <div className="px-4 pb-3">{body}</div>
      {mediaEl && <div className="relative px-0">{mediaEl}{media.length > 1 && <span className="absolute right-2 top-2 rounded-full bg-black/70 px-2 py-0.5 text-[11px] text-white">+{media.length - 1} more</span>}</div>}
      <div className="flex justify-around border-t border-white/8 py-2 text-xs text-fog">
        <span className="inline-flex items-center gap-1.5">
          <ThumbsUp className="size-4" /> Like
        </span>
        <span className="inline-flex items-center gap-1.5">
          <MessageCircle className="size-4" /> Comment
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Repeat2 className="size-4" /> Repost
        </span>
      </div>
      {commentLine && <div className="px-4 pb-3">{commentLine}</div>}
    </div>
  );
}

function renderTags(text: string) {
  return text.split(/(#[\p{L}\p{N}_]+|https?:\/\/\S+)/gu).map((part, i) =>
    /^(#|https?:)/.test(part) ? (
      <span key={i} className="text-sky-300">
        {part}
      </span>
    ) : (
      part
    ),
  );
}
