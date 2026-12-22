/** Public site constants shared by metadata, sitemap, robots, feeds and JSON-LD. Safe for server components. */
export const SITE_NAME = "FLOWT";
export const SITE_TAGLINE = "Write once, publish everywhere";
export const SITE_DESCRIPTION =
  "Turn ideas and documents into accurate, natural posts. Review, schedule and publish to LinkedIn, X, Instagram and your website through official APIs; more networks are coming soon.";

export function siteUrl(): string {
  const raw =
    process.env.APP_BASE_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "") ||
    "http://localhost:3000";
  return raw.replace(/\/+$/, "");
}

export const absoluteUrl = (path = "/") => `${siteUrl()}${path.startsWith("/") ? path : `/${path}`}`;

/** Public, indexable marketing routes (also the sitemap's static entries). */
export const PUBLIC_ROUTES = ["/", "/features", "/how-it-works", "/pricing", "/blog", "/help", "/contact", "/privacy", "/terms"] as const;

/** Serialises JSON-LD safely for inline <script type="application/ld+json">. */
export const jsonLd = (data: unknown) => JSON.stringify(data).replace(/</g, "\\u003c");
