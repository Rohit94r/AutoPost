import React from "react";
import Header from "@/components/Header";
import Hero from "@/components/Hero";
import UseCases from "@/components/UseCases";
import Deliverability from "@/components/Deliverability";
import Features from "@/components/Features";
import AgentsSection from "@/components/AgentsSection";
import WhySection from "@/components/WhySection";
import Pricing from "@/components/Pricing";
import Faq from "@/components/Faq";
import CtaBanner from "@/components/CtaBanner";
import Footer from "@/components/Footer";

export default function Home() {
  return (
    <>
      <Header />
      <main>
        {/* Section 0: Hero & UseCases */}
        <section className="relative isolate overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[44rem] bg-dots"
          />
          <div className="mx-auto flex max-w-(--site-width) flex-col items-center px-4 pt-12 pb-20 text-center sm:px-6 sm:pt-16 lg:px-8 lg:pt-20 lg:pb-28">
            <Hero />
            <UseCases />
          </div>
        </section>

        {/* Section 1: Deliverability */}
        <Deliverability />

        {/* Section 2: Features (12 interactive cards with animations) */}
        <Features />

        {/* Section 3: AI Agents */}
        <AgentsSection />

        {/* Section 4: Why I built MailCheap */}
        <WhySection />

        {/* Section 5: Pricing calculator */}
        <Pricing />

        {/* Section 6: FAQ */}
        <Faq />

        {/* Section 7: Final CTA */}
        <CtaBanner />
      </main>
      <Footer />
    </>
  );
}

