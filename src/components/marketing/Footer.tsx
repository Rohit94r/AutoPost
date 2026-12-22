"use client";

import React from "react";
import Link from "next/link";
import { Logo } from "@/components/brand";
import { ThemeToggle } from "@/components/ThemeToggle";

export function Footer() {

  return (
    <footer className="border-t border-border/60 bg-site">
      <div className="mx-auto max-w-(--site-width) px-4 pt-12 pb-8 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-[minmax(0,1fr)_auto]">
          <div className="flex flex-col items-start gap-4">
            <Logo href="/" animated={false} />
            <p className="max-w-xs text-sm text-pretty text-muted-foreground">
              Write once, publish everywhere. Accurate drafts for LinkedIn, X, Instagram, and your website through official APIs.
            </p>
            <p className="text-xs text-muted-foreground">
              Official OAuth &amp; encrypted tokens. Your social passwords never touch FLOWT.
            </p>
          </div>

          <nav aria-label="Footer" className="grid grid-cols-2 gap-x-12 gap-y-8 sm:grid-cols-3">
            <div className="flex flex-col gap-3">
              <p className="font-mono text-[11px] tracking-wider text-muted-foreground uppercase">Product</p>
              <ul className="flex flex-col gap-2 text-sm">
                <li>
                  <Link className="text-foreground/80 transition-colors hover:text-foreground" href="/features">
                    Features
                  </Link>
                </li>
                <li>
                  <Link className="text-foreground/80 transition-colors hover:text-foreground" href="/#platforms">
                    Platforms
                  </Link>
                </li>
                <li>
                  <Link className="text-foreground/80 transition-colors hover:text-foreground" href="/pricing">
                    Pricing
                  </Link>
                </li>
                <li>
                  <Link className="text-foreground/80 transition-colors hover:text-foreground" href="/blog">
                    Blog
                  </Link>
                </li>
                <li>
                  <Link className="text-foreground/80 transition-colors hover:text-foreground" href="/how-it-works">
                    How it works
                  </Link>
                </li>
                <li>
                  <Link className="text-foreground/80 transition-colors hover:text-foreground" href="/help">
                    Help
                  </Link>
                </li>
                <li>
                  <Link className="text-foreground/80 transition-colors hover:text-foreground" href="/contact">
                    Contact
                  </Link>
                </li>
                <li>
                  <Link className="text-foreground/80 transition-colors hover:text-foreground" href="/sign-in">
                    Sign in
                  </Link>
                </li>
              </ul>
            </div>

            <div className="flex flex-col gap-3">
              <p className="font-mono text-[11px] tracking-wider text-muted-foreground uppercase">Legal</p>
              <ul className="flex flex-col gap-2 text-sm">
                <li>
                  <Link className="text-foreground/80 transition-colors hover:text-foreground" href="/terms">
                    Terms
                  </Link>
                </li>
                <li>
                  <Link className="text-foreground/80 transition-colors hover:text-foreground" href="/privacy">
                    Privacy
                  </Link>
                </li>
                <li>
                  <Link className="text-foreground/80 transition-colors hover:text-foreground" href="/data-deletion">
                    Data deletion
                  </Link>
                </li>
              </ul>
            </div>

            <div className="flex flex-col gap-3">
              <p className="font-mono text-[11px] tracking-wider text-muted-foreground uppercase">Channels</p>
              <ul className="flex flex-col gap-2 text-sm">
                <li>
                  <Link className="text-foreground/80 transition-colors hover:text-foreground" href="/sign-up">
                    LinkedIn
                  </Link>
                </li>
                <li>
                  <Link className="text-foreground/80 transition-colors hover:text-foreground" href="/sign-up">
                    X (Twitter)
                  </Link>
                </li>
                <li>
                  <Link className="text-foreground/80 transition-colors hover:text-foreground" href="/sign-up">
                    Instagram
                  </Link>
                </li>
                <li>
                  <Link className="text-foreground/80 transition-colors hover:text-foreground" href="/sign-up">
                    WordPress &amp; Web
                  </Link>
                </li>
                <li>
                  <Link className="text-foreground/80 transition-colors hover:text-foreground" href="/sign-up">
                    Email (Gmail)
                  </Link>
                </li>
              </ul>
            </div>
          </nav>
        </div>

        <div className="mt-10 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-border/60 pt-6">
          <p className="text-xs text-pretty text-muted-foreground tabular-nums">
            &copy; {new Date().getFullYear()} FLOWT. Built for creators, founders, and teams.
          </p>
          <ThemeToggle />
        </div>
      </div>
    </footer>
  );
}
