"use client";

import React from "react";
import { Moon, Sun } from "lucide-react";

export function ThemeToggle({ className }: { className?: string }) {
  function toggleTheme() {
    const isDark = document.documentElement.classList.toggle("dark");
    try {
      localStorage.setItem("flowt-theme", isDark ? "dark" : "light");
    } catch {
      /* ignore storage errors */
    }
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label="Toggle color theme"
      title="Switch light / dark theme"
      className={
        className ??
        "inline-flex size-9 items-center justify-center rounded-lg border border-border bg-card/60 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      }
    >
      <Sun className="size-4 animate-icon-in dark:hidden" />
      <Moon className="hidden size-4 animate-icon-in dark:block" />
    </button>
  );
}
