"use client";

import React, { useState, useId } from "react";
import { plans, planFeatures } from "@/data/plans";
import { Check, ArrowRight } from "lucide-react";

export default function Pricing() {
  const [period, setPeriod] = useState<"month" | "year">("month");
  const [planIndex, setPlanIndex] = useState(0);
  const id = useId();

  const currentPlan = plans[planIndex];
  const currentPrice = currentPlan.prices[period];
  const isYearly = period === "year";
  const numPlans = plans.length;
  const k = numPlans - 1;
  const S = (100 - 4 * k) / numPlans;
  const stepWidth = S + 4;

  return (
    <section className="scroll-mt-16" id="pricing">
      <div className="mx-auto max-w-(--site-width) px-4 py-20 sm:px-6 sm:py-28 lg:px-8">
        <header className="max-w-2xl mx-auto text-center mb-12 sm:mb-14">
          <h2 className="font-display text-[2.5rem] leading-[1.04] font-[420] tracking-[-0.02em] text-balance sm:text-5xl">
            Every feature, on every plan
          </h2>
          <p className="mt-4 text-pretty text-muted-foreground sm:text-lg">
            Plans grow with the emails you send, not dormant subscribers. Cancel anytime.
          </p>
        </header>

        <div className="flex flex-col gap-4">
          <div className="grid overflow-hidden rounded-3xl bg-card shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_2px_4px_rgb(0_0_0/0.03),0_24px_48px_-24px_rgb(0_0_0/0.16)] lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] dark:shadow-border">
            {/* Left side: Slider and selection */}
            <div className="@container flex flex-col p-6 sm:p-9">
              <div className="flex flex-col-reverse items-start gap-8 @sm:flex-row @sm:flex-wrap @sm:items-center @sm:justify-between @sm:gap-4">
                <label htmlFor={`${id}-emails`} className="text-sm font-medium">
                  Emails a month
                </label>
                <fieldset className="inline-flex items-center gap-1 rounded-xl bg-muted/70 p-1">
                  <legend className="sr-only">Billing</legend>
                  <label
                    className={`flex h-8 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm font-medium whitespace-nowrap transition-[color,background-color,box-shadow] duration-150 select-none ${
                      period === "month"
                        ? "bg-background text-foreground shadow-border dark:bg-muted"
                        : "text-muted-foreground hover:text-foreground"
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
                    className={`flex h-8 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm font-medium whitespace-nowrap transition-[color,background-color,box-shadow] duration-150 select-none ${
                      period === "year"
                        ? "bg-background text-foreground shadow-border dark:bg-muted"
                        : "text-muted-foreground hover:text-foreground"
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
                    <span className="text-xs font-normal text-emerald-600 dark:text-emerald-400">
                      2 months free
                    </span>
                  </label>
                </fieldset>
              </div>

              <p className="mt-3 font-display text-6xl leading-none font-[440] tracking-[-0.03em] tabular-nums @sm:mt-8 sm:text-7xl">
                {currentPlan.emails}
              </p>
              <p className="mt-3 text-sm text-muted-foreground tabular-nums">
                For up to <span className="font-medium text-foreground">{currentPlan.subscribers}</span> subscribers
              </p>

              <div className="mt-auto pt-8">
                {/* Bar chart buttons */}
                <div aria-hidden="true" className="relative h-32 sm:h-36">
                  {plans.map((p, idx) => {
                    const isSelected = idx === planIndex;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        tabIndex={-1}
                        onClick={() => setPlanIndex(idx)}
                        style={{
                          left: `${idx * stepWidth}%`,
                          width: `${S}%`,
                          height: `${100 * Math.max(p.bar, 0.28)}%`,
                        }}
                        className={`absolute bottom-0 flex justify-center rounded-t-xl pt-2 text-[10px] font-semibold tracking-tight tabular-nums transition-colors duration-200 @2xs:text-[11px] @sm:text-xs @sm:tracking-normal ${
                          isSelected
                            ? "bg-foreground text-background"
                            : "bg-foreground/[0.07] text-muted-foreground hover:bg-foreground/[0.12]"
                        }`}
                      >
                        {p.prices[period].price}
                      </button>
                    );
                  })}
                </div>

                {/* Range input slider */}
                <input
                  id={`${id}-emails`}
                  type="range"
                  min={0}
                  max={k}
                  step={1}
                  value={planIndex}
                  onChange={(e) => setPlanIndex(Number(e.target.value))}
                  aria-valuetext={`${currentPlan.emails} emails a month, the ${currentPlan.name} plan`}
                  style={{
                    ["--ratio" as string]: planIndex / k,
                    marginLeft: `calc(${S / 2}% - 0.875rem)`,
                    width: `calc(${100 - S}% + 1.75rem)`,
                  }}
                  className="slider-plans mt-3"
                />

                {/* Step labels */}
                <div className="relative mt-2 h-8">
                  {plans.map((p, idx) => (
                    <button
                      key={p.id}
                      type="button"
                      tabIndex={-1}
                      aria-label={`${p.emails} emails a month`}
                      onClick={() => setPlanIndex(idx)}
                      style={{ left: `${S / 2 + idx * stepWidth}%` }}
                      className={`absolute top-0 flex h-8 -translate-x-1/2 items-center rounded-md px-1.5 text-xs font-medium tabular-nums transition-colors duration-150 ${
                        idx === planIndex ? "text-foreground" : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {p.emailsShort}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Right side: Plan summary, cost, checklist, checkout */}
            <div className="flex flex-col border-t border-border/70 bg-muted/40 p-6 sm:p-9 lg:border-t-0 lg:border-l">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                <p className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                  {currentPlan.name}
                </p>
                <p className="rounded-full bg-foreground/[0.06] px-2.5 py-0.5 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                  {currentPrice.perThousand} per 1,000 emails
                </p>
              </div>

              <p className="mt-3 flex items-baseline gap-1.5 tabular-nums">
                <span className="text-5xl font-semibold tracking-tight">
                  {currentPrice.price}
                </span>
                <span className="text-muted-foreground">/{isYearly ? "year" : "month"}</span>
              </p>
              <p className="mt-1.5 h-5 text-sm text-muted-foreground tabular-nums">
                {isYearly ? `${currentPrice.monthly} a month, billed yearly` : "Billed monthly"}
              </p>

              <div className="mt-6 border-t border-border/70 pt-6">
                <p className="text-xs font-medium text-muted-foreground">Every plan includes</p>
                <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-[13px]">
                  {planFeatures.map((feat) => (
                    <li key={feat} className="flex items-center gap-2">
                      <Check className="size-3.5 shrink-0 text-muted-foreground" strokeWidth={2.5} />
                      {feat}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-auto pt-8">
                <a
                  href={currentPrice.href}
                  className="group/button inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary px-5 text-[15px] font-medium text-primary-foreground shadow-sm transition-[color,background-color,box-shadow,scale] duration-150 ease-out hover:bg-primary/80 active:scale-[0.98]"
                >
                  Subscribe
                  <ArrowRight className="size-4 shrink-0 transition-transform duration-150 group-hover/button:translate-x-0.5" />
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

