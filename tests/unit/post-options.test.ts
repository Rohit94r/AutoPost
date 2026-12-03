import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { autoSplitThread, joinThread, resolveIgFormat, splitThread, validateMedia, validateText, xWeightedLength } from "@/lib/platforms";
import { verifyHubSignature } from "@/server/meta/webhooks";
import { matchesKeyword, renderDelivery } from "@/server/messaging/service";
import { parseLinkPreview } from "@/server/platforms/link-preview";
import { excerptOf, hashtagsOf, postUrlFrom, websiteSlug, websiteTitle } from "@/server/platforms/webhook";

const img = { kind: "image" as const, mimeType: "image/jpeg" };
const vid = { kind: "video" as const, mimeType: "video/mp4" };

describe("X threads", () => {
  it("splits on --- lines and joins back", () => {
    expect(splitThread("One\n---\nTwo\n\n---\n\nThree")).toEqual(["One", "Two", "Three"]);
    expect(splitThread("No separators — just one post")).toEqual(["No separators — just one post"]);
    expect(splitThread(joinThread(["a", "b"]))).toEqual(["a", "b"]);
  });

  it("auto-splits long text into posts under the limit without breaking words", () => {
    const sentence = "Shipping small changes every day beats one big launch a quarter. ";
    const text = `${sentence.repeat(6)}\n\n${sentence.repeat(5)}`;
    const parts = autoSplitThread(text, 280);
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) expect(xWeightedLength(p)).toBeLessThanOrEqual(280);
    expect(parts.join(" ").replace(/\s+/g, " ").trim()).toBe(text.replace(/\s+/g, " ").trim());
    expect(parts.every((p) => !/\S-$/.test(p) && /[.!?]$/.test(p))).toBe(true);
  });

  it("hard-cuts a single word longer than a post", () => {
    const parts = autoSplitThread("x".repeat(600), 280);
    expect(parts.map((p) => p.length)).toEqual([280, 280, 40]);
  });

  it("validates each post of a thread instead of the total", () => {
    const ok = joinThread(["a".repeat(270), "b".repeat(270), "c".repeat(270)]);
    expect(validateText("x", ok).filter((i) => i.level === "error")).toEqual([]);
    const bad = joinThread(["fine", "d".repeat(281)]);
    expect(validateText("x", bad).find((i) => i.code === "too_long")?.message).toMatch(/Post 2 of 2/);
  });
});

describe("Instagram formats", () => {
  it("resolves the post type from the choice and the media", () => {
    expect(resolveIgFormat(undefined, [img])).toBe("feed");
    expect(resolveIgFormat("auto", [vid])).toBe("reel");
    expect(resolveIgFormat("feed", [img, vid])).toBe("carousel");
    expect(resolveIgFormat("story", [img])).toBe("story");
  });

  it("validates carousels, stories and reels", () => {
    expect(validateMedia("instagram", [img, vid, img])).toEqual([]); // mixed carousel is fine
    expect(validateMedia("instagram", Array(11).fill(img)).some((i) => i.code === "too_many_items")).toBe(true);
    expect(validateMedia("instagram", [img, img], { igFormat: "story" }).some((i) => i.code === "story_one_file")).toBe(true);
    expect(validateMedia("instagram", [img], { igFormat: "reel" }).some((i) => i.code === "reel_needs_video")).toBe(true);
    expect(validateMedia("instagram", [vid], { igFormat: "reel" })).toEqual([]);
  });

  it("warns that stories have no caption and caps hashtags at 5", () => {
    expect(validateText("instagram", "caption", { mediaCount: 1, options: { igFormat: "story" } }).some((i) => i.code === "story_caption")).toBe(true);
    expect(validateText("instagram", "", { mediaCount: 1, options: { igFormat: "story" } }).filter((i) => i.level === "error")).toEqual([]);
    expect(validateText("instagram", "#a #b #c #d #e #f", { mediaCount: 1 }).some((i) => i.code === "too_many_hashtags")).toBe(true);
  });
});

describe("LinkedIn media and first comments", () => {
  it("allows up to 20 images but not mixed with video", () => {
    expect(validateMedia("linkedin", Array(20).fill(img))).toEqual([]);
    expect(validateMedia("linkedin", Array(21).fill(img)).some((i) => i.code === "too_many_images")).toBe(true);
    expect(validateMedia("linkedin", [img, vid]).some((i) => i.code === "mixed_media")).toBe(true);
  });

  it("limits the first comment per platform", () => {
    expect(validateText("linkedin", "Post", { options: { firstComment: "a".repeat(1251) } }).some((i) => i.code === "first_comment_too_long")).toBe(true);
    expect(validateText("x", "Post", { options: { firstComment: "a".repeat(280) } }).some((i) => i.code === "first_comment_too_long")).toBe(false);
  });
});

describe("keyword DMs", () => {
  it("matches whole words in any case", () => {
    expect(matchesKeyword("GUIDE please!", ["guide"])).toBe(true);
    expect(matchesKeyword("send the guidelines", ["guide"])).toBe(false);
    expect(matchesKeyword("Prix? 💸", ["prix"])).toBe(true);
    expect(matchesKeyword("nothing here", [])).toBe(false);
  });

  it("fills in the name and places the link", () => {
    expect(renderDelivery({ message: "{name}, here it is: {link}", link: "https://x.dev/g" }, { name: "@ana" })).toBe("ana, here it is: https://x.dev/g");
    expect(renderDelivery({ message: "Here you go.", link: "https://x.dev/g" }, { name: null })).toBe("Here you go.\n\nhttps://x.dev/g");
    expect(renderDelivery({ message: "{name}, enjoy" }, { name: null })).toBe("enjoy");
  });
});

describe("website helpers", () => {
  it("builds stable slugs, titles and post links", () => {
    const id = "0f2c9a1e-1111-2222-3333-444455556666";
    expect(websiteSlug("Hello, World! Ünïcode", id)).toBe("hello-world-unicode-0f2c9a");
    expect(websiteTitle("Untitled post", "First line\nmore")).toBe("First line");
    expect(websiteTitle("My launch", "x")).toBe("My launch");
    expect(postUrlFrom("https://me.dev/blog/{slug}", "a-b", id)).toBe("https://me.dev/blog/a-b");
    expect(postUrlFrom(undefined, "a", id)).toBeNull();
    expect(hashtagsOf("Ship it #Build #build #ai")).toEqual(["build", "ai"]);
    expect(excerptOf("a ".repeat(200), 20)).toHaveLength(20);
  });
});

describe("webhook signatures and link previews", () => {
  it("verifies X-Hub-Signature-256 against any configured secret", () => {
    const body = '{"object":"instagram"}';
    const sig = `sha256=${createHmac("sha256", "s2").update(body).digest("hex")}`;
    expect(verifyHubSignature(body, sig, ["s1", "s2"])).toBe(true);
    expect(verifyHubSignature(body, sig, ["s1"])).toBe(false);
    expect(verifyHubSignature(`${body} `, sig, ["s2"])).toBe(false);
    expect(verifyHubSignature(body, null, ["s2"])).toBe(false);
  });

  it("reads Open Graph data in either attribute order", () => {
    const html = `<html><head><title>Fallback</title>
      <meta content="The real title &amp; more" property="og:title">
      <meta property="og:description" content="Short summary">
      <meta property="og:image" content="/img/card.png"></head></html>`;
    expect(parseLinkPreview(html, "https://site.dev/post")).toEqual({
      url: "https://site.dev/post",
      title: "The real title & more",
      description: "Short summary",
      image: "https://site.dev/img/card.png",
    });
    expect(parseLinkPreview("<title> Only title </title>", "https://a.dev").title).toBe("Only title");
  });
});
