"use client";

import React from "react";
import { motion } from "motion/react";
import { ColorPlatformTile } from "@/components/marketing/ColorPlatformTile";
import { MailLogo } from "@/components/ui/platform";
import { PLATFORM_META, VISIBLE_PLATFORMS } from "@/lib/platforms";

export function PlatformsSection() {
  return (
    <section id="platforms" className="scroll-mt-14 border-t border-border/60 bg-site">
      <div className="mx-auto max-w-(--site-width) px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <p className="font-mono text-xs tracking-wider text-muted-foreground uppercase">Every destination</p>
          <h2 className="mt-2 font-display text-3xl leading-[1.08] font-[420] tracking-[-0.02em] text-balance sm:text-5xl">
            Built for all your channels
          </h2>
          <p className="mt-3 text-pretty text-muted-foreground sm:text-base">
            Connect LinkedIn, X, Instagram, your website, and Gmail today — plus a growing ecosystem of social, video, and community networks.
          </p>
        </div>

        <div className="mt-8 grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-5">
          {VISIBLE_PLATFORMS.map((platform, idx) => {
            const meta = PLATFORM_META[platform];
            return (
              <motion.div
                key={platform}
                initial={{ opacity: 0, y: 8 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.25, delay: Math.min(idx * 0.025, 0.3) }}
                whileHover={{ y: -2 }}
                className="flex items-center gap-3 rounded-xl border border-border bg-card px-3 py-2.5 transition-colors hover:border-white/20"
              >
                <ColorPlatformTile platform={platform} className="size-8 rounded-lg" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">{meta.label}</p>
                  <p className="truncate font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                    {meta.group}
                  </p>
                </div>
              </motion.div>
            );
          })}
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.25 }}
            whileHover={{ y: -2 }}
            className="flex items-center gap-3 rounded-xl border border-border bg-card px-3 py-2.5 transition-colors hover:border-white/20"
          >
            <span className="inline-grid size-8 shrink-0 place-items-center rounded-lg bg-white shadow-[0_2px_8px_rgb(0_0_0/0.35)]">
              <MailLogo className="size-6" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-foreground">Email (Gmail)</p>
              <p className="truncate font-mono text-[10px] uppercase tracking-wider text-muted-foreground">inbox</p>
            </div>
          </motion.div>
        </div>

        <div className="mx-auto mt-10 flex max-w-3xl flex-col items-center gap-4 rounded-2xl border border-border bg-card p-6 text-center sm:flex-row sm:text-left">
          <span className="grid size-14 shrink-0 place-items-center rounded-xl bg-white">
            <MailLogo className="size-10" />
          </span>
          <div>
            <h3 className="font-display text-xl font-[450]">Email auto-reply</h3>
            <p className="mt-1 text-sm text-pretty text-muted-foreground">
              Connect Gmail and let FLOWT answer customer emails in your brand voice. Set the tone, signature, business hours and a daily limit, then approve each reply or let it run. Newsletters, no-reply senders and automated mail are never answered.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
