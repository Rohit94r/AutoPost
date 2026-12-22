import type { MetadataRoute } from "next";
import { blogPosts } from "@/data/blog-posts";
import { getPosts } from "@/lib/aentazo";
import { absoluteUrl, PUBLIC_ROUTES } from "@/lib/site";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const entries: MetadataRoute.Sitemap = PUBLIC_ROUTES.map((path) => ({
    url: absoluteUrl(path),
    changeFrequency: path === "/" || path === "/blog" ? "weekly" : "monthly",
    priority: path === "/" ? 1 : 0.7,
  }));

  let slugs = blogPosts.map((p) => ({ slug: p.slug, date: new Date(p.publishedAt) }));
  if (process.env.AENTAZO_API_KEY) {
    try {
      const res = await getPosts({ limit: 50 });
      if (res?.items?.length) {
        slugs = res.items
          .filter((p) => p.slug)
          .map((p) => ({ slug: p.slug, date: new Date(String(p.publishedAt ?? p.createdAt ?? "")) }));
      }
    } catch {
      // fall back to bundled posts
    }
  }
  for (const { slug, date } of slugs) {
    entries.push({
      url: absoluteUrl(`/blog/${slug}`),
      lastModified: Number.isNaN(date.getTime()) ? undefined : date,
      changeFrequency: "monthly",
      priority: 0.6,
    });
  }
  return entries;
}
