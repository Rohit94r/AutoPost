import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Logo } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { blogPosts } from "@/data/blog-posts";

export const metadata = { title: "Blog" };

export default function BlogPage() {
  return (
    <div className="min-h-dvh bg-ink pb-24 text-mist">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-ink/75 backdrop-blur-xl">
        <nav className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4">
          <Logo href="/" />
          <div className="hidden items-center gap-6 text-sm text-fog md:flex">
            <Link href="/features" className="hover:text-white">Features</Link>
            <Link href="/blog" className="text-white">Blog</Link>
            <Link href="/help" className="hover:text-white">Help</Link>
          </div>
          <Button asChild size="sm" className="rounded-full px-4">
            <Link href="/sign-up">Get started</Link>
          </Button>
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-5 pt-20">
        <div className="mb-12 max-w-3xl">
          <p className="text-sm uppercase tracking-[0.25em] text-sun">FLOWT journal</p>
          <h1 className="mt-4 font-display text-5xl text-white md:text-7xl">Ideas for smarter publishing.</h1>
          <p className="mt-4 text-lg text-fog">
            Notes on content workflows, channel strategy, safe automation, and building trust while publishing at speed.
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {blogPosts.map((post) => (
            <article key={post.slug} className="glass flex h-full flex-col p-6">
              <div className="mb-5 flex items-center justify-between text-xs uppercase tracking-[0.18em] text-moss">
                <span>{post.category}</span>
                <span>{post.readingTime}</span>
              </div>
              <h2 className="font-display text-3xl leading-tight text-white">{post.title}</h2>
              <p className="mt-4 text-sm leading-relaxed text-fog">{post.excerpt}</p>
              <div className="mt-6 flex items-center justify-between border-t border-white/10 pt-4 text-sm text-stone">
                <span>{post.publishedAt}</span>
                <Link href={`/blog/${post.slug}`} className="inline-flex items-center gap-2 text-moss hover:underline">
                  Read article <ArrowRight className="size-4" />
                </Link>
              </div>
            </article>
          ))}
        </div>
      </main>
    </div>
  );
}
