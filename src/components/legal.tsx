import React from "react";
import { Header } from "@/components/marketing/Header";
import { Footer } from "@/components/marketing/Footer";

export const LEGAL_UPDATED = "26 October 2026";

/** Shared shell for Terms / Privacy / Data deletion (public pages, also used in platform app reviews). */
export function LegalPage({ title, intro, children }: { title: string; intro?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-site text-foreground">
      <Header />
      <main className="mx-auto max-w-3xl px-4 pt-12 pb-24 sm:px-6 sm:pt-16 lg:px-8">
        <article className="rounded-3xl border border-border/70 bg-card p-7 shadow-border sm:p-10">
          <p className="font-mono text-xs tracking-wider text-muted-foreground uppercase">Last updated {LEGAL_UPDATED}</p>
          <h1 className="mt-3 font-display text-4xl tracking-tight text-foreground sm:text-5xl">{title}</h1>
          {intro && <p className="mt-4 text-[15px] leading-relaxed text-muted-foreground">{intro}</p>}
          <div className="mt-8 space-y-8 text-[15px] leading-relaxed text-muted-foreground [&_a]:font-medium [&_a]:text-foreground [&_a]:underline [&_a]:underline-offset-4 [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-foreground [&_li]:ml-5 [&_li]:list-disc [&_li]:pl-1 [&_ul]:space-y-1.5">
            {children}
          </div>
        </article>
      </main>
      <Footer />
    </div>
  );
}

export function contactLine(email: string | undefined, entity: string) {
  return email ? (
    <a href={`mailto:${email}`}>{email}</a>
  ) : (
    <>the support contact published by {entity}</>
  );
}
