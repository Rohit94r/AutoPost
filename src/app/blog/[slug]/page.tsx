import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Logo } from "@/components/brand";
import { Button } from "@/components/ui/button";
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
    <div className="min-h-dvh bg-ink pb-20 text-mist">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-ink/75 backdrop-blur-xl">
        <nav className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4">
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

      <main className="mx-auto max-w-4xl px-5 pt-16">
        <Link href="/blog" className="inline-flex items-center gap-2 text-sm text-sun hover:underline">
          <ArrowLeft className="size-4" /> Back to blog
        </Link>

        <article className="mt-8">
          <p className="text-sm uppercase tracking-[0.25em] text-moss">{post.category}</p>
          <h1 className="mt-4 font-display text-5xl leading-tight text-white md:text-6xl">{post.title}</h1>
          <div className="mt-4 flex flex-wrap items-center gap-4 text-sm text-stone">
            <span>{post.author}</span>
            <span>•</span>
            <span>{post.publishedAt}</span>
            <span>•</span>
            <span>{post.readingTime}</span>
          </div>

          <div className="glass mt-10 p-6 md:p-8">
            <p className="text-lg text-mist">{post.hero}</p>
          </div>

          <div className="mt-10 space-y-8">
            {post.sections.map((section) => (
              <section key={section.heading}>
                <h2 className="font-display text-3xl text-white">{section.heading}</h2>
                <div className="mt-4 space-y-4 text-lg leading-relaxed text-fog">
                  {section.body.map((paragraph) => (
                    <p key={paragraph}>{paragraph}</p>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </article>
      </main>
    </div>
  );
}
