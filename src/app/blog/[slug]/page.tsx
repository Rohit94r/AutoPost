import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Header } from "@/components/marketing/Header";
import { Footer } from "@/components/marketing/Footer";
import { CtaBanner } from "@/components/marketing/FaqAndCta";
import { blogPosts } from "@/data/blog-posts";

export const metadata = { title: "Blog article" };

export async function generateStaticParams() {
  return blogPosts.map((post) => ({ slug: post.slug }));
}

export default async function BlogPostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = blogPosts.find((item) => item.slug === slug);

  if (!post) {
    notFound();
  }

  return (
    <div className="min-h-dvh bg-site text-foreground">
      <Header />

      <main className="mx-auto max-w-3xl px-4 pt-12 pb-16 sm:px-6 sm:pt-16 lg:px-8">
        <Link
          href="/blog"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" /> Back to journal
        </Link>

        <article className="mt-8">
          <p className="font-mono text-xs tracking-wider text-muted-foreground uppercase">{post.category}</p>
          <h1 className="mt-3 font-display text-4xl leading-[1.08] font-[430] tracking-[-0.025em] text-foreground sm:text-5xl">
            {post.title}
          </h1>
          <div className="mt-4 flex flex-wrap items-center gap-3 font-mono text-xs text-muted-foreground">
            <span>{post.author}</span>
            <span>&middot;</span>
            <span>{post.publishedAt}</span>
            <span>&middot;</span>
            <span>{post.readingTime}</span>
          </div>

          <div className="mt-8 rounded-2xl border border-border/70 bg-card p-6 shadow-border">
            <p className="font-display text-xl italic text-foreground">{post.hero}</p>
          </div>

          <div className="mt-10 space-y-8">
            {post.sections.map((section) => (
              <section key={section.heading}>
                <h2 className="font-display text-2xl tracking-tight text-foreground sm:text-3xl">{section.heading}</h2>
                <div className="mt-3 space-y-4 text-[16px] leading-relaxed text-muted-foreground">
                  {section.body.map((paragraph) => (
                    <p key={paragraph}>{paragraph}</p>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </article>
      </main>

      <CtaBanner />
      <Footer />
    </div>
  );
}
