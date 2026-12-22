"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { motion } from "motion/react";
import { ArrowRight, CheckCircle2, Loader2 } from "lucide-react";
import { authClient } from "@/lib/auth-client";

type Mode = "sign-in" | "sign-up" | "forgot" | "reset";

const COPY: Record<Mode, { title: string; subtitle: string; cta: string }> = {
  "sign-in": { title: "Welcome back", subtitle: "Sign in to your FLOWT workspace.", cta: "Sign in" },
  "sign-up": { title: "Create your workspace", subtitle: "Free to start. No card required.", cta: "Create account" },
  forgot: { title: "Reset your password", subtitle: "We'll email you a secure reset link.", cta: "Send reset link" },
  reset: { title: "Choose a new password", subtitle: "At least 10 characters.", cta: "Update password" },
};

function safeNext(next: string | null) {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
}

declare global {
  interface Window {
    turnstile?: { render: (el: HTMLElement, opts: { sitekey: string; callback: (t: string) => void; theme?: string }) => void };
  }
}

export function AuthForm({ mode, googleEnabled, turnstileSiteKey }: { mode: Mode; googleEnabled?: boolean; turnstileSiteKey?: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(params.get("error"));
  const [done, setDone] = useState<string | null>(null);
  const copy = COPY[mode];
  const [needCode, setNeedCode] = useState(false);
  const captchaToken = useRef("");
  const captchaEl = useRef<HTMLDivElement>(null);
  const captchaMode = Boolean(turnstileSiteKey) && (mode === "sign-in" || mode === "sign-up");

  useEffect(() => {
    if (!captchaMode || !turnstileSiteKey) return;
    const render = () => {
      if (captchaEl.current) window.turnstile?.render(captchaEl.current, { sitekey: turnstileSiteKey, theme: "dark", callback: (t) => (captchaToken.current = t) });
    };
    if (window.turnstile) {
      render();
      return;
    }
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.onload = render;
    document.head.appendChild(script);
  }, [captchaMode, turnstileSiteKey]);

  const captchaHeaders = () => (captchaMode ? { "x-captcha-response": captchaToken.current } : undefined);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    // Honeypot: real people never fill this hidden field. Pretend success so bots learn nothing.
    if (f.get("website")) return setDone("Check your inbox to verify your email, then sign in.");
    if (needCode) {
      setLoading(true);
      setError(null);
      const { error } = await authClient.twoFactor.verifyTotp({ code: String(f.get("code") ?? "").trim(), trustDevice: true });
      setLoading(false);
      if (error) return setError(error.message ?? "That code didn't work.");
      router.replace(safeNext(params.get("next")));
      return router.refresh();
    }
    const email = String(f.get("email") ?? "").trim();
    const password = String(f.get("password") ?? "");
    setLoading(true);
    setError(null);
    try {
      if (mode === "sign-in") {
        const { data, error } = await authClient.signIn.email({ email, password }, { headers: captchaHeaders() });
        if ((data as { twoFactorRedirect?: boolean } | null)?.twoFactorRedirect) {
          setNeedCode(true);
          return;
        }
        if (error) {
          throw new Error(
            error.status === 403
              ? "Please verify your email first. Check your inbox."
              : error.message ?? "Invalid email or password.",
          );
        }
        router.replace(safeNext(params.get("next")));
        router.refresh();
      } else if (mode === "sign-up") {
        const name = String(f.get("name") ?? "").trim();
        const { data, error } = await authClient.signUp.email({ name, email, password, callbackURL: "/onboarding" }, { headers: captchaHeaders() });
        if (error) throw new Error(error.message ?? "Could not create the account.");
        if (data && "token" in data && data.token) {
          router.replace("/onboarding");
          router.refresh();
        } else {
          setDone("Check your inbox to verify your email, then sign in.");
        }
      } else if (mode === "forgot") {
        const { error } = await authClient.requestPasswordReset({ email, redirectTo: "/reset-password" });
        if (error) throw new Error(error.message ?? "Could not send the email.");
        setDone("If an account exists for that email, a reset link is on its way.");
      } else {
        const token = params.get("token");
        if (!token) throw new Error("This reset link is invalid. Request a new one.");
        const { error } = await authClient.resetPassword({ newPassword: password, token });
        if (error) throw new Error(error.message ?? "Could not reset the password.");
        setDone("Password updated. You can sign in now.");
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.2, 0, 0, 1] }}
      className="rounded-3xl border border-border/70 bg-card p-7 shadow-[0_0_0_1px_rgb(0_0_0/0.04),0_20px_48px_-24px_rgb(0_0_0/0.14)] sm:p-8"
    >
      <h1 className="font-display text-3xl tracking-tight text-foreground sm:text-4xl">{copy.title}</h1>
      <p className="mt-1.5 text-sm text-muted-foreground">{copy.subtitle}</p>

      {error && (
        <div
          role="alert"
          className="mt-5 rounded-xl border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {done ? (
        <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
          <span>{done}</span>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate={false}>
          <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 opacity-0" />
          {needCode && (
            <div className="space-y-1.5">
              <label htmlFor="code" className="block text-sm font-medium text-foreground">
                Authentication code
              </label>
              <input
                id="code"
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                autoFocus
                placeholder="123456"
                className="h-10 w-full rounded-xl border border-input bg-background px-3.5 text-sm tracking-[0.3em] text-foreground outline-none transition focus:border-foreground/40 focus:ring-3 focus:ring-ring/20"
              />
              <p className="text-xs text-muted-foreground">Open your authenticator app and enter the 6-digit code.</p>
            </div>
          )}
          {mode === "sign-up" && !needCode && (
            <div className="space-y-1.5">
              <label htmlFor="name" className="block text-sm font-medium text-foreground">
                Your name
              </label>
              <input
                id="name"
                name="name"
                autoComplete="name"
                required
                maxLength={100}
                placeholder="Jane Doe"
                className="h-10 w-full rounded-xl border border-input bg-background px-3.5 text-sm text-foreground outline-none transition focus:border-foreground/40 focus:ring-3 focus:ring-ring/20"
              />
            </div>
          )}

          {mode !== "reset" && !needCode && (
            <div className="space-y-1.5">
              <label htmlFor="email" className="block text-sm font-medium text-foreground">
                Email
              </label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                placeholder="you@company.com"
                className="h-10 w-full rounded-xl border border-input bg-background px-3.5 text-sm text-foreground outline-none transition focus:border-foreground/40 focus:ring-3 focus:ring-ring/20"
              />
            </div>
          )}

          {mode !== "forgot" && !needCode && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="password" className="block text-sm font-medium text-foreground">
                  {mode === "reset" ? "New password" : "Password"}
                </label>
                {mode === "sign-in" && (
                  <Link href="/forgot-password" className="text-xs text-muted-foreground hover:text-foreground">
                    Forgot password?
                  </Link>
                )}
              </div>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
                required
                minLength={mode === "sign-in" ? 1 : 10}
                maxLength={128}
                className="h-10 w-full rounded-xl border border-input bg-background px-3.5 text-sm text-foreground outline-none transition focus:border-foreground/40 focus:ring-3 focus:ring-ring/20"
              />
              {(mode === "sign-up" || mode === "reset") && (
                <p className="text-xs text-muted-foreground">At least 10 characters.</p>
              )}
            </div>
          )}

          {captchaMode && <div ref={captchaEl} className="min-h-[65px]" />}
          <motion.button
            type="submit"
            disabled={loading}
            whileHover={{ scale: loading ? 1 : 1.01 }}
            whileTap={{ scale: loading ? 1 : 0.98 }}
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/85 disabled:opacity-60"
          >
            {loading ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Working...
              </>
            ) : (
              <>
                {copy.cta}
                <ArrowRight className="size-4" />
              </>
            )}
          </motion.button>
        </form>
      )}

      {googleEnabled && (mode === "sign-in" || mode === "sign-up") && !done && (
        <>
          <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground">
            <span className="h-px flex-1 bg-border" /> or <span className="h-px flex-1 bg-border" />
          </div>
          <motion.button
            type="button"
            whileHover={{ scale: 1.01 }}
            whileTap={{ scale: 0.98 }}
            onClick={() =>
              authClient.signIn.social({
                provider: "google",
                callbackURL: safeNext(params.get("next")),
                newUserCallbackURL: "/onboarding",
              })
            }
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-border bg-background px-4 text-sm font-medium text-foreground shadow-border transition-colors hover:bg-muted"
          >
            <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M12 10.2v3.9h5.5c-.24 1.4-1.7 4.1-5.5 4.1-3.3 0-6-2.7-6-6.1S8.7 6 12 6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.5 14.6 2.5 12 2.5 6.8 2.5 2.6 6.7 2.6 12s4.2 9.5 9.4 9.5c5.4 0 9-3.8 9-9.2 0-.6-.07-1.1-.16-1.6H12z"
              />
            </svg>
            Continue with Google
          </motion.button>
        </>
      )}

      <p className="mt-6 text-center text-sm text-muted-foreground">
        {mode === "sign-in" ? (
          <>
            New here?{" "}
            <Link href="/sign-up" className="font-medium text-foreground hover:underline underline-offset-4">
              Create an account
            </Link>
          </>
        ) : (
          <>
            {mode === "sign-up" ? "Already have an account?" : "Remembered it?"}{" "}
            <Link href="/sign-in" className="font-medium text-foreground hover:underline underline-offset-4">
              Sign in
            </Link>
          </>
        )}
      </p>

      {mode === "sign-up" && (
        <p className="mt-3 text-center text-xs text-muted-foreground">
          By creating an account you agree to the{" "}
          <Link href="/terms" className="underline hover:text-foreground">
            Terms
          </Link>{" "}
          and{" "}
          <Link href="/privacy" className="underline hover:text-foreground">
            Privacy Policy
          </Link>
          .
        </p>
      )}
    </motion.div>
  );
}
