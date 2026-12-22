import React from "react";
import Link from "next/link";
import { ArrowRight, ChevronRight } from "lucide-react";

export const FAQS = [
  {
    q: "How do accounts connect?",
    a: "Through each platform's official OAuth screen (or Application Password / signed webhook for your website). FLOWT never sees your social passwords, and tokens are encrypted with AES-256-GCM on the server.",
  },
  {
    q: "Which platforms are live right now?",
    a: "LinkedIn, X, Instagram, and your Website (WordPress & custom webhooks) are live for publishing, and Gmail is live for email auto-reply. Additional networks like Threads, YouTube, and TikTok are on our roadmap and marked Coming soon inside the app.",
  },
  {
    q: "Will AI invent metrics or achievements?",
    a: "No. Prompts are grounded in your input and uploaded documents, and drafts are checked for figures not present in your source. You always review and approve before anything is published.",
  },
  {
    q: "How does email auto-reply work?",
    a: "Connect your Gmail account through Google sign-in and grant the mail permission. FLOWT drafts replies to customer emails in your brand voice, using the tone, signature, business hours and daily limit you set. You can approve each reply first or let it send automatically. Newsletters, no-reply senders and other automated mail are never answered. Gmail is the only mailbox supported for now.",
  },
  {
    q: "What does it cost?",
    a: "FLOWT is free during beta and there is no checkout yet. The pricing page shows the limits each planned tier will have; if you want to hear when paid plans open, leave your email there.",
  },
  {
    q: "Can I export or delete my data?",
    a: "Yes. Workspace data exports as JSON from Settings, and you can delete your account from Settings, which removes workspaces you solely own, stored files and connected-account tokens.",
  },
  {
    q: "What happens if one platform fails?",
    a: "Every destination is tracked as an independent job. If LinkedIn succeeds and another channel fails, you see the exact error and can retry only the failed destination. If a request is interrupted, FLOWT asks you to verify on the platform before retrying so nothing is posted twice.",
  },
];

export function FaqSection() {
  return (
    <section id="faq" className="scroll-mt-14 border-t border-border/60 bg-site">
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        <div className="mb-8 text-center">
          <p className="font-mono text-xs tracking-wider text-muted-foreground uppercase">Questions</p>
          <h2 className="mt-3 font-display text-[2.25rem] leading-[1.06] font-[420] tracking-[-0.02em] sm:text-5xl">
            Straight answers
          </h2>
        </div>

        <div className="space-y-2.5">
          {FAQS.map((item) => (
            <details
              key={item.q}
              className="group rounded-2xl border border-border/70 bg-card p-5 shadow-border transition-shadow open:shadow-border-hover"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[15px] font-medium text-foreground marker:hidden">
                <span>{item.q}</span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-90" />
              </summary>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

export function CtaBanner() {
  return (
    <section className="border-t border-border/60 bg-site">
      <div className="mx-auto max-w-(--site-width) px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        <div className="relative overflow-hidden rounded-2xl border border-border bg-card px-6 py-10 text-center sm:px-10">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-dots opacity-60" />
          <p className="font-mono text-xs tracking-wider text-muted-foreground uppercase">Ready to fly</p>
          <h2 className="mx-auto mt-3 max-w-xl font-display text-[2.25rem] leading-[1.06] font-[420] tracking-[-0.02em] text-balance sm:text-5xl">
            Write once. <span className="italic text-highlight">Ship everywhere.</span>
          </h2>
          <p className="mx-auto mt-4 max-w-lg text-pretty text-muted-foreground sm:text-lg">
            Connect your LinkedIn, X, Instagram, and website in minutes. Free to start, no credit card required.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/sign-up"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-primary px-6 text-[15px] font-medium text-primary-foreground transition-colors hover:bg-primary/85"
            >
              Get started free
              <ArrowRight className="size-4" />
            </Link>
            <Link
              href="/sign-in"
              className="inline-flex h-11 items-center justify-center rounded-lg border border-border bg-background px-6 text-[15px] font-medium text-foreground transition-colors hover:bg-muted"
            >
              Sign in
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
