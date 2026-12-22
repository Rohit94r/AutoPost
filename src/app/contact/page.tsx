import { Footer } from "@/components/marketing/Footer";
import { Header } from "@/components/marketing/Header";
import { ContactForm } from "@/components/marketing/ContactForm";

export const metadata = {
  title: "Contact & support",
  description: "Questions, feedback, security reports or data requests. Send us a message and we'll reply by email.",
  alternates: { canonical: "/contact" },
};

export default function ContactPage() {
  return (
    <div className="min-h-dvh bg-site text-foreground">
      <Header />
      <main className="mx-auto max-w-xl px-4 pt-14 pb-24 sm:px-6 sm:pt-20">
        <p className="font-mono text-xs tracking-wider text-muted-foreground uppercase">Support</p>
        <h1 className="mt-3 font-display text-4xl leading-[1.06] font-[430] tracking-[-0.03em] sm:text-5xl">Talk to a human</h1>
        <p className="mt-4 text-muted-foreground">Product questions, bugs, security reports, or a data request: send it here. Looking for help getting started? The <a className="underline underline-offset-4" href="/help">help page</a> covers setup and privacy.</p>
        <div className="mt-8 rounded-3xl border border-border/70 bg-card p-6 sm:p-8">
          <ContactForm />
        </div>
      </main>
      <Footer />
    </div>
  );
}
