import hooks from "@/data/craft/hooks.json";
import type { OutlierRow, RankedOutlier, SwipeReport } from "@/lib/craft";
import { scoreHook } from "./hook-score";

/**
 * Port of swipe.py from the MIT-licensed instagram-agent-skill.
 *
 * The correction this makes: raw views are not evidence. A 2,000,000-follower account doing
 * 400,000 views had a quiet day; a 4,000-follower account doing 400,000 found something.
 * Ranking is the multiple over each account's own baseline, which is the only version of
 * "went viral" that tells you anything you can copy.
 */

interface HookFormula {
  id: number;
  name: string;
  match: string;
  compiled: RegExp | null;
}

const FORMULAS: HookFormula[] = (() => {
  const byId = new Map(hooks.hooks.map((h) => [h.id, h]));
  const order: number[] = hooks.classify_order ?? hooks.hooks.map((h) => h.id);
  return order
    .map((id) => byId.get(id))
    .filter((h): h is (typeof hooks.hooks)[number] => Boolean(h))
    .map((h) => {
      let compiled: RegExp | null = null;
      try {
        compiled = new RegExp(h.match, "i");
      } catch {
        compiled = null;
      }
      return { id: h.id, name: h.name, match: h.match, compiled };
    });
})();

export const HOOK_FORMULAS = hooks.hooks;

export function classifyHook(hook: string): { id: number | null; name: string } {
  for (const f of FORMULAS) {
    if (f.compiled?.test(hook)) return { id: f.id, name: f.name };
  }
  return { id: null, name: "unclassified" };
}

const median = (values: number[]): number | null => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
};

const round1 = (n: number) => Math.round(n * 10) / 10;

export function rankOutliers(rows: OutlierRow[]): SwipeReport {
  const usable = rows.filter((r) => r.views > 0 && r.hook?.trim());
  const usedMedian = usable.some((r) => r.median && r.median > 0);

  const reels: RankedOutlier[] = usable.map((r) => {
    const baseline = r.median && r.median > 0 ? r.median : r.followers && r.followers > 0 ? r.followers : 0;
    const { id, name } = classifyHook(r.hook);
    const scored = scoreHook(r.hook);
    return {
      ...r,
      baseline,
      outlier: baseline ? Math.round((r.views / baseline) * 100) / 100 : null,
      formulaId: id,
      formula: name,
      words: (r.hook.match(/[A-Za-z0-9$%'’-]+/g) ?? []).length,
      hookScore: scored.score,
      hookVerdict: scored.verdict,
    };
  });

  reels.sort((a, b) => (b.outlier ?? 0) - (a.outlier ?? 0));
  const third = Math.max(1, Math.floor(reels.length / 3));
  const top = reels.slice(0, third);
  const bottom = reels.slice(-third);

  const counts = new Map<string, number>();
  for (const r of top) counts.set(r.formula, (counts.get(r.formula) ?? 0) + 1);

  const med = (items: RankedOutlier[], key: "hookScore" | "words") => {
    const values = items.map((i) => i[key]).filter((v): v is number => v != null);
    return values.length ? round1(median(values) ?? 0) : null;
  };

  return {
    baseline: usedMedian ? "account median" : "follower count",
    n: reels.length,
    accounts: new Set(reels.map((r) => r.account)).size,
    reels,
    topFormulas: [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([formula, count]) => ({ formula, count })),
    topHookScore: med(top, "hookScore"),
    bottomHookScore: med(bottom, "hookScore"),
    topWords: med(top, "words"),
    bottomWords: med(bottom, "words"),
    unclassified: reels.filter((r) => r.formula === "unclassified").length,
  };
}

export function swipeMarkdown(report: SwipeReport): string {
  const lines = ["# Swipe file", "", `${report.n} reels across ${report.accounts} accounts. Ranked by multiple over ${report.baseline}.`, ""];
  for (const r of report.reels) {
    lines.push(`## ${r.outlier ? `${r.outlier.toFixed(1)}x` : "?"}  ${r.formula}  (${r.account})`);
    lines.push(`- views: ${r.views.toLocaleString("en-US")}  baseline: ${r.baseline.toLocaleString("en-US")}`);
    lines.push(`- hook score: ${r.hookScore ?? "n/a"}  words: ${r.words}`);
    lines.push(`- hook: "${r.hook}"`);
    if (r.url) lines.push(`- source: ${r.url}`);
    lines.push("");
  }
  return lines.join("\n") + "\n";
}
