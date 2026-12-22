"use client";

import React, { useId, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { PLANS, type PlanId } from "@/lib/plans";
import { formatBytes } from "@/lib/utils";
import { ContactForm } from "./ContactForm";

const PLAN_TIERS: {
  id: PlanId;
  monthly: number;
  yearly: number;
  bar: number;
}[] = [
  { id: "free", monthly: 0, yearly: 0, bar: 0.34 },
  { id: "pro", monthly: 19, yearly: 15, bar: 0.65 },
  { id: "team", monthly: 49, yearly: 39, bar: 1 },
];

export function PricingSection({ billingLive = false }: { billingLive?: boolean }) {
  const [period, setPeriod] = useState<"month" | "year">("month");
  const [planIndex, setPlanIndex] = useState(1);
  const id = useId();

  const tier = PLAN_TIERS[planIndex] ?? PLAN_TIERS[0]!;
  const plan = PLANS[tier.id];
  const price = period === "month" ? tier.monthly : tier.yearly;

  const features = [
    `${plan.limits.publishingJobsPerMonth.toLocaleString()} publishing jobs / month`,
    `${plan.limits.aiRequestsPerMonth.toLocaleString()} AI draft & reply requests`,
    `${plan.limits.documentsPerMonth.toLocaleString()} document extractions / month`,
    `Up to ${plan.limits.connectedAccounts} connected accounts`,
    `${formatBytes(plan.limits.storageBytes)} media & document storage`,
    `${plan.limits.members} workspace ${plan.limits.members === 1 ? "member" : "members"}`,
  ];

  return (
    <section id="pricing" className="scroll-mt-14 border-t border-border/60 bg-site">
      <div className="mx-auto max-w-(--site-width) px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        <header className="mx-auto mb-8 max-w-2xl text-center">
          <h2 className="font-display text-3xl leading-[1.08] font-[420] tracking-[-0.02em] text-balance sm:text-5xl">
            Simple plans that scale with you
          </h2>
          <p className="mt-3 text-pretty text-muted-foreground sm:text-base">
            {billingLive ? "Start free and upgrade when your volume grows. Payments are handled by Stripe; cancel anytime from the billing portal." : "FLOWT is free during beta. Paid plans and billing are not live yet; the limits below are what each tier will include."}
          </p>
        </header>

        <div className="grid overflow-hidden rounded-3xl border border-border/70 bg-card shadow-[0_0_0_1px_rgb(0_0_0/0.04),0_20px_48px_-24px_rgb(0_0_0/0.14)] lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
          {/* Left: Interactive plan selector */}
          <div className="flex flex-col p-6 sm:p-9">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <label htmlFor={`${id}-plan`} className="text-sm font-medium text-foreground">
                Select plan tier
              </label>
              <fieldset className="inline-flex items-center gap-1 rounded-xl bg-muted/70 p-1">
                <legend className="sr-only">Billing period</legend>
                <label
                  className={`flex h-8 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm font-medium whitespace-nowrap transition-all select-none ${
                    period === "month" ? "bg-background text-foreground shadow-border" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <input
                    type="radio"
                    name={`${id}-period`}
                    value="month"
                    checked={period === "month"}
                    onChange={() => setPeriod("month")}
                    className="sr-only"
                  />
                  Monthly
                </label>
                <label
                  className={`flex h-8 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm font-medium whitespace-nowrap transition-all select-none ${
                    period === "year" ? "bg-background text-foreground shadow-border" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <input
                    type="radio"
                    name={`${id}-period`}
                    value="year"
                    checked={period === "year"}
                    onChange={() => setPeriod("year")}
                    className="sr-only"
                  />
                  Yearly
                  <span className="text-xs font-normal text-muted-foreground">planned</span>
                </label>
              </fieldset>
            </div>

            <p className="mt-6 font-display text-5xl leading-none font-[440] tracking-[-0.03em] tabular-nums sm:text-6xl">
              {plan.name}
            </p>
            <p className="mt-2.5 text-sm text-muted-foreground">{plan.description}</p>

            {/* Interactive bar chart */}
            <div className="mt-auto pt-8">
              <div className="grid h-32 grid-cols-3 items-end gap-3">
                {PLAN_TIERS.map((t, idx) => {
                  const isSelected = idx === planIndex;
                  const tPrice = period === "month" ? t.monthly : t.yearly;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setPlanIndex(idx)}
                      style={{ height: `${Math.round(t.bar * 100)}%` }}
                      className={`flex flex-col items-center justify-start rounded-t-xl pt-2.5 text-xs font-semibold tabular-nums transition-colors duration-200 ${
                        isSelected
                          ? "bg-foreground text-background"
                          : "bg-foreground/[0.07] text-muted-foreground hover:bg-foreground/[0.12]"
                      }`}
                    >
                      <span>{tPrice === 0 ? "Free" : `$${tPrice}/mo`}</span>
                      <span className="mt-0.5 text-[10px] font-normal opacity-75">{PLANS[t.id].name}</span>
                    </button>
                  );
                })}
              </div>
              <input
                id={`${id}-plan`}
                type="range"
                min={0}
                max={PLAN_TIERS.length - 1}
                step={1}
                value={planIndex}
                onChange={(e) => setPlanIndex(Number(e.target.value))}
                className="mt-3 w-full accent-foreground"
              />
            </div>
          </div>

          {/* Right: Price & included limits */}
          <div className="flex flex-col justify-between border-t border-border/60 bg-site/70 p-6 sm:p-9 lg:border-t-0 lg:border-l">
            <div>
              <div className="flex items-baseline gap-1.5">
                {billingLive ? (
                  <>
                    <span className="font-display text-5xl tracking-tight tabular-nums text-foreground">{price === 0 ? "$0" : `$${price}`}</span>
                    <span className="text-sm text-muted-foreground">/ month</span>
                  </>
                ) : (
                  <>
                    <span className="font-display text-5xl tracking-tight text-foreground">Free</span>
                    <span className="text-sm text-muted-foreground">during beta</span>
                  </>
                )}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {price === 0 ? "No card required" : billingLive ? (period === "year" ? "Billed annually" : "Billed monthly, cancel anytime") : `Planned price: $${price}/mo${period === "year" ? " billed annually" : ""}. Not charged today; there is no checkout yet.`}
              </p>

              <ul className="mt-6 space-y-2.5">
                {features.map((f) => (
                  <li key={f} className="flex items-center gap-2.5 text-sm text-foreground">
                    <span className="grid size-4.5 shrink-0 place-items-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                      <Check className="size-3" />
                    </span>
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
            </div>

            <Link
              href="/sign-up"
              className="mt-8 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/85"
            >
              Start free
              <ArrowRight className="size-4" />
            </Link>
            {price > 0 && !billingLive && (
              <div className="mt-4">
                <p className="mb-2 text-xs text-muted-foreground">Want to know when {plan.name} opens?</p>
                <ContactForm kind="plan_interest" />
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
