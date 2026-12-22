"use client";

import React, { useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";

const field = "h-10 w-full rounded-xl border border-input bg-background px-3.5 text-sm text-foreground outline-none transition focus:border-foreground/40 focus:ring-3 focus:ring-ring/20";

/** kind="plan_interest" renders the compact email-only "notify me" variant. */
export function ContactForm({ kind = "contact" }: { kind?: "contact" | "plan_interest" }) {
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  const compact = kind === "plan_interest";

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setState("sending");
    setError(null);
    const res = await fetch("/api/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, name: f.get("name") || undefined, email: f.get("email"), message: f.get("message") || "", website: f.get("website") || undefined }),
    }).catch(() => null);
    if (res?.ok) return setState("done");
    const data = (await res?.json().catch(() => null)) as { error?: { message?: string } } | null;
    setError(res?.status === 429 ? "Too many attempts. Try again in a few minutes." : data?.error?.message ?? "Couldn't send. Please try again.");
    setState("idle");
  }

  if (state === "done") {
    return (
      <p role="status" className="flex items-start gap-2 text-sm text-emerald-600 dark:text-emerald-400">
        <CheckCircle2 className="mt-0.5 size-4 shrink-0" /> {compact ? "Thanks. We'll email you when paid plans open." : "Thanks. We got your message and will reply by email."}
      </p>
    );
  }
  return (
    <form onSubmit={submit} className={compact ? "flex flex-col gap-2 sm:flex-row" : "space-y-4"}>
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 opacity-0" />
      {!compact && (
        <div className="space-y-1.5">
          <label htmlFor="c-name" className="block text-sm font-medium">Name</label>
          <input id="c-name" name="name" autoComplete="name" maxLength={100} className={field} />
        </div>
      )}
      <div className={compact ? "flex-1" : "space-y-1.5"}>
        <label htmlFor={`c-email-${kind}`} className={compact ? "sr-only" : "block text-sm font-medium"}>Email</label>
        <input id={`c-email-${kind}`} name="email" type="email" required autoComplete="email" maxLength={200} placeholder="you@company.com" className={field} />
      </div>
      {!compact && (
        <div className="space-y-1.5">
          <label htmlFor="c-msg" className="block text-sm font-medium">How can we help?</label>
          <textarea id="c-msg" name="message" required minLength={5} maxLength={3000} rows={5} className={`${field} h-auto py-2.5`} />
        </div>
      )}
      {error && <p role="alert" className="text-sm text-red-600 dark:text-red-300">{error}</p>}
      <button type="submit" disabled={state === "sending"} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/85 disabled:opacity-60">
        {state === "sending" && <Loader2 className="size-4 animate-spin" />} {compact ? "Notify me" : "Send message"}
      </button>
    </form>
  );
}
