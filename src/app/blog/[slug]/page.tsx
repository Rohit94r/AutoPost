import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Header } from "@/components/marketing/Header";
import { Footer } from "@/components/marketing/Footer";
import { CtaBanner } from "@/components/marketing/FaqAndCta";
import { blogPosts as staticBlogPosts } from "@/data/blog-posts";
import { getPost, getPosts, type AentazoPost } from "@/lib/aentazo";
import { absoluteUrl, jsonLd, SITE_NAME } from "@/lib/site";
import type { Metadata } from "next";

export const revalidate = 300;

function formatDate(value?: string) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export async function generateStaticParams() {
  if (process.env.AENTAZO_API_KEY) {
    try {
      const res = await getPosts({ limit: 50 });
      if (res?.items?.length) {
        return res.items.map((p) => ({ slug: p.slug })).filter((x) => x.slug);
      }
    } catch {
      // fall through to static
    }
  }
  return staticBlogPosts.map((post) => ({ slug: post.slug }));
}

async function loadPost(slug: string) {
  let post: any = null;
  if (process.env.AENTAZO_API_KEY) post = await getPost(slug);
  return post ?? staticBlogPosts.find((item) => item.slug === slug) ?? null;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const post = await loadPost(slug);
  if (!post) return { title: "Article not found", robots: { index: false } };
  const description = post.excerpt || post.summary || post.hero || undefined;
  return {
    title: post.title,
    description,
    alternates: { canonical: `/blog/${slug}` },
    openGraph: { type: "article", title: post.title, description, url: `/blog/${slug}`, authors: [post.author || `${SITE_NAME} Editorial`] },
  };
}

export default async function BlogPostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  let post: any = null;

  if (process.env.AENTAZO_API_KEY) {
    post = await getPost(slug);
  }

  if (!post) {
    const staticPost = staticBlogPosts.find((item) => item.slug === slug);
    if (!staticPost) notFound();
    post = staticPost;
  }

  const title = post.title || "Untitled";
  const category = post.category || "Article";
  const author = post.author || "FLOWT Editorial";
  const publishedAt = formatDate(post.publishedAt || post.createdAt) || post.publishedAt || "";
  const readingTime = post.readingTime || "";
  const hero = post.hero || post.excerpt || post.summary || "";

  // sections can be array or missing; also support html/content
  const sections = Array.isArray(post.sections) ? post.sections : null;
  const htmlContent = (post.html as string) || (post.content as string) || null;

  return (
    <div className="min-h-dvh bg-site text-foreground">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLd([
            {
              "@context": "https://schema.org",
              "@type": "BlogPosting",
              headline: title,
              description: post.excerpt || post.summary || undefined,
              author: { "@type": "Organization", name: author },
              datePublished: Number.isNaN(new Date(post.publishedAt || post.createdAt).getTime()) ? undefined : new Date(post.publishedAt || post.createdAt).toISOString(),
              mainEntityOfPage: absoluteUrl(`/blog/${slug}`),
              publisher: { "@type": "Organization", name: SITE_NAME },
            },
            {
              "@context": "https://schema.org",
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: "Home", item: absoluteUrl("/") },
                { "@type": "ListItem", position: 2, name: "Blog", item: absoluteUrl("/blog") },
                { "@type": "ListItem", position: 3, name: title, item: absoluteUrl(`/blog/${slug}`) },
              ],
            },
          ]),
        }}
      />
      <Header />

      <main className="mx-auto max-w-3xl px-4 pt-12 pb-16 sm:px-6 sm:pt-16 lg:px-8">
        <Link
          href="/blog"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" /> Back to journal
        </Link>

        <article className="mt-8">
          <p className="font-mono text-xs tracking-wider text-muted-foreground uppercase">{category}</p>
          <h1 className="mt-3 font-display text-4xl leading-[1.08] font-[430] tracking-[-0.025em] text-foreground sm:text-5xl">
            {title}
          </h1>
          <div className="mt-4 flex flex-wrap items-center gap-3 font-mono text-xs text-muted-foreground">
            <span>{author}</span>
            {publishedAt ? (
              <>
                <span>&middot;</span>
                <span>{publishedAt}</span>
              </>
            ) : null}
            {readingTime ? (
              <>
                <span>&middot;</span>
                <span>{readingTime}</span>
              </>
            ) : null}
          </div>

          {hero ? (
            <div className="mt-8 rounded-2xl border border-border/70 bg-card p-6 shadow-border">
              <p className="font-display text-xl italic text-foreground">{hero}</p>
            </div>
          ) : null}

          <div className="mt-10 space-y-8">
            {sections && sections.length > 0 ? (
              sections.map((section: any, index: number) => (
                <section key={`${index}-${section.heading ?? ""}`}>
                  {section.heading ? (
                    <h2 className="font-display text-2xl tracking-tight text-foreground sm:text-3xl">{section.heading}</h2>
                  ) : null}
                  <div className="mt-3 space-y-4 text-[16px] leading-relaxed text-muted-foreground">
                    {(section.body || []).map((paragraph: string) => (
                      <p key={paragraph}>{paragraph}</p>
                    ))}
                  </div>
                </section>
              ))
            ) : htmlContent ? (
              <div className="prose prose-neutral max-w-none text-muted-foreground" dangerouslySetInnerHTML={{ __html: htmlContent }} />
            ) : (
              <p className="text-muted-foreground">No content available.</p>
            )}
          </div>
        </article>
      </main>

      <CtaBanner />
      <Footer />
    </div>
  );
}
