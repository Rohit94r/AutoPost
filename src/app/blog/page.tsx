import React from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Header } from "@/components/marketing/Header";
import { Footer } from "@/components/marketing/Footer";
import { blogPosts } from "@/data/blog-posts";

export const metadata = { title: "Blog" };

export default function BlogPage() {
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
          {blogPosts.map((post) => (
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
