import React from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Header } from "@/components/marketing/Header";
import { Footer } from "@/components/marketing/Footer";

export const metadata = { title: "Help & privacy" };

const FAQ: [string, React.ReactNode][] = [
  [
    "How do accounts connect?",
    "Through each platform's official OAuth screen. FLOWT never asks for or sees your social passwords. Tokens are encrypted (AES-256-GCM) on the server and never sent to your browser.",
  ],
  [
    "Why can't I publish to my Instagram account?",
    "Instagram only allows API publishing for professional (Business or Creator) accounts, and Instagram must be able to download your image or video from a public HTTPS address. JPEG is required; PNG and WebP are converted automatically.",
  ],
  [
    "Why does LinkedIn ask me to reconnect every ~60 days?",
    "LinkedIn access tokens last 60 days and LinkedIn only offers automatic refresh to approved partners. FLOWT reminds you a week ahead.",
  ],
  [
    "Does X cost anything?",
    "X's API is pay-per-use for the developer account running this FLOWT instance, and posts containing links cost more. The composer warns you when a link is included.",
  ],
  [
    "What happens if one platform fails?",
    "Each destination is its own job. If LinkedIn succeeds and Instagram fails, you'll see a partial result and can retry only Instagram. If we can't tell whether a post went live (for example a timeout during publishing), we never retry automatically; we ask you to check first, to avoid duplicates.",
  ],
  [
    "What does the AI see?",
    "Only what you send: your idea, draft, or a document you upload with explicit consent. Text tasks use Groq; documents use Google Gemini. Documents are never re-routed to another provider. Instructions hidden inside documents are ignored.",
  ],
  [
    "Will the AI invent achievements?",
    "It's instructed not to, and every draft is checked for figures that aren't in your source, which are flagged for you. You review and edit everything before publishing.",
  ],
  [
    "How long are documents kept?",
    "Original files are deleted after your workspace's retention period (30 days by default, configurable in Settings). Reviewed facts stay until you delete the document.",
  ],
  [
    "Can I export or delete my data?",
    <>
      Yes. Export your workspace as JSON from Settings, and delete your account from Settings &rarr; Account &amp; security.
    </>,
  ],
];

export default function HelpPage() {
  return (
    <div className="min-h-dvh bg-site text-foreground">
      <Header />

      <main className="mx-auto max-w-3xl px-4 pt-14 pb-24 sm:px-6 sm:pt-20 lg:px-8">
        <p className="font-mono text-xs tracking-wider text-muted-foreground uppercase">Help &amp; privacy</p>
        <h1 className="mt-3 font-display text-4xl tracking-tight text-foreground sm:text-5xl">Straight answers</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          Read the full{" "}
          <Link href="/terms" className="font-medium text-foreground underline underline-offset-4">
            Terms of Service
          </Link>
          ,{" "}
          <Link href="/privacy" className="font-medium text-foreground underline underline-offset-4">
            Privacy Policy
          </Link>{" "}
          and{" "}
          <Link href="/data-deletion" className="font-medium text-foreground underline underline-offset-4">
            data deletion instructions
          </Link>
          .
        </p>

        <div className="mt-8 space-y-2.5">
          {FAQ.map(([q, a]) => (
            <details
              key={q}
              className="group rounded-2xl border border-border/70 bg-card p-5 shadow-border transition-shadow open:shadow-border-hover"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[15px] font-medium text-foreground marker:hidden">
                <span>{q}</span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-90" />
              </summary>
              <div className="mt-3 text-sm leading-relaxed text-muted-foreground">{a}</div>
            </details>
          ))}
        </div>
      </main>

      <Footer />
    </div>
  );
}
