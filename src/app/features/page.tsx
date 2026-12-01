import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Bot, CheckCircle2, Inbox, LayoutGrid, Sparkles, Zap } from "lucide-react";
import { Logo } from "@/components/brand";
import { Button } from "@/components/ui/button";

const featureGroups = [
  {
    icon: LayoutGrid,
    title: "One source of truth",
    text: "Create once, then shape every post for the platform it belongs on without losing your original voice or facts.",
  },
  {
    icon: Inbox,
    title: "Unified conversation inbox",
    text: "Follow mentions, comments, and replies in one place and respond from a single queue instead of platform-by-platform chaos.",
  },
  {
    icon: Bot,
    title: "Autopilot with guardrails",
    text: "Hand off repetitive replies and summaries while keeping approvals, safety checks, and brand context in the loop.",
  },
  {
    icon: Sparkles,
    title: "Voice that still sounds like you",
    text: "Use your own sample content to tune the tone, phrasing, and structure of every draft so it feels natural.",
  },
];

const checklist = [
  "Official account connections for each platform",
  "Drafts shaped for platform-specific formats",
  "Post approval checkpoints before publication",
  "Comment and mention triage from one inbox",
  "Document-to-post extraction with fact checks",
  "Clear status tracking for every publishing job",
];

export const metadata = { title: "Features" };

export default function FeaturesPage() {
  return (
    <div className="min-h-dvh bg-ink pb-20 text-mist">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-ink/75 backdrop-blur-xl">
        <nav className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4">
          <Logo href="/" />
          <div className="hidden items-center gap-6 text-sm text-fog md:flex">
            <Link href="/features" className="text-white">Features</Link>
            <Link href="/blog" className="hover:text-white">Blog</Link>
            <Link href="/help" className="hover:text-white">Help</Link>
          </div>
          <Button asChild size="sm" className="rounded-full px-4">
            <Link href="/sign-up">Get started</Link>
          </Button>
        </nav>
      </header>

      <main>
        <section className="relative isolate overflow-hidden px-5 pt-20">
          <Image src="/images/hero-peaks.webp" alt="" fill priority sizes="100vw" className="-z-20 object-cover opacity-40" />
          <div className="absolute inset-0 -z-10 bg-linear-to-b from-ink via-ink/85 to-ink" />
          <div className="mx-auto max-w-6xl">
            <p className="text-sm font-medium uppercase tracking-[0.25em] text-sun">Built for modern publishing</p>
            <h1 className="mt-5 max-w-4xl font-display text-5xl leading-none text-white md:text-7xl">
              Flow from idea to audience without losing control.
            </h1>
            <p className="mt-5 max-w-2xl text-lg text-fog">
              FLOWT gives creators, founders, and marketing teams one place to draft, review, publish, and respond—without bouncing between a dozen tabs.
            </p>
            <div className="mt-8 flex flex-wrap gap-4">
              <Button asChild size="lg" className="rounded-full px-7">
                <Link href="/sign-up">Start free</Link>
              </Button>
              <Button asChild size="lg" variant="glass" className="rounded-full px-7">
                <Link href="/blog">See blog</Link>
              </Button>
            </div>
          </div>
        </section>

        <section className="mx-auto mt-20 max-w-6xl px-5">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {featureGroups.map(({ icon: Icon, title, text }) => (
              <div key={title} className="glass h-full p-6">
                <div className="mb-5 inline-flex rounded-2xl bg-moss/10 p-3 text-moss ring-1 ring-moss/20">
                  <Icon className="size-5" />
                </div>
                <h2 className="text-xl font-semibold text-white">{title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-fog">{text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mx-auto mt-24 grid max-w-6xl gap-8 px-5 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="glass p-8 md:p-10">
            <p className="text-sm uppercase tracking-[0.2em] text-moss">Where it helps most</p>
            <h2 className="mt-4 font-display text-4xl text-white md:text-5xl">A publishing system built for real work.</h2>
            <p className="mt-4 max-w-xl text-fog">
              Instead of managing channels separately, teams use FLOWT to capture a source idea, validate facts, shape the message for each platform, and publish with confidence.
            </p>
            <ul className="mt-8 space-y-4">
              {checklist.map((item) => (
                <li key={item} className="flex items-start gap-3 text-mist">
                  <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-moss" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="glass p-8 md:p-10">
            <p className="text-sm uppercase tracking-[0.2em] text-sun">How the flow works</p>
            <div className="mt-6 space-y-5">
              {["Create or upload the source", "Review facts and tone", "Adapt for each platform", "Schedule, publish, and reply"].map((step, index) => (
                <div key={step} className="flex items-center gap-4 rounded-2xl border border-white/10 bg-black/10 p-4">
                  <div className="grid size-9 place-items-center rounded-full bg-moss/15 text-sm font-semibold text-moss">{index + 1}</div>
                  <span className="text-white">{step}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto mt-24 max-w-5xl px-5">
          <div className="glass p-8 md:p-12">
            <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="text-sm uppercase tracking-[0.2em] text-sun">Need more speed?</p>
                <h2 className="mt-2 font-display text-4xl text-white">Make your content engine feel effortless.</h2>
              </div>
              <Button asChild size="lg" className="rounded-full px-7">
                <Link href="/sign-up" className="inline-flex items-center gap-2">
                  Try FLOWT <ArrowRight className="size-4" />
                </Link>
              </Button>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
