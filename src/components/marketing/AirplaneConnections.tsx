"use client";

import React from "react";
import { motion } from "motion/react";
import { Check } from "lucide-react";
import { LogoMark } from "@/components/brand";
import { ColorPlatformTile, GmailTile } from "@/components/marketing/ColorPlatformTile";
import type { Platform } from "@/lib/platforms";

interface RouteDest {
  id: Platform | "gmail";
  label: string;
  tag: string;
  path: string;
  delay: number;
  color: string;
}

const ROUTES: RouteDest[] = [
  {
    id: "linkedin",
    label: "LinkedIn",
    tag: "Post & Carousel",
    path: "M 92 140 C 175 140, 215 24, 368 24",
    delay: 0,
    color: "#0A66C2",
  },
  {
    id: "x",
    label: "X",
    tag: "Thread",
    path: "M 92 140 C 185 140, 235 82, 368 82",
    delay: 0.55,
    color: "#e5e5e5",
  },
  {
    id: "instagram",
    label: "Instagram",
    tag: "Reel & Photo",
    path: "M 92 140 C 185 140, 235 140, 368 140",
    delay: 1.1,
    color: "#dc2743",
  },
  {
    id: "wordpress",
    label: "Website",
    tag: "WordPress / Web",
    path: "M 92 140 C 185 140, 235 198, 368 198",
    delay: 1.65,
    color: "#21759B",
  },
  {
    id: "gmail",
    label: "Gmail",
    tag: "Auto-reply",
    path: "M 92 140 C 175 140, 215 256, 368 256",
    delay: 2.2,
    color: "#EA4335",
  },
];

export function AirplaneConnections({ compact = false }: { compact?: boolean }) {
  return (
    <div className={compact ? "w-full" : "w-full"}>
      <div className="relative mx-auto flex w-full items-center justify-between gap-2 sm:gap-4">
        {/* Left: FLOWT Hub */}
        <div className="relative z-10 flex shrink-0 flex-col items-center">
          <motion.div
            animate={{ scale: [1, 1.04, 1] }}
            transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
            className="relative grid size-14 place-items-center rounded-2xl border border-white/15 bg-zinc-900 text-white shadow-[0_0_0_1px_rgba(255,255,255,0.06),0_12px_32px_-8px_rgba(0,0,0,0.8)] sm:size-16"
          >
            <span className="absolute inset-0 -z-10 animate-ping rounded-2xl bg-white/10 [animation-duration:3s]" />
            <LogoMark className="size-7 text-white" />
          </motion.div>
          <span className="mt-2 font-mono text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
            FLOWT
          </span>
        </div>

        {/* Center: Multiple animated SVG lines + flying paper airplanes */}
        <div className="relative min-w-0 flex-1">
          <svg
            viewBox="80 0 300 280"
            className="h-[290px] w-full overflow-visible sm:h-[298px]"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {ROUTES.map((route) => (
              <g key={route.id}>
                {/* Subtle base dashed flight path */}
                <path
                  d={route.path}
                  fill="none"
                  stroke="currentColor"
                  strokeOpacity="0.16"
                  strokeWidth="1.5"
                  strokeDasharray="4 4"
                />
                {/* Glowing animated pulse line */}
                <motion.path
                  d={route.path}
                  fill="none"
                  stroke={route.color}
                  strokeOpacity="0.75"
                  strokeWidth="2"
                  strokeLinecap="round"
                  initial={{ pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: [0, 1, 1], opacity: [0, 1, 0] }}
                  transition={{
                    duration: 2.5,
                    repeat: Infinity,
                    repeatDelay: 1.3,
                    delay: route.delay,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                />
                {/* Flying paper airplane along path */}
                <g>
                  <animateMotion
                    dur="3.8s"
                    repeatCount="indefinite"
                    begin={`${route.delay}s`}
                    rotate="auto"
                    path={route.path}
                  />
                  <g transform="translate(-8, -8) rotate(32 8 8)">
                    <path d="M2 8.5 14.5 2.5 8 11Z" fill="#ffffff" />
                    <path d="M8 11 14.5 2.5 11.2 14.5Z" fill="#ffffff" fillOpacity="0.45" />
                  </g>
                </g>
              </g>
            ))}
          </svg>
        </div>

        {/* Right: Full-color destination logos */}
        <div className="relative z-10 flex shrink-0 flex-col gap-2.5 sm:gap-3">
          {ROUTES.map((route) => (
            <div
              key={route.id}
              className="flex items-center gap-2.5 rounded-xl border border-border bg-card px-2.5 py-2 sm:px-3"
            >
              {route.id === "gmail" ? <GmailTile className="size-8 rounded-lg" /> : <ColorPlatformTile platform={route.id} className="size-8 rounded-lg" />}
              <div className="hidden min-w-[92px] text-left sm:block">
                <p className="text-xs font-semibold leading-none text-foreground">{route.label}</p>
                <p className="mt-1 font-mono text-[10px] text-muted-foreground">{route.tag}</p>
              </div>
              <motion.span
                animate={{ opacity: [0.35, 1, 0.35] }}
                transition={{ duration: 2.5, repeat: Infinity, delay: route.delay + 1 }}
                className="grid size-4 shrink-0 place-items-center rounded-full bg-emerald-500/15 text-emerald-400"
              >
                <Check className="size-2.5 stroke-[2.5]" />
              </motion.span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
