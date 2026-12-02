"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { Menu, X } from "lucide-react";
import { Logo } from "@/components/brand";

const NAV_LINKS = [
  { href: "/features", label: "Features" },
  { href: "/#platforms", label: "Platforms" },
  { href: "/#pricing", label: "Pricing" },
  { href: "/blog", label: "Blog" },
  { href: "/help", label: "Help" },
];

export function Header() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 border-b border-border/60 bg-site/80 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-(--site-width) items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <Logo href="/" />

        <nav aria-label="Main" className="flex items-center gap-1">
          <span className="hidden items-center gap-1 sm:flex">
            {NAV_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="inline-flex h-7 shrink-0 items-center justify-center gap-1 rounded-[min(var(--radius-md),12px)] border border-transparent px-2.5 text-[0.8rem] font-medium whitespace-nowrap text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground"
              >
                {item.label}
              </Link>
            ))}
            <Link
              href="/sign-in"
              className="inline-flex h-7 shrink-0 items-center justify-center gap-1 rounded-[min(var(--radius-md),12px)] border border-transparent px-2.5 text-[0.8rem] font-medium whitespace-nowrap text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground"
            >
              Sign in
            </Link>
          </span>

          <motion.div whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.96 }}>
            <Link
              href="/sign-up"
              className="ml-1.5 inline-flex h-7 shrink-0 items-center justify-center gap-1 rounded-[min(var(--radius-md),12px)] border border-transparent bg-primary px-2.5 text-[0.8rem] font-medium whitespace-nowrap text-primary-foreground transition-colors duration-150 hover:bg-primary/85"
            >
              Get started
            </Link>
          </motion.div>

          <button
            aria-label="Menu"
            aria-expanded={mobileMenuOpen}
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="inline-flex size-7 shrink-0 items-center justify-center rounded-[min(var(--radius-md),12px)] border border-transparent text-sm font-medium whitespace-nowrap transition-colors duration-150 hover:bg-muted hover:text-foreground sm:hidden"
          >
            {mobileMenuOpen ? <X className="size-4" /> : <Menu className="size-4" />}
          </button>
        </nav>
      </div>

      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
            className="fixed inset-x-3 top-16 z-50 rounded-2xl border border-border bg-popover p-2 text-popover-foreground shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_16px_40px_-12px_rgb(0_0_0/0.3)] sm:hidden"
          >
            <ul className="flex flex-col">
              {NAV_LINKS.map((item) => (
                <li key={item.href}>
                  <Link
                    onClick={() => setMobileMenuOpen(false)}
                    href={item.href}
                    className="flex h-11 items-center rounded-lg px-3 text-[15px] font-medium transition-colors hover:bg-muted"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
              <li>
                <Link
                  onClick={() => setMobileMenuOpen(false)}
                  href="/sign-in"
                  className="flex h-11 items-center rounded-lg px-3 text-[15px] font-medium transition-colors hover:bg-muted"
                >
                  Sign in
                </Link>
              </li>
              <li className="mt-1 border-t border-border/60 pt-2">
                <Link
                  onClick={() => setMobileMenuOpen(false)}
                  href="/sign-up"
                  className="flex h-10 items-center justify-center rounded-xl bg-primary px-3 text-sm font-medium text-primary-foreground"
                >
                  Get started free
                </Link>
              </li>
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
