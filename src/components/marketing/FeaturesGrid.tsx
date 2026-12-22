"use client";

import React from "react";
import { motion } from "motion/react";
import { Plus } from "lucide-react";

const FEATURES = [
  {
    eyebrow: "Multi-format",
    title: "One draft, shaped for each feed",
    lead: "Write your core idea once.",
    highlight: "FLOWT adapts length, hooks, hashtags, and media crops",
    tail: "for LinkedIn, X, Instagram, and your blog.",
  },
  {
    eyebrow: "Fact-checked AI",
    title: "Turn PDFs & docs into posts",
    lead: "Upload reports, certificates, or release notes.",
    highlight: "Extracted claims are checked against your source",
    tail: "so nothing is invented.",
  },
  {
    eyebrow: "Brand memory",
    title: "Sounds like you, not a template",
    lead: "Save your audience, tone, and sample posts once.",
    highlight: "Every draft and reply inherits your natural phrasing",
    tail: "automatically.",
  },
  {
    eyebrow: "Reliable queue",
    title: "Per-destination scheduling",
    lead: "Each channel runs as its own tracked job.",
    highlight: "If one network has a hiccup, the rest still ship",
    tail: "and you can retry only what failed.",
  },
  {
    eyebrow: "Unified inbox",
    title: "Replies & autopilot in one place",
    lead: "Read and answer comments and mentions across channels",
    highlight: "from a single queue, with draft-first AI suggestions.",
    tail: "",
  },
  {
    eyebrow: "Email auto-reply",
    title: "Customer emails answered in your voice",
    lead: "Connect Gmail and set tone, signature, hours and a daily limit.",
    highlight: "Approve each reply, or let it run on its own,",
    tail: "while newsletters and no-reply mail are skipped.",
  },
  {
    eyebrow: "Official APIs",
    title: "Encrypted tokens, zero passwords",
    lead: "Connect through official OAuth or signed webhooks.",
    highlight: "Tokens are encrypted with AES-256-GCM",
    tail: "on the server and never sent to browsers.",
  },
];

export function FeaturesGrid() {
  return (
    <section id="features" className="scroll-mt-14 border-t border-white/[0.08] bg-site">
      <div className="mx-auto max-w-(--site-width) px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <p className="font-mono text-xs tracking-wider text-muted-foreground uppercase">Workflow</p>
          <h2 className="mt-2 font-display text-3xl leading-[1.08] font-[420] tracking-[-0.02em] text-balance sm:text-5xl">
            Everything you need, nothing in the way
          </h2>
          <p className="mt-3 text-pretty text-muted-foreground sm:text-base">
            Built for daily publishing speed without sacrificing accuracy or control.
          </p>
        </div>

        <div className="mt-12 grid gap-x-10 gap-y-10 md:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feat, idx) => (
            <motion.div
              key={feat.title}
              initial={{ opacity: 0, y: 10 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.3, delay: idx * 0.04 }}
              className="relative flex flex-col pt-4"
            >
              <div className="mb-3 flex items-center gap-2 border-t border-white/[0.08] pt-4">
                <Plus className="size-3.5 text-amber-400/80" />
                <span className="font-mono text-[11px] tracking-wider text-muted-foreground uppercase">
                  {feat.eyebrow}
                </span>
              </div>
              <h3 className="text-base font-semibold tracking-tight text-foreground">{feat.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {feat.lead}{" "}
                <mark className="rounded-[3px] bg-amber-500/20 px-1 py-0.5 text-amber-100">
                  {feat.highlight}
                </mark>
                {feat.tail ? ` ${feat.tail}` : ""}
              </p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}
