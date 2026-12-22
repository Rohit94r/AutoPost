import React from "react";
import Link from "next/link";
import { ArrowRight, Bot, Mail, CheckCircle2, FileCheck2, Globe, Inbox, Layers, ShieldCheck } from "lucide-react";
import { Header } from "@/components/marketing/Header";
import { Footer } from "@/components/marketing/Footer";
import { CtaBanner } from "@/components/marketing/FaqAndCta";
import { AirplaneConnections } from "@/components/marketing/AirplaneConnections";
import { PlatformIcon } from "@/components/ui/platform";

export const metadata = { title: "Features" };

const FEATURE_GROUPS = [
  {
    icon: Layers,
    title: "One source of truth",
    text: "Create once, then shape every post for LinkedIn, X, Instagram, and your website without losing your original voice or facts.",
  },
  {
    icon: FileCheck2,
    title: "Document-to-post with fact checks",
    text: "Upload PDFs, reports, or release notes. FLOWT extracts claims and flags any number not present in your source.",
  },
  {
    icon: Inbox,
    title: "Unified conversation inbox",
    text: "Follow comments and mentions across your connected channels and reply from a single queue instead of switching tabs.",
  },
  {
    icon: Bot,
    title: "Autopilot with guardrails",
    text: "Draft-first AI reply suggestions tuned to your brand voice. Keep human approval on until you trust a rule.",
  },
  {
    icon: Mail,
    title: "Email auto-reply (Gmail)",
    text: "Connect Gmail and answer customer emails in your voice, with your tone, signature, business hours and daily limit. Approve each reply or let it run. Newsletters and no-reply mail are skipped.",
  },
];

const FOCUS_CHANNELS = [
  {
    id: "linkedin" as const,
    name: "LinkedIn",
    detail: "Publish text, images, and carousels to your profile via official OAuth. Token expiry reminders built in.",
  },
  {
    id: "x" as const,
    name: "X (Twitter)",
    detail: "Ship single posts and threads with live weighted character counting and link-cost awareness.",
  },
  {
    id: "instagram" as const,
    name: "Instagram",
    detail: "Publish photos and Reels to Business & Creator accounts with automatic JPEG/aspect-ratio preparation.",
  },
  {
    id: "wordpress" as const,
    name: "Website (WordPress & Webhooks)",
    detail: "Auto-post formatted articles to WordPress or send HMAC-signed JSON payloads to any custom site.",
  },
];

export default function FeaturesPage() {
  return (
    <div className="min-h-dvh bg-site text-foreground">
      <Header />

      <main>
        <section className="relative isolate overflow-hidden border-b border-border/60">
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[36rem] bg-dots" />
          <div className="mx-auto max-w-(--site-width) px-4 pt-14 pb-16 sm:px-6 sm:pt-20 lg:px-8">
            <div className="grid items-center gap-10 lg:grid-cols-[1.05fr_0.95fr]">
              <div>
                <p className="font-mono text-xs tracking-wider text-muted-foreground uppercase">
                  Built for daily publishing
                </p>
                <h1 className="mt-4 font-display text-[2.5rem] leading-[1.04] font-[430] tracking-[-0.03em] text-balance sm:text-6xl">
                  From idea to every channel, <span className="italic text-highlight">without busywork.</span>
                </h1>
                <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted-foreground">
                  FLOWT gives creators, founders, and teams one workspace to draft, fact-check, schedule, publish, and reply—backed by official APIs.
                </p>
                <div className="mt-8 flex flex-wrap gap-3">
                  <Link
                    href="/sign-up"
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-[15px] font-medium text-primary-foreground transition-colors hover:bg-primary/85"
                  >
                    Start free <ArrowRight className="size-4" />
                  </Link>
                  <Link
                    href="/blog"
                    className="inline-flex h-11 items-center justify-center rounded-lg border border-border bg-card px-5 text-[15px] font-medium text-foreground shadow-border transition-colors hover:bg-muted"
                  >
                    Read the journal
                  </Link>
                </div>
              </div>

              <AirplaneConnections compact />
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-(--site-width) px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {FEATURE_GROUPS.map(({ icon: Icon, title, text }) => (
              <div
                key={title}
                className="flex flex-col rounded-2xl border border-border/70 bg-card p-6 shadow-border transition-shadow hover:shadow-border-hover"
              >
                <span className="mb-4 grid size-10 place-items-center rounded-xl bg-muted text-foreground">
                  <Icon className="size-4.5" />
                </span>
                <h2 className="text-base font-semibold text-foreground">{title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="border-t border-border/60 bg-site">
          <div className="mx-auto max-w-(--site-width) px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
            <div className="mb-10 max-w-2xl">
              <p className="font-mono text-xs tracking-wider text-muted-foreground uppercase">Live integrations</p>
              <h2 className="mt-3 font-display text-4xl tracking-tight text-foreground sm:text-5xl">
                Ready end-to-end today
              </h2>
              <p className="mt-3 text-muted-foreground">
                Connect your core channels in minutes with official OAuth and encrypted server-side tokens.
              </p>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {FOCUS_CHANNELS.map((ch) => (
                <div
                  key={ch.id}
                  className="flex items-start gap-4 rounded-2xl border border-border/70 bg-card p-6 shadow-border"
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-muted text-foreground">
                    {ch.id === "wordpress" ? <Globe className="size-5" /> : <PlatformIcon platform={ch.id} className="size-5" />}
                  </span>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-semibold text-foreground">{ch.name}</h3>
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="size-3" /> Live
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{ch.detail}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-8 flex items-center gap-3 rounded-2xl border border-border/70 bg-card p-5 text-sm text-muted-foreground shadow-border">
              <ShieldCheck className="size-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>
                All tokens are encrypted with AES-256-GCM at rest. Each publishing destination runs as an isolated job with independent status tracking.
              </span>
            </div>
          </div>
        </section>

        <CtaBanner />
      </main>

      <Footer />
    </div>
  );
}
