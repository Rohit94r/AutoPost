import { blogPosts } from "@/data/blog-posts";
import { getPosts } from "@/lib/aentazo";
import { absoluteUrl, SITE_NAME } from "@/lib/site";

export const revalidate = 3600;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export async function GET() {
  let items = blogPosts.map((p) => ({ slug: p.slug, title: p.title, excerpt: p.excerpt, date: p.publishedAt }));
  if (process.env.AENTAZO_API_KEY) {
    try {
      const res = await getPosts({ limit: 50 });
      if (res?.items?.length) {
        items = res.items
          .filter((p) => p.slug)
          .map((p) => ({ slug: p.slug, title: String(p.title ?? "Untitled"), excerpt: String(p.excerpt ?? p.summary ?? ""), date: String(p.publishedAt ?? p.createdAt ?? "") }));
      }
    } catch {
      // bundled posts
    }
  }
  const body = items
    .map((i) => {
      const d = new Date(i.date);
      return `<item><title>${esc(i.title)}</title><link>${absoluteUrl(`/blog/${i.slug}`)}</link><guid isPermaLink="true">${absoluteUrl(`/blog/${i.slug}`)}</guid><description>${esc(i.excerpt)}</description>${Number.isNaN(d.getTime()) ? "" : `<pubDate>${d.toUTCString()}</pubDate>`}</item>`;
    })
    .join("");
  const xml = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>${SITE_NAME} journal</title><link>${absoluteUrl("/blog")}</link><description>Ideas for smarter publishing</description>${body}</channel></rss>`;
  return new Response(xml, { headers: { "content-type": "application/rss+xml; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
