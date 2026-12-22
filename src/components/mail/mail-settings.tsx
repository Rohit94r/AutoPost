"use client";
import { Save, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, TagInput, Textarea } from "@/components/ui/field";
import { GlassCard, Notice } from "@/components/ui/misc";
import { Switch } from "@/components/ui/overlay";
import { api, errorMessage } from "@/lib/api-client";
import { MAIL_PRESETS, MAIL_TONE_LABEL, MAIL_TONES, type MailboxView, type MailSettings } from "@/lib/mail";
import { cn } from "@/lib/utils";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const FALLBACK_ZONES = ["UTC", "Asia/Kolkata", "Europe/London", "Europe/Berlin", "America/New_York", "America/Chicago", "America/Los_Angeles", "Asia/Dubai", "Asia/Singapore", "Asia/Tokyo", "Australia/Sydney"];

function timeZones(current: string) {
  let zones: string[] = FALLBACK_ZONES;
  try {
    zones = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone") ?? FALLBACK_ZONES;
  } catch {
    /* older browsers */
  }
  return zones.includes(current) ? zones : [current, ...zones];
}

export function MailSettingsForm({ mailbox, brands, canManage, onSaved }: { mailbox: MailboxView; brands: { id: string; name: string }[]; canManage: boolean; onSaved: () => void }) {
  const [s, setS] = useState<MailSettings>(mailbox.settings);
  const [busy, setBusy] = useState(false);
  const dirty = useMemo(() => JSON.stringify(s) !== JSON.stringify(mailbox.settings), [s, mailbox.settings]);
  const set = <K extends keyof MailSettings>(k: K, v: MailSettings[K]) => setS((cur) => ({ ...cur, [k]: v }));
  const hours = s.businessHours;
  const setHours = (patch: Partial<MailSettings["businessHours"]>) => setS((cur) => ({ ...cur, businessHours: { ...cur.businessHours, ...patch } }));
  const disabled = !canManage;
  const zones = useMemo(() => timeZones(hours.timezone), [hours.timezone]);

  async function save() {
    setBusy(true);
    try {
      // `enabled` is controlled by the switch at the top, never overwritten from a stale copy of this form.
      const { enabled: _enabled, ...rest } = s;
      void _enabled;
      await api(`/mail/${mailbox.id}`, { method: "PATCH", json: { settings: rest } });
      toast.success("Saved. New emails use these settings.");
      onSaved();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      {disabled && <Notice tone="info">Only workspace owners and admins can change these settings.</Notice>}

      <GlassCard>
        <h3 className="font-semibold text-white">Start from a template</h3>
        <p className="text-sm text-fog">Fills in the tone and rules below. You can change everything afterwards.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {MAIL_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              disabled={disabled}
              onClick={() => setS((cur) => ({ ...cur, ...p.settings, businessHours: { ...cur.businessHours, ...(p.settings.businessHours ?? {}) }, enabled: cur.enabled }))}
              className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left transition hover:border-white/25 disabled:opacity-50"
            >
              <span className="flex items-center gap-1.5 text-sm font-medium text-white">
                <Sparkles className="size-3.5 text-sun" /> {p.label}
              </span>
              <span className="mt-1 block text-xs text-stone">{p.description}</span>
            </button>
          ))}
        </div>
      </GlassCard>

      <GlassCard className="grid gap-4 sm:grid-cols-2">
        <h3 className="font-semibold text-white sm:col-span-2">How replies sound</h3>
        <Field label="Tone" htmlFor="m-tone">
          <Select id="m-tone" disabled={disabled} value={s.tone} onChange={(e) => set("tone", e.target.value as MailSettings["tone"])}>
            {MAIL_TONES.map((t) => (
              <option key={t} value={t}>
                {MAIL_TONE_LABEL[t]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Language" htmlFor="m-lang" hint="“Match” answers in the language the customer wrote in.">
          <Select id="m-lang" disabled={disabled} value={["match", "English", "Hindi", "Marathi", "Spanish", "French", "German", "Portuguese", "Arabic"].includes(s.language) ? s.language : "match"} onChange={(e) => set("language", e.target.value)}>
            <option value="match">Match the customer</option>
            {["English", "Hindi", "Marathi", "Spanish", "French", "German", "Portuguese", "Arabic"].map((l) => (
              <option key={l}>{l}</option>
            ))}
          </Select>
        </Field>
        <Field label="Brand voice" htmlFor="m-brand" hint="Uses your saved writing style.">
          <Select id="m-brand" disabled={disabled} value={s.brandProfileId ?? ""} onChange={(e) => set("brandProfileId", e.target.value || null)}>
            <option value="">Workspace default</option>
            {brands.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Greeting" htmlFor="m-greet" hint="{name} becomes their first name; left out when unknown.">
          <Input id="m-greet" disabled={disabled} value={s.greeting} maxLength={120} onChange={(e) => set("greeting", e.target.value)} />
        </Field>
        <Field label="Sign-off" htmlFor="m-sign">
          <Input id="m-sign" disabled={disabled} value={s.signOff} maxLength={80} onChange={(e) => set("signOff", e.target.value)} />
        </Field>
        <Field label="Signature" htmlFor="m-sig" hint="Your name, role, phone, website.">
          <Textarea id="m-sig" disabled={disabled} rows={3} value={s.signature} maxLength={600} onChange={(e) => set("signature", e.target.value)} placeholder={"Sam Patel\nAcme Bakery · +91 98765 43210"} />
        </Field>
      </GlassCard>

      <GlassCard className="space-y-4">
        <div>
          <h3 className="font-semibold text-white">What it can say</h3>
          <p className="text-sm text-fog">The AI answers only from this. If the answer isn&apos;t here, it says someone will follow up and waits for you.</p>
        </div>
        <Field label="Business info" htmlFor="m-ctx" hint={`${s.businessContext.length}/5000 · What you do, prices, opening hours, delivery, refund policy, FAQs, links.`}>
          <Textarea id="m-ctx" disabled={disabled} rows={9} value={s.businessContext} maxLength={5000} onChange={(e) => set("businessContext", e.target.value)} placeholder={"We are a bakery in Pune, open Tue–Sun 9am–7pm.\nCustom cakes need 3 days' notice; order at acme.example/cakes.\nDelivery within 10 km, ₹80.\nWe don't offer refunds on custom cakes."} />
        </Field>
        <Field label="Extra rules" htmlFor="m-ins" hint="e.g. “Always offer a phone call”, “Never discuss prices by email”.">
          <Textarea id="m-ins" disabled={disabled} rows={3} value={s.instructions} maxLength={2000} onChange={(e) => set("instructions", e.target.value)} />
        </Field>
      </GlassCard>

      <GlassCard className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <h3 className="font-semibold text-white">Safety and limits</h3>
          <p className="text-sm text-fog">FLOWT never answers newsletters, bots or mailing lists, and answers each conversation at most once.</p>
        </div>
        <Field label="Wait before replying (minutes)" htmlFor="m-delay" hint="So replies don't land a second after the email.">
          <Input id="m-delay" type="number" min={0} max={1440} disabled={disabled} value={s.delayMinutes} onChange={(e) => set("delayMinutes", Number(e.target.value))} />
        </Field>
        <Field label="Automatic replies per day" htmlFor="m-limit" hint="Past this, replies wait for your approval.">
          <Input id="m-limit" type="number" min={1} max={500} disabled={disabled} value={s.dailyLimit} onChange={(e) => set("dailyLimit", Number(e.target.value))} />
        </Field>
        <Field label="Replies per sender per day" htmlFor="m-sender">
          <Input id="m-sender" type="number" min={1} max={5} disabled={disabled} value={s.perSenderPerDay} onChange={(e) => set("perSenderPerDay", Number(e.target.value))} />
        </Field>
        <Field label="Copy every reply to (optional)" htmlFor="m-cc" hint="A shared support inbox, for example.">
          <Input id="m-cc" type="email" disabled={disabled} value={s.ccEmail} onChange={(e) => set("ccEmail", e.target.value)} placeholder="support@yourshop.com" />
        </Field>
        <Field label="Always ask me first when the email mentions" htmlFor="m-esc" className="sm:col-span-2" hint="Even in automatic mode these wait for your approval.">
          <TagInput id="m-esc" value={s.escalateKeywords} onChange={(v) => !disabled && set("escalateKeywords", v)} placeholder="refund, legal, urgent…" />
        </Field>
        <Field label="Only answer emails containing (optional)" htmlFor="m-only" hint="Empty means any email.">
          <TagInput id="m-only" value={s.onlyIfContains} onChange={(v) => !disabled && set("onlyIfContains", v)} placeholder="price, order, hours…" />
        </Field>
        <Field label="Never answer emails containing" htmlFor="m-never">
          <TagInput id="m-never" value={s.neverIfContains} onChange={(v) => !disabled && set("neverIfContains", v)} placeholder="unsubscribe, invoice…" />
        </Field>
        <Field label="Never answer these senders" htmlFor="m-block" hint="Addresses or whole domains: boss@x.com, @partner.com">
          <TagInput id="m-block" value={s.blockedSenders} onChange={(v) => !disabled && set("blockedSenders", v)} placeholder="@partner.com" />
        </Field>
        <Field label="Only answer these senders (optional)" htmlFor="m-allow" hint="Leave empty to answer anyone.">
          <TagInput id="m-allow" value={s.allowedSenders} onChange={(v) => !disabled && set("allowedSenders", v)} placeholder="@bigclient.com" />
        </Field>
        <label className="flex items-center gap-3 text-sm text-fog">
          <Switch checked={s.skipNegative} disabled={disabled} onCheckedChange={(v) => set("skipNegative", v)} label="Upset emails wait for me" />
          Upset or angry emails wait for my approval
        </label>
        <label className="flex items-center gap-3 text-sm text-fog">
          <Switch checked={s.notifyOnReview} disabled={disabled} onCheckedChange={(v) => set("notifyOnReview", v)} label="Notify me" />
          Notify me when a reply needs approval
        </label>
      </GlassCard>

      <GlassCard className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="font-semibold text-white">Business hours</h3>
            <p className="text-sm text-fog">Replies only go out inside these hours. Mail that arrives outside waits until you open.</p>
          </div>
          <Switch checked={hours.enabled} disabled={disabled} onCheckedChange={(v) => setHours({ enabled: v })} label="Use business hours" />
        </div>
        {hours.enabled && (
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Time zone" htmlFor="m-tz">
              <Select id="m-tz" disabled={disabled} value={hours.timezone} onChange={(e) => setHours({ timezone: e.target.value })}>
                {zones.map((z) => (
                  <option key={z}>{z}</option>
                ))}
              </Select>
            </Field>
            <Field label="Opens" htmlFor="m-start">
              <Input id="m-start" type="time" disabled={disabled} value={hours.start} onChange={(e) => setHours({ start: e.target.value })} />
            </Field>
            <Field label="Closes" htmlFor="m-end">
              <Input id="m-end" type="time" disabled={disabled} value={hours.end} onChange={(e) => setHours({ end: e.target.value })} />
            </Field>
            <div className="flex flex-wrap gap-1.5 sm:col-span-3" role="group" aria-label="Open days">
              {DAYS.map((d, i) => {
                const on = hours.days.includes(i);
                return (
                  <button key={d} type="button" disabled={disabled} aria-pressed={on} onClick={() => setHours({ days: on ? hours.days.filter((x) => x !== i) : [...hours.days, i].sort() })} className={cn("rounded-lg px-3 py-1.5 text-sm", on ? "bg-moss/20 text-moss" : "bg-white/6 text-stone hover:text-white")}>
                    {d}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </GlassCard>

      {canManage && (
        <div className="sticky bottom-3 z-10 flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#121212]/95 px-4 py-3 backdrop-blur">
          <p className="text-sm text-fog">{dirty ? "You have unsaved changes." : "All changes saved."}</p>
          <div className="flex gap-2">
            {dirty && (
              <Button variant="ghost" onClick={() => setS(mailbox.settings)}>
                Discard
              </Button>
            )}
            <Button onClick={save} loading={busy} disabled={!dirty}>
              <Save /> Save settings
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
