import React from "react";
import Link from "next/link";
import { ArrowRight, ChevronRight } from "lucide-react";
import { Header } from "@/components/marketing/Header";
import { Hero } from "@/components/marketing/Hero";
import { UseCases } from "@/components/marketing/UseCases";
import { FeaturesGrid } from "@/components/marketing/FeaturesGrid";
import { PlatformsSection } from "@/components/marketing/PlatformsSection";
import { PricingSection } from "@/components/marketing/PricingSection";
import { CtaBanner, FaqSection, FAQS } from "@/components/marketing/FaqAndCta";
import { Footer } from "@/components/marketing/Footer";
import { Audiences, HowItWorks, SocialProof, TrustStrip } from "@/components/marketing/Sections";
import { billingEnabled } from "@/server/billing/stripe";
import { blogPosts } from "@/data/blog-posts";
import { absoluteUrl, jsonLd, SITE_DESCRIPTION, SITE_NAME } from "@/lib/site";

export const metadata = { alternates: { canonical: "/" } };

const structuredData = [
  { "@context": "https://schema.org", "@type": "Organization", name: SITE_NAME, url: absoluteUrl("/"), logo: absoluteUrl("/icon.svg") },
  {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: SITE_NAME,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    description: SITE_DESCRIPTION,
    url: absoluteUrl("/"),
  },
  {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQS.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  },
];

export default function Home() {
  return (
    <div className="min-h-dvh bg-site text-foreground">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(structuredData) }} />
      <Header />
      <main>
        {/* Section 0: Hero & Interactive Workflow */}
        <section className="relative isolate overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[38rem] bg-dots"
          />
          <div className="mx-auto flex max-w-(--site-width) flex-col items-center px-4 pt-10 pb-12 text-center sm:px-6 sm:pt-14 lg:px-8 lg:pb-16">
            <Hero />
            <UseCases />
          </div>
        </section>

        {/* Section 1: How it works */}
        <HowItWorks />

        {/* Section 2: Features Grid */}
        <FeaturesGrid />

        <Audiences />
        <TrustStrip />

        {/* Section 2: All Platforms (live + ecosystem) */}
        <PlatformsSection />

        {/* Section 3: Journal / Blog Preview */}
        <section id="blog" className="scroll-mt-14 border-t border-border/60 bg-site">
          <div className="mx-auto max-w-(--site-width) px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
            <div className="mb-8 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
              <div>
                <p className="font-mono text-xs tracking-wider text-muted-foreground uppercase">FLOWT journal</p>
                <h2 className="mt-2 font-display text-3xl leading-[1.08] font-[420] tracking-[-0.02em] sm:text-5xl">
                  Ideas for smarter publishing
                </h2>
              </div>
              <Link
                href="/blog"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground hover:underline underline-offset-4"
              >
                All articles <ChevronRight className="size-4" />
              </Link>
            </div>

            <div className="grid gap-x-10 gap-y-10 md:grid-cols-3">
              {blogPosts.slice(0, 3).map((post) => (
                <article key={post.slug} className="flex h-full flex-col border-t border-white/[0.08] pt-5">
                  <div className="flex items-center justify-between font-mono text-[11px] tracking-wider text-muted-foreground uppercase">
                    <span>{post.category}</span>
                    <span>{post.readingTime}</span>
                  </div>
                  <h3 className="mt-3 font-display text-2xl leading-snug text-foreground">
                    <Link href={`/blog/${post.slug}`} className="hover:underline underline-offset-4">
                      {post.title}
                    </Link>
                  </h3>
                  <p className="mt-2.5 flex-1 text-sm leading-relaxed text-muted-foreground">
                    <mark className="rounded-[3px] bg-amber-500/15 px-1 py-0.5 text-amber-100/95">
                      {post.excerpt.split(". ")[0]}.
                    </mark>{" "}
                    {post.excerpt.split(". ").slice(1).join(". ")}
                  </p>
                  <div className="mt-5 flex items-center justify-between text-xs text-muted-foreground">
                    <span>{post.publishedAt}</span>
                    <Link
                      href={`/blog/${post.slug}`}
                      className="inline-flex items-center gap-1 font-medium text-foreground hover:underline underline-offset-4"
                    >
                      Read <ArrowRight className="size-3.5" />
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Section 4: Pricing */}
        <PricingSection billingLive={billingEnabled()} />

        <SocialProof />

        {/* Section 5: FAQ */}
        <FaqSection />

        {/* Section 6: Final CTA */}
        <CtaBanner />
      </main>
      <Footer />
    </div>
  );
}
