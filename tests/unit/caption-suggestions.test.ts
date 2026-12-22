import { describe, expect, it } from "vitest";
import { captionSuggestionsOutput } from "@/server/ai/schemas";

const variant = { platform: "linkedin", text: "Hello", hashtags: [] };

describe("captionSuggestionsOutput", () => {
  it("accepts suggestions and defaults hashtags", () => {
    const r = captionSuggestionsOutput.parse({ suggestions: [{ angle: "Story", idea: "A short idea", variants: [{ platform: "x", text: "hi" }] }] });
    expect(r.suggestions[0]!.variants[0]!.hashtags).toEqual([]);
  });
  it("rejects empty lists, unknown platforms and oversized ideas", () => {
    expect(captionSuggestionsOutput.safeParse({ suggestions: [] }).success).toBe(false);
    expect(captionSuggestionsOutput.safeParse({ suggestions: [{ angle: "A", idea: "b", variants: [{ ...variant, platform: "nope" }] }] }).success).toBe(false);
    expect(captionSuggestionsOutput.safeParse({ suggestions: [{ angle: "A", idea: "x".repeat(601), variants: [variant] }] }).success).toBe(false);
  });
  it("allows at most five suggestions", () => {
    const s = { angle: "A", idea: "b", variants: [variant] };
    expect(captionSuggestionsOutput.safeParse({ suggestions: Array(6).fill(s) }).success).toBe(false);
  });
});
