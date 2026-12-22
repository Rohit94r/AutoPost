import React from "react";
import { MailLogo, PlatformIcon } from "@/components/ui/platform";
import type { Platform } from "@/lib/platforms";
import { cn } from "@/lib/utils";

const TILE_STYLE: Record<Platform, string> = {
  linkedin: "bg-[#0A66C2] text-white",
  instagram: "bg-gradient-to-tr from-[#f09433] via-[#dc2743] to-[#bc1888] text-white",
  x: "bg-[#0a0a0a] text-white ring-1 ring-white/20",
  facebook: "bg-[#1877F2] text-white",
  threads: "bg-[#101010] text-white ring-1 ring-white/20",
  youtube: "bg-[#FF0033] text-white",
  tiktok: "bg-[#010101] text-[#25F4EE] ring-1 ring-white/20",
  pinterest: "bg-[#E60023] text-white",
  reddit: "bg-[#FF4500] text-white",
  bluesky: "bg-[#0085FF] text-white",
  mastodon: "bg-[#6364FF] text-white",
  telegram: "bg-[#26A5E4] text-white",
  discord: "bg-[#5865F2] text-white",
  wordpress: "bg-[#21759B] text-white",
  webhook: "bg-emerald-600 text-white",
};

export function ColorPlatformTile({
  platform,
  className,
  iconClassName,
}: {
  platform: Platform;
  className?: string;
  iconClassName?: string;
}) {
  return (
    <span
      className={cn(
        "inline-grid shrink-0 place-items-center rounded-[0.24em] shadow-[0_2px_8px_rgb(0_0_0/0.35)]",
        TILE_STYLE[platform],
        className ?? "size-8",
      )}
    >
      <PlatformIcon platform={platform} className={iconClassName ?? "size-[58%]"} />
    </span>
  );
}

/** Same tile for Gmail, which answers email rather than being a publishing platform. */
export function GmailTile({ className, iconClassName }: { className?: string; iconClassName?: string }) {
  return (
    <span className={cn("inline-grid shrink-0 place-items-center rounded-[0.24em] bg-white shadow-[0_2px_8px_rgb(0_0_0/0.35)]", className ?? "size-8")}>
      <MailLogo title="Gmail" className={iconClassName ?? "size-[78%]"} />
    </span>
  );
}
