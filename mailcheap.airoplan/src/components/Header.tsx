"use client";

import React, { useState } from "react";
import Link from "next/link";

export default function Header() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 border-b border-border/60 bg-site/80 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-(--site-width) items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <Link className="flex items-center gap-2 wordmark-flight -ml-1 rounded-lg px-1 py-1" href="/">
          <span
            className="relative grid shrink-0"
            style={{
              ['--wordmark-loop' as string]:
                'path("M12 12L12.743 11.331C17.245 7.278 16.21 1.62 11.34 -2.13C6.48 -5.88 -1.11 -5.64 -5.61 -1.58C-10.12 2.47 -9.82 8.8 -4.96 12.55C-0.09 16.3 6.755 16.722 11.257 12.669L12 12")',
            }}
          >
            <span aria-hidden="true" className="wordmark-trail pointer-events-none absolute inset-0 text-foreground/30">
              <span className="wordmark-trail-dash absolute top-0 left-0 h-[1.5px] w-[2.5px] rounded-full bg-current" style={{ ['--distance' as string]: '5%', ['--at' as string]: '0.144' }} />
              <span className="wordmark-trail-dash absolute top-0 left-0 h-[1.5px] w-[2.5px] rounded-full bg-current" style={{ ['--distance' as string]: '15%', ['--at' as string]: '0.253' }} />
              <span className="wordmark-trail-dash absolute top-0 left-0 h-[1.5px] w-[2.5px] rounded-full bg-current" style={{ ['--distance' as string]: '25%', ['--at' as string]: '0.333' }} />
              <span className="wordmark-trail-dash absolute top-0 left-0 h-[1.5px] w-[2.5px] rounded-full bg-current" style={{ ['--distance' as string]: '35%', ['--at' as string]: '0.403' }} />
              <span className="wordmark-trail-dash absolute top-0 left-0 h-[1.5px] w-[2.5px] rounded-full bg-current" style={{ ['--distance' as string]: '45%', ['--at' as string]: '0.468' }} />
              <span className="wordmark-trail-dash absolute top-0 left-0 h-[1.5px] w-[2.5px] rounded-full bg-current" style={{ ['--distance' as string]: '55%', ['--at' as string]: '0.532' }} />
              <span className="wordmark-trail-dash absolute top-0 left-0 h-[1.5px] w-[2.5px] rounded-full bg-current" style={{ ['--distance' as string]: '65%', ['--at' as string]: '0.597' }} />
              <span className="wordmark-trail-dash absolute top-0 left-0 h-[1.5px] w-[2.5px] rounded-full bg-current" style={{ ['--distance' as string]: '75%', ['--at' as string]: '0.667' }} />
              <span className="wordmark-trail-dash absolute top-0 left-0 h-[1.5px] w-[2.5px] rounded-full bg-current" style={{ ['--distance' as string]: '85%', ['--at' as string]: '0.747' }} />
              <span className="wordmark-trail-dash absolute top-0 left-0 h-[1.5px] w-[2.5px] rounded-full bg-current" style={{ ['--distance' as string]: '95%', ['--at' as string]: '0.856' }} />
            </span>
            <svg aria-hidden="true" className="size-6 shrink-0 text-foreground wordmark-plane" viewBox="11 9 45 45">
              <path d="M13 31 52 14 31 37Z" fill="currentColor" />
              <path d="M31 37 52 14 41.5 50Z" fill="currentColor" fillOpacity="0.35" />
            </svg>
          </span>
          <span className="text-[17px] font-semibold tracking-tight">MailCheap</span>
        </Link>
        <nav aria-label="Main" className="flex items-center gap-1">
          <span className="hidden items-center gap-1 sm:flex">
            <Link
              className="inline-flex shrink-0 items-center justify-center border border-transparent font-medium whitespace-nowrap transition-colors duration-150 hover:bg-muted hover:text-foreground h-7 gap-1 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] text-muted-foreground"
              href="#pricing"
            >
              Pricing
            </Link>
            <Link
              className="inline-flex shrink-0 items-center justify-center border border-transparent font-medium whitespace-nowrap transition-colors duration-150 hover:bg-muted hover:text-foreground h-7 gap-1 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] text-muted-foreground"
              href="/compare"
            >
              Compare
            </Link>
            <Link
              className="inline-flex shrink-0 items-center justify-center border border-transparent font-medium whitespace-nowrap transition-colors duration-150 hover:bg-muted hover:text-foreground h-7 gap-1 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] text-muted-foreground"
              href="#features"
            >
              Help
            </Link>
            <Link
              className="inline-flex shrink-0 items-center justify-center border border-transparent font-medium whitespace-nowrap transition-colors duration-150 hover:bg-muted hover:text-foreground h-7 gap-1 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] text-muted-foreground"
              href="#agents"
            >
              API
            </Link>
            <Link
              className="inline-flex shrink-0 items-center justify-center border border-transparent font-medium whitespace-nowrap transition-colors duration-150 hover:bg-muted hover:text-foreground h-7 gap-1 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] text-muted-foreground"
              href="/signin"
            >
              Sign in
            </Link>
          </span>
          <Link
            className="inline-flex shrink-0 items-center justify-center border border-transparent font-medium whitespace-nowrap transition-all duration-150 bg-primary text-primary-foreground hover:bg-primary/80 h-7 gap-1 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] ml-1.5"
            href="#pricing"
          >
            Get started
          </Link>
          <button
            aria-label="Menu"
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="inline-flex shrink-0 items-center justify-center border border-transparent text-sm font-medium whitespace-nowrap transition-colors duration-150 hover:bg-muted hover:text-foreground size-7 rounded-[min(var(--radius-md),12px)] sm:hidden"
          >
            <svg aria-hidden="true" className="size-4" fill="none" height="24" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" width="24">
              <path d="M4 5h16" />
              <path d="M4 12h16" />
              <path d="M4 19h16" />
            </svg>
          </button>
          {mobileMenuOpen && (
            <div className="fixed inset-x-3 top-16 z-50 rounded-2xl bg-popover p-2 text-popover-foreground shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_16px_40px_-12px_rgb(0_0_0/0.3)] sm:hidden dark:shadow-border border border-border">
              <ul className="flex flex-col">
                <li>
                  <Link
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex h-11 items-center rounded-lg px-3 text-[15px] font-medium transition-colors hover:bg-muted"
                    href="#pricing"
                  >
                    Pricing
                  </Link>
                </li>
                <li>
                  <Link
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex h-11 items-center rounded-lg px-3 text-[15px] font-medium transition-colors hover:bg-muted"
                    href="/compare"
                  >
                    Compare
                  </Link>
                </li>
                <li>
                  <Link
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex h-11 items-center rounded-lg px-3 text-[15px] font-medium transition-colors hover:bg-muted"
                    href="#features"
                  >
                    Help
                  </Link>
                </li>
                <li>
                  <Link
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex h-11 items-center rounded-lg px-3 text-[15px] font-medium transition-colors hover:bg-muted"
                    href="#agents"
                  >
                    API
                  </Link>
                </li>
                <li>
                  <Link
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex h-11 items-center rounded-lg px-3 text-[15px] font-medium transition-colors hover:bg-muted"
                    href="/signin"
                  >
                    Sign in
                  </Link>
                </li>
              </ul>
            </div>
          )}
        </nav>
      </div>
    </header>
  );
}
