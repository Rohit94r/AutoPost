import React from "react";
import Link from "next/link";
import { ArrowRight, CalendarClock, FileText, Inbox, KeyRound, Lock, PenLine, ShieldCheck, Undo2, Users } from "lucide-react";

export const HOW_STEPS = [
  { icon: FileText, title: "Capture", text: "Type an idea, or upload a PDF or photo. FLOWT extracts the facts so drafts only say what your source supports." },
  { icon: PenLine, title: "Draft in your voice", text: "AI writes a first version in your brand voice, then adapts it to each network's length, format and tone. You edit anything." },
  { icon: ShieldCheck, title: "Review & approve", text: "Platform-accurate previews and checks catch problems before they go out. Turn on approvals so nothing publishes without sign-off." },
  { icon: CalendarClock, title: "Schedule & publish", text: "Pick a time, or drop it in your next weekly slot. Each destination is its own job, so one failure never blocks the rest." },
  { icon: Inbox, title: "Reply & learn", text: "Comments land in one inbox with draft-first AI replies. Analytics show real numbers where each platform provides them." },
];

export function HowItWorks({ heading = "h2" }: { heading?: "h1" | "h2" }) {
  const H = heading;
  return (
    <section id="how-it-works" className="scroll-mt-14 border-t border-border/60 bg-site">
      <div className="mx-auto max-w-(--site-width) px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        <div className="mb-10 max-w-2xl">
          <p className="font-mono text-xs tracking-wider text-muted-foreground uppercase">How it works</p>
          <H className="mt-3 font-display text-3xl leading-[1.08] font-[420] tracking-[-0.02em] text-balance sm:text-5xl">From idea to published, in one flow</H>
        </div>
        <ol className="grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-5">
          {HOW_STEPS.map((s, i) => (
            <li key={s.title} className="border-t border-white/[0.08] pt-5">
              <div className="flex items-center gap-2.5 font-mono text-[11px] tracking-wider text-muted-foreground uppercase">
                <span className="tabular-nums">0{i + 1}</span>
                <s.icon className="size-4" aria-hidden="true" />
              </div>
              <h3 className="mt-3 font-display text-2xl text-foreground">{s.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{s.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

const TRUST = [
  { icon: KeyRound, title: "Official APIs only", text: "You connect through each network's own OAuth screen. FLOWT never sees your social passwords." },
  { icon: Lock, title: "Encrypted tokens", text: "Access tokens are encrypted with AES-256-GCM and never returned to the browser." },
  { icon: Undo2, title: "Revoke anytime", text: "Disconnecting deletes tokens immediately, and revokes them at the platform where the API supports it." },
  { icon: ShieldCheck, title: "Review before publish", text: "AI drafts are suggestions. Nothing goes out without your action, and auto-replies stay draft-first." },
];

export function TrustStrip() {
  return (
    <section aria-labelledby="trust-h" className="border-t border-border/60 bg-site">
      <div className="mx-auto max-w-(--site-width) px-4 py-12 sm:px-6 sm:py-14 lg:px-8">
        <h2 id="trust-h" className="mb-8 font-display text-3xl leading-[1.08] font-[420] tracking-[-0.02em] sm:text-4xl">Built to be trusted with your accounts</h2>
        <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {TRUST.map((t) => (
            <li key={t.title} className="rounded-2xl border border-border/70 bg-card p-5">
              <t.icon className="size-5 text-muted-foreground" aria-hidden="true" />
              <h3 className="mt-3 text-[15px] font-medium text-foreground">{t.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{t.text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

const AUDIENCES = [
  { who: "Creators", text: "Turn one idea into a post for every network, keep a steady schedule with weekly slots, and answer comments without living in four apps." },
  { who: "Founders", text: "Ship launch notes from a doc or a changelog feed. Drafts wait for your review so the company voice stays yours." },
  { who: "Agencies", text: "Separate workspaces, roles, approvals and an audit trail, so clients sign off before anything is scheduled." },
  { who: "Students & communities", text: "Share events and updates from one place. The free plan covers a few accounts and a steady posting rhythm." },
];

export function Audiences() {
  return (
    <section id="use-cases" className="scroll-mt-14 border-t border-border/60 bg-site">
      <div className="mx-auto max-w-(--site-width) px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        <h2 className="mb-8 flex items-center gap-3 font-display text-3xl leading-[1.08] font-[420] tracking-[-0.02em] sm:text-4xl"><Users className="size-6 text-muted-foreground" aria-hidden="true" /> Who it&apos;s for</h2>
        <div className="grid gap-x-10 gap-y-8 md:grid-cols-2">
          {AUDIENCES.map((a) => (
            <div key={a.who} className="border-t border-white/[0.08] pt-5">
              <h3 className="font-display text-2xl text-foreground">{a.who}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{a.text}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/** Honest empty state: no invented logos, quotes or numbers. Swap for real entries as they exist. */
export function SocialProof() {
  return (
    <section aria-labelledby="proof-h" className="border-t border-border/60 bg-site">
      <div className="mx-auto max-w-3xl px-4 py-12 text-center sm:px-6 sm:py-14">
        <h2 id="proof-h" className="font-display text-3xl leading-[1.08] font-[420] tracking-[-0.02em] sm:text-4xl">Built with early users</h2>
        <p className="mx-auto mt-3 max-w-xl text-pretty text-muted-foreground">
          FLOWT is in beta, so there are no big-name logos to show yet and we won&apos;t invent any. If you try it and have something to say, good or bad, we&apos;d love to hear it.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href="/sign-up" className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground hover:bg-primary/85">Start free <ArrowRight className="size-4" /></Link>
          <Link href="/contact" className="inline-flex h-10 items-center rounded-lg border border-border px-5 text-sm font-medium hover:bg-muted">Share feedback</Link>
        </div>
      </div>
    </section>
  );
}
