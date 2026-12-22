import { describe, expect, it } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { assertSameOrigin } from "@/server/http/handler";
import { jsonLd } from "@/lib/site";

const req = (headers: Record<string, string>, method = "POST") =>
  new Request("http://localhost:3000/api/v1/x", { method, headers });

describe("assertSameOrigin", () => {
  it("allows same-origin mutations and any GET", () => {
    expect(() => assertSameOrigin(req({ origin: "http://localhost:3000", "sec-fetch-site": "same-origin" }))).not.toThrow();
    expect(() => assertSameOrigin(req({}, "GET"))).not.toThrow();
  });
  it("rejects missing, foreign and cross-site origins", () => {
    expect(() => assertSameOrigin(req({}))).toThrow();
    expect(() => assertSameOrigin(req({ origin: "https://evil.example" }))).toThrow();
    expect(() => assertSameOrigin(req({ origin: "http://localhost:3000", "sec-fetch-site": "cross-site" }))).toThrow();
  });
});

describe("SEO routes", () => {
  it("robots hides the app and API but exposes the sitemap", () => {
    const r = robots();
    const rule = Array.isArray(r.rules) ? r.rules[0] : r.rules;
    expect(rule?.disallow).toEqual(expect.arrayContaining(["/api/", "/dashboard", "/admin"]));
    expect(r.sitemap).toMatch(/\/sitemap\.xml$/);
  });
  it("sitemap lists static pages and blog posts", async () => {
    const urls = (await sitemap()).map((e) => e.url);
    expect(urls.some((u) => u.endsWith("/features"))).toBe(true);
    expect(urls.some((u) => u.includes("/blog/"))).toBe(true);
    expect(urls.some((u) => u.includes("/dashboard"))).toBe(false);
  });
  it("jsonLd escapes script-closing sequences", () => {
    expect(jsonLd({ a: "</script><b>" })).not.toContain("</script>");
  });
});

describe("utm", () => {
  it("adds utm params without overwriting existing ones", async () => {
    const { applyUtm } = await import("@/lib/utm");
    expect(applyUtm("https://e.com/p?utm_source=mine", { source: "linkedin", medium: "social", campaign: "x" })).toBe("https://e.com/p?utm_source=mine&utm_medium=social&utm_campaign=x");
    expect(applyUtm("not a url", { source: "a" })).toBe("not a url");
    expect(applyUtm("javascript:alert(1)", { source: "a" })).toBe("javascript:alert(1)");
  });
});

describe("csv writer", () => {
  it("quotes cells and neutralises spreadsheet formulas", async () => {
    const { toCsv } = await import("@/lib/csv");
    expect(toCsv([["a", 'b,"c"', null, 5], ["=HYPERLINK(1)", "-2+3", "@x", -4]])).toBe('a,"b,""c""",,5\r\n\'=HYPERLINK(1),\'-2+3,\'@x,-4\r\n');
  });
});
