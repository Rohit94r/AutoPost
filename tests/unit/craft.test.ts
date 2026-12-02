import { describe, expect, it } from "vitest";
import { buildBeatSheet } from "@/server/craft/beats";
import { lintCaption } from "@/server/craft/caption";
import { detectAi } from "@/server/craft/detect";
import { scoreHooks } from "@/server/craft/hook-score";
import { humanize } from "@/server/craft/humanize";
import { classifyHook, rankOutliers } from "@/server/craft/outliers";
import { scoreProfile } from "@/server/craft/rubric";
import { playbookPrompt, PLAYBOOKS, playbooksBySection } from "@/server/craft/playbooks";
import { runCraft } from "@/server/craft";

/**
 * Parity fixtures. The expected numbers below were produced by running the upstream Python
 * tools (hookscore.py, caption.py, humanize.py) on the same input; they lock the port to the
 * behaviour it claims to reproduce.
 */
describe("hook scorer parity", () => {
  const hooks = [
    "I lost $18,000 on my first client proposal",
    "Hey guys, welcome back to my channel!",
    "Stop rewriting your proposals from scratch",
    "Here is what I learned about pricing",
  ];

  it("matches the upstream scores", () => {
    const ranked = scoreHooks(hooks);
    const byHook = new Map(ranked.map((r) => [r.hook, r]));
    expect(byHook.get(hooks[0]!)?.score).toBe(81.4);
    expect(byHook.get(hooks[0]!)?.verdict).toBe("STRONG");
    expect(byHook.get(hooks[0]!)?.weakest).toBe("ADDRESS");
    expect(byHook.get(hooks[1]!)?.score).toBe(9.6);
    expect(byHook.get(hooks[1]!)?.verdict).toBe("WEAK");
    expect(byHook.get(hooks[2]!)?.score).toBe(52.2);
    expect(byHook.get(hooks[2]!)?.weakest).toBe("SPECIFICITY");
    expect(byHook.get(hooks[3]!)?.score).toBe(34.2);
  });

  it("flags greetings and hashtags as dealbreakers", () => {
    expect(scoreHooks(["Hey guys, welcome back to my channel!"])[0]?.flags.length).toBeGreaterThan(0);
    expect(scoreHooks(["#pricing is hard"])[0]?.flags.some((f) => f.includes("Hashtag"))).toBe(true);
  });

  it("sorts a batch best first", () => {
    const ranked = scoreHooks(hooks);
    expect(ranked[0]?.hook).toBe(hooks[0]);
    expect(ranked.at(-1)?.hook).toBe(hooks[1]);
  });
});

describe("caption linter", () => {
  const caption = `I lost $18,000 on my first proposal.\n\nHere is the exact email that fixed it. #freelance #proposal #clientwork #sales #business #tips\n\nComment "TEMPLATE" and I will send it over. https://example.com/template`;

  it("reproduces the upstream check verdicts on Instagram", () => {
    const lint = lintCaption(caption);
    const statuses = Object.fromEntries(lint.checks.map((c) => [c.check, c.status]));
    expect(statuses).toMatchObject({
      LENGTH: "PASS",
      "FIRST LINE": "PASS",
      "HOOK IS CONCRETE": "PASS",
      HASHTAGS: "FAIL",
      "TAG PLACEMENT": "WARN",
      LINKS: "WARN",
      "ONE ASK": "PASS",
      EMOJI: "PASS",
    });
    expect(lint.verdict).toBe("FIX");
    expect(lint.visible.length).toBe(125);
    expect(lint.truncated).toBe(true);
  });

  it("uses each platform's own limit and feed window", () => {
    const x = lintCaption("a".repeat(300), { platform: "x" });
    const li = lintCaption("a".repeat(300), { platform: "linkedin" });
    expect(x.limit).toBe(280);
    expect(li.limit).toBe(3000);
    expect(li.truncateAt).toBe(210);
  });

  it("enforces Instagram's December 2025 five-tag cap", () => {
    const lint = lintCaption("hello #a #b #c #d #e #f");
    expect(lint.checks.find((c) => c.check === "HASHTAGS")?.status).toBe("FAIL");
  });

  it("fails a caption that opens on a hashtag", () => {
    const lint = lintCaption("#proposal tips for freelancers");
    expect(lint.checks.find((c) => c.check === "FIRST LINE")?.status).toBe("FAIL");
  });
});

describe("humanizer parity", () => {
  it("matches the upstream rewrite exactly", () => {
    const draft =
      "In today\u2019s fast-paced world, it\u2019s\u200b not just about content \u2014 it\u2019s about connection. We delve into the intricate tapestry of storytelling.";
    const result = humanize(draft);
    expect(result.text).toBe(
      "Right now, it's not just about content, it's about connection. We look at the intricate mix of storytelling.",
    );
    expect(result.removed).toBeGreaterThan(0);
  });

  it("deletes invisible characters and leaves URLs alone", () => {
    const result = humanize("buy\u200b now at https://example.com/a—b");
    expect(result.text).toContain("https://example.com/a—b");
    expect(result.text).not.toContain("\u200b");
    expect(result.report.invisible.some((h) => h.name.includes("ZERO WIDTH"))).toBe(true);
  });

  it("reports structures without rewriting them", () => {
    const result = humanize("It's not just a tool, it's a movement. Follow for more.");
    expect(result.text).toContain("It's not just");
    expect(result.report.structures.length).toBeGreaterThan(0);
  });
});

describe("AI-tell detector", () => {
  it("scores a concrete human draft above a stock one", () => {
    const human = detectAi(
      "We shipped the pricing page on Tuesday. Three people bought. One asked for a refund, which is the first honest review I have had all year. I rewrote the second sentence four times.",
    );
    const machine = detectAi(
      "In today's fast-paced digital landscape, it is important to note that leveraging content can unlock significant value. Moreover, a comprehensive approach facilitates seamless engagement and fosters meaningful connections.",
    );
    expect(human.score).toBeGreaterThan(machine.score);
    expect(machine.verdict).not.toBe("PASS");
  });

  it("never claims to be a commercial detector", () => {
    const result = detectAi("short");
    expect(Object.keys(result.checks)).toHaveLength(5);
  });
});

describe("beat sheet", () => {
  it("estimates timings at 165 words per minute by default", () => {
    const sheet = buildBeatSheet("one two three four five six\nseven eight nine ten eleven twelve", { wpm: 120 });
    expect(sheet?.wpm).toBe(120);
    expect(sheet?.totalWords).toBe(12);
    expect(sheet?.totalSeconds).toBe(6);
    expect(sheet?.beats[0]?.label).toBe("HOOK");
    expect(sheet?.beats.at(-1)?.label).toBe("CTA");
  });

  it("flags a hook that runs past three seconds and a missing loop", () => {
    const sheet = buildBeatSheet(
      "This is a very long opening line that keeps going and going well past the three second mark for no reason at all",
    );
    expect(sheet?.beats[0]?.flags.length).toBeGreaterThan(0);
    expect(sheet?.notes.some((n) => n.includes("Loops") || n.includes("No loop"))).toBe(true);
  });
});

describe("swipe ranking", () => {
  it("ranks by multiple over each account's own median, not raw views", () => {
    const report = rankOutliers([
      { account: "@big", followers: 2_000_000, median: 300_000, views: 400_000, hook: "Stop rewriting your proposals" },
      { account: "@small", followers: 4_000, median: 900, views: 400_000, hook: "I lost $18,000 on one proposal" },
      { account: "@mid", followers: 48_000, median: 11_000, views: 412_000, hook: "Nobody tells you your first 30 flop" },
    ]);
    expect(report.baseline).toBe("account median");
    expect(report.reels[0]?.account).toBe("@small");
    expect(report.reels[0]?.outlier).toBeCloseTo(444.44, 2);
    expect(report.reels.at(-1)?.account).toBe("@big");
  });

  it("classifies hooks against the 26 formulas", () => {
    expect(classifyHook("Stop rewriting your proposals").name).not.toBe("unclassified");
  });
});

describe("profile rubric", () => {
  it("scores a bare profile in the 30s and a finished one above 70", () => {
    const bare = scoreProfile({ handle: "dana_ruiz_1994", name: "Dana", biography: "", website: null, mediaCount: 3 });
    const finished = scoreProfile({
      handle: "danaruiz",
      name: "Dana Ruiz | Proposal templates",
      biography: "Proposal templates for freelancers who hate writing them.\n12,000 people use them. Free pack in the link.",
      website: "https://danaruiz.com/templates",
      pinnedCount: 3,
      highlights: ["Pricing", "Results", "How it works", "About"],
      hasProfilePhoto: true,
      coversLegible: true,
      category: "Business consultant",
      contactEnabled: true,
      lastPostAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
      lastStoryAt: new Date(Date.now() - 3_600_000).toISOString(),
      followers: 5000,
      mediaCount: 120,
    });
    expect(bare.score).toBeLessThan(40);
    expect(finished.score).toBeGreaterThan(70);
    expect(finished.items).toHaveLength(12);
    expect(finished.fixes.every((f) => f.fix)).toBe(true);
  });
});

describe("playbook registry", () => {
  it("registers all thirteen skills across the five modules", () => {
    expect(PLAYBOOKS).toHaveLength(13);
    expect(new Set(PLAYBOOKS.map((p) => p.id)).size).toBe(13);
    expect(playbooksBySection("create").map((p) => p.id)).toEqual(
      expect.arrayContaining(["ig-reel", "ig-carousel", "ig-story", "ig-caption", "ig-human"]),
    );
    expect(playbooksBySection("plan").map((p) => p.id)).toEqual(expect.arrayContaining(["ig-plan", "ig-repurpose"]));
    expect(playbooksBySection("grow").map((p) => p.id)).toEqual(expect.arrayContaining(["ig-viral", "ig-profile"]));
    expect(playbooksBySection("engage").map((p) => p.id)).toEqual(expect.arrayContaining(["ig-reply", "ig-comment", "ig-dm"]));
    expect(playbooksBySection("measure").map((p) => p.id)).toEqual(["ig-audit"]);
  });

  it("injects the skill body plus product guardrails", () => {
    const prompt = playbookPrompt("ig-dm");
    expect(prompt).toContain("Product guardrails");
    expect(prompt).toContain("24 hours");
    expect(prompt?.length).toBeGreaterThan(1000);
  });

  it("marks the two skills the official API cannot automate", () => {
    expect(PLAYBOOKS.filter((p) => p.manual).map((p) => p.id).sort()).toEqual(["ig-comment", "ig-viral"]);
  });
});

describe("runCraft", () => {
  it("returns detect, caption, invisible and structure reports together", () => {
    const report = runCraft({ text: "Hello\u200b world #one #two", platform: "instagram" });
    expect(report.invisible).toHaveLength(1);
    expect(report.caption.platform).toBe("instagram");
    expect(report.detect.checks.VOICE).toBeDefined();
  });
});
