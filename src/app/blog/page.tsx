import React from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Header } from "@/components/marketing/Header";
import { Footer } from "@/components/marketing/Footer";
import { blogPosts as staticBlogPosts } from "@/data/blog-posts";
import { getPosts, type AentazoPost } from "@/lib/aentazo";

export const metadata = {
  title: "Blog",
  description: "Practical writing on multi-platform publishing, document-to-post workflows and honest social automation.",
  alternates: { canonical: "/blog", types: { "application/rss+xml": "/blog/rss.xml" } },
};
export const revalidate = 300;

function formatDate(value?: string) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function mapAentazoPost(p: AentazoPost) {
  return {
    slug: p.slug,
    title: (p.title as string) || "Untitled",
    excerpt: (p.excerpt as string) || (p.summary as string) || "",
    category: (p.category as string) || "Article",
    readingTime: (p.readingTime as string) || "",
    publishedAt: formatDate((p.publishedAt as string) || (p.createdAt as string)),
    author: (p.author as string) || "FLOWT Editorial",
  };
}

export default async function BlogPage() {
  let posts = staticBlogPosts.map((p) => ({
    slug: p.slug,
    title: p.title,
    excerpt: p.excerpt,
    category: p.category,
    readingTime: p.readingTime,
    publishedAt: p.publishedAt,
    author: p.author,
  }));

  if (process.env.AENTAZO_API_KEY) {
    try {
      const res = await getPosts({ limit: 50 });
      if (res?.items?.length) {
        posts = res.items.map(mapAentazoPost);
      }
    } catch (e) {
      console.error("Aentazo getPosts failed, falling back to static posts", e);
    }
  }

  return (
    <div className="min-h-dvh bg-site text-foreground">
      <Header />

      <main className="mx-auto max-w-(--site-width) px-4 pt-14 pb-24 sm:px-6 sm:pt-20 lg:px-8">
        <div className="mb-12 max-w-3xl">
          <p className="font-mono text-xs tracking-wider text-muted-foreground uppercase">FLOWT journal</p>
          <h1 className="mt-3 font-display text-[2.5rem] leading-[1.06] font-[430] tracking-[-0.03em] sm:text-6xl">
            Ideas for smarter publishing.
          </h1>
          <p className="mt-4 text-lg text-muted-foreground">
            Notes on content workflows, channel strategy, safe automation, and building trust while publishing at speed.
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {posts.map((post) => (
            <article
              key={post.slug}
              className="flex h-full flex-col rounded-2xl border border-border/70 bg-card p-6 shadow-border transition-shadow hover:shadow-border-hover"
            >
              <div className="mb-4 flex items-center justify-between font-mono text-[11px] tracking-wider text-muted-foreground uppercase">
                <span>{post.category}</span>
                <span>{post.readingTime}</span>
              </div>
              <h2 className="font-display text-2xl leading-snug text-foreground">
                <Link href={`/blog/${post.slug}`} className="hover:underline underline-offset-4">
                  {post.title}
                </Link>
              </h2>
              <p className="mt-3 flex-1 text-sm leading-relaxed text-muted-foreground">{post.excerpt}</p>
              <div className="mt-6 flex items-center justify-between border-t border-border/60 pt-4 text-xs text-muted-foreground">
                <span>{post.publishedAt}</span>
                <Link
                  href={`/blog/${post.slug}`}
                  className="inline-flex items-center gap-1.5 font-medium text-foreground hover:underline underline-offset-4"
                >
                  Read article <ArrowRight className="size-3.5" />
                </Link>
              </div>
            </article>
          ))}
        </div>
      </main>

      <Footer />
    </div>
  );
}
