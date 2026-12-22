import { Footer } from "@/components/marketing/Footer";
import { Header } from "@/components/marketing/Header";
import { CtaBanner } from "@/components/marketing/FaqAndCta";
import { Audiences, HowItWorks, TrustStrip } from "@/components/marketing/Sections";

export const metadata = {
  title: "How it works",
  description: "Capture an idea or document, draft in your brand voice, review, schedule and publish to LinkedIn, X, Instagram and your website, then handle replies and learn from analytics.",
  alternates: { canonical: "/how-it-works" },
};

export default function HowItWorksPage() {
  return (
    <div className="min-h-dvh bg-site text-foreground">
      <Header />
      <main>
        <HowItWorks heading="h1" />
        <Audiences />
        <TrustStrip />
        <CtaBanner />
      </main>
      <Footer />
    </div>
  );
}
