"use client";
import { Bot, FlaskConical } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { GlassCard, Notice } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api-client";
import type { MailboxView } from "@/lib/mail";

interface Preview {
  outcome: "send" | "approve" | "skip";
  note: string;
  reply: string | null;
  category: string | null;
  sentiment: string | null;
}

const OUTCOME = {
  send: { tone: "success" as const, title: "It would send this automatically" },
  approve: { tone: "warn" as const, title: "It would wait for your approval" },
  skip: { tone: "info" as const, title: "It would not answer this one" },
};

/** Dry run with a made-up email: shows the exact reply and what would happen, sends nothing. */
export function MailTest({ mailbox }: { mailbox: MailboxView }) {
  const [email, setEmail] = useState({ fromName: "Alex Morgan", fromEmail: "alex@example.com", subject: "Are you open on Sundays?", body: "Hi, I'd like to order a birthday cake for this Sunday. Are you open, and how much notice do you need?" });
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Preview | null>(null);

  async function run() {
    setBusy(true);
    setResult(null);
    try {
      setResult(await api<Preview>(`/mail/${mailbox.id}/preview`, { method: "POST", json: { email } }));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <GlassCard className="space-y-3">
        <div className="flex items-center gap-2">
          <FlaskConical className="size-4 text-sun" />
          <h3 className="font-semibold text-white">Try it with a sample email</h3>
        </div>
        <p className="text-sm text-fog">Uses your saved settings. Nothing is sent and your real inbox isn&apos;t touched.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="From name" htmlFor="t-name">
            <Input id="t-name" value={email.fromName} maxLength={120} onChange={(e) => setEmail({ ...email, fromName: e.target.value })} />
          </Field>
          <Field label="From email" htmlFor="t-from">
            <Input id="t-from" type="email" value={email.fromEmail} onChange={(e) => setEmail({ ...email, fromEmail: e.target.value })} />
          </Field>
        </div>
        <Field label="Subject" htmlFor="t-sub">
          <Input id="t-sub" value={email.subject} maxLength={300} onChange={(e) => setEmail({ ...email, subject: e.target.value })} />
        </Field>
        <Field label="Message" htmlFor="t-body">
          <Textarea id="t-body" rows={6} value={email.body} maxLength={6000} onChange={(e) => setEmail({ ...email, body: e.target.value })} />
        </Field>
        <Button onClick={run} loading={busy} disabled={!email.subject.trim() || email.body.trim().length < 3}>
          <Bot /> Preview the reply
        </Button>
      </GlassCard>

      <GlassCard className="space-y-3">
        <h3 className="font-semibold text-white">What it would do</h3>
        {!result ? (
          <p className="text-sm text-stone">The reply appears here. If you changed settings, save them first so the test uses them.</p>
        ) : (
          <>
            <Notice tone={OUTCOME[result.outcome].tone} title={OUTCOME[result.outcome].title}>
              {result.note}
              {result.category && <span className="mt-1 block text-xs opacity-80">Seen as: {result.category}{result.sentiment ? `, ${result.sentiment}` : ""}</span>}
            </Notice>
            {result.reply && <pre className="whitespace-pre-wrap rounded-xl border border-white/10 bg-black/25 p-3 font-sans text-sm text-mist">{result.reply}</pre>}
          </>
        )}
      </GlassCard>
    </div>
  );
}
