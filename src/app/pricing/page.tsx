import { Footer } from "@/components/marketing/Footer";
import { Header } from "@/components/marketing/Header";
import { FaqSection } from "@/components/marketing/FaqAndCta";
import { billingEnabled } from "@/server/billing/stripe";
import { PricingSection } from "@/components/marketing/PricingSection";

export const metadata = {
  title: "Pricing",
  description: "FLOWT is free during beta. See what each planned tier includes: publishing jobs, AI requests, accounts, storage and members.",
  alternates: { canonical: "/pricing" },
};

export default function PricingPage() {
  return (
    <div className="min-h-dvh bg-site text-foreground">
      <Header />
      <main>
        <h1 className="sr-only">FLOWT pricing</h1>
        <PricingSection billingLive={billingEnabled()} />
        <FaqSection />
      </main>
      <Footer />
    </div>
  );
}
