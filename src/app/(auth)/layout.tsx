import React from "react";
import { Logo } from "@/components/brand";
import { AirplaneConnections } from "@/components/marketing/AirplaneConnections";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative isolate flex min-h-dvh flex-col bg-site text-foreground">
      <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 -z-10 h-[40rem] bg-dots" />

      <header className="mx-auto flex h-14 w-full max-w-(--site-width) items-center justify-between px-4 sm:px-6 lg:px-8">
        <Logo href="/" />
        <p className="hidden text-xs text-muted-foreground sm:block">
          Official APIs only &middot; Encrypted tokens
        </p>
      </header>

      <main className="mx-auto grid w-full max-w-(--site-width) flex-1 items-center gap-10 px-4 py-8 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:px-8 lg:py-12">
        <div className="hidden flex-col gap-6 lg:flex">
          <div>
            <p className="font-mono text-xs tracking-wider text-muted-foreground uppercase">FLOWT workspace</p>
            <h2 className="mt-3 font-display text-4xl leading-[1.08] tracking-[-0.025em] text-foreground">
              Write once, <span className="italic text-highlight">fly everywhere.</span>
            </h2>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-muted-foreground">
              Draft, fact-check, schedule, and publish to LinkedIn, X, Instagram, and your website from one calm workspace.
            </p>
          </div>
          <AirplaneConnections compact />
        </div>

        <div className="mx-auto w-full max-w-md">{children}</div>
      </main>

      <footer className="py-5 text-center text-xs text-muted-foreground">
        Your social passwords never touch FLOWT.
      </footer>
    </div>
  );
}
