"use client";

import React from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { ArrowRight } from "lucide-react";
import { ColorPlatformTile, GmailTile } from "@/components/marketing/ColorPlatformTile";

const CYCLE_PLATFORMS = [
  { id: "linkedin" as const, name: "LinkedIn", phrase: "sound native on" },
  { id: "x" as const, name: "X", phrase: "ship threads to" },
  { id: "instagram" as const, name: "Instagram", phrase: "publish reels to" },
  { id: "gmail" as const, name: "Gmail", phrase: "auto-reply in" },
];

export function Hero() {
  return (
    <div className="flex flex-col items-center text-center">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.2, 0, 0, 1] }}
        className="mb-5 inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-muted-foreground"
      >
        <span className="inline-block size-1.5 rounded-full bg-emerald-400" />
        <span>Live: LinkedIn, X, Instagram, your website &amp; Gmail auto-reply. More coming soon</span>
      </motion.div>

      <motion.h1
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.05, ease: [0.2, 0, 0, 1] }}
        className="font-display text-[2.25rem] leading-[1.06] font-[450] tracking-[-0.03em] text-balance sm:text-5xl lg:text-[3.75rem] xl:text-[4.25rem]"
      >
        Write your idea once,{" "}
        <span className="sr-only">sound native on LinkedIn, X and Instagram, and auto-reply in Gmail</span>
        <span aria-hidden="true" className="grid">
          {CYCLE_PLATFORMS.map((p, idx) => (
            <span
              key={p.id}
              className="col-start-1 row-start-1 animate-saving-cycle"
              style={{ ["--cycle" as string]: idx, opacity: idx === 0 ? undefined : 0 }}
            >
              <span className="block whitespace-nowrap md:inline">
                <span className="text-highlight italic">{p.phrase}</span>
              </span>{" "}
              <span className="inline-flex items-center gap-2 whitespace-nowrap">
                {p.id === "gmail" ? (
                  <GmailTile className="size-[0.76em] rounded-[0.2em] align-middle" />
                ) : (
                  <ColorPlatformTile
                    platform={p.id}
                    className="size-[0.76em] rounded-[0.2em] align-middle"
                    iconClassName="size-[58%]"
                  />
                )}
                <span>{p.name}</span>
              </span>
            </span>
          ))}
        </span>
      </motion.h1>

      <motion.p
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.12, ease: [0.2, 0, 0, 1] }}
        className="mt-5 max-w-md text-base leading-7 text-balance text-muted-foreground sm:max-w-2xl sm:text-lg"
      >
        Turn rough notes and documents into accurate, human-sounding posts for LinkedIn, X, Instagram, and your website. Review, schedule, and publish through official APIs, then let FLOWT answer your customer emails in Gmail, in your voice.
      </motion.p>

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.18, ease: [0.2, 0, 0, 1] }}
        className="mt-7 flex flex-wrap items-center justify-center gap-3"
      >
        <motion.div whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.96 }}>
          <Link
            href="/sign-up"
            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-medium whitespace-nowrap text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Get started free
            <ArrowRight className="size-4" />
          </Link>
        </motion.div>
        <motion.div whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.96 }}>
          <Link
            href="/features"
            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-border bg-card px-5 text-sm font-medium whitespace-nowrap text-foreground transition-colors hover:bg-muted"
          >
            Explore features
          </Link>
        </motion.div>
      </motion.div>
    </div>
  );
}
