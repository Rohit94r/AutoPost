"use client";
import { Check, Inbox, Mail, Pause, Play, Plug, RefreshCw, ShieldCheck, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { GlassCard, Notice, Stat } from "@/components/ui/misc";
import { Switch, Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/overlay";
import { MailLogo } from "@/components/ui/platform";
import { api, errorMessage } from "@/lib/api-client";
import type { MailboxView } from "@/lib/mail";
import { cn, timeAgo } from "@/lib/utils";
import { MailActivity } from "./mail-activity";
import { MailSettingsForm } from "./mail-settings";
import { MailTest } from "./mail-test";

export interface MailViewProps {
  configured: boolean;
  mailboxes: MailboxView[];
  brands: { id: string; name: string }[];
  canManage: boolean;
  flash: { connected?: string; error?: string };
  /** Only for admins: the redirect URI to register in Google Cloud. */
  setupHint: { redirectUri: string } | null;
}

export function MailView({ configured, mailboxes, brands, canManage, flash, setupHint }: MailViewProps) {
  const router = useRouter();
  const [activeId, setActiveId] = useState(mailboxes[0]?.id ?? "");
  const [connecting, setConnecting] = useState(false);
  const active = mailboxes.find((m) => m.id === activeId) ?? mailboxes[0];

  useEffect(() => {
    if (flash.connected) toast.success(`${flash.connected} is connected. Auto-reply is off until you switch it on below.`);
    if (flash.error) toast.error(flash.error);
    if (flash.connected || flash.error) window.history.replaceState(null, "", "/mail");
  }, [flash.connected, flash.error]);

  async function connect() {
    setConnecting(true);
    try {
      const { url } = await api<{ url: string }>("/mail/connect", { method: "POST" });
      window.location.href = url;
    } catch (err) {
      toast.error(errorMessage(err));
      setConnecting(false);
    }
  }

  if (!active) {
    return (
      <GlassCard className="mx-auto max-w-2xl text-center">
        <div className="mx-auto grid size-16 place-items-center">
          <MailLogo className="size-16" title="Gmail" />
        </div>
        <h2 className="mt-4 font-display text-2xl text-white">Answer customer emails automatically</h2>
        <p className="mx-auto mt-2 max-w-lg text-sm text-fog">
          Connect your Gmail with Google. FLOWT reads new mail that arrives after you switch it on, writes a reply in your voice using only the facts you give it, and either waits for your OK or sends it.
        </p>
        <ul className="mx-auto mt-5 grid max-w-lg gap-2 text-left text-sm text-fog">
          {[
            "Only mail that arrives after you switch it on is ever answered.",
            "Newsletters, no-reply senders, bots and mailing lists are skipped.",
            "Refunds, legal, complaints and anything unsure go to you, even in automatic mode.",
            "Disconnect any time: FLOWT's access is removed from your Google account.",
          ].map((t) => (
            <li key={t} className="flex gap-2">
              <Check className="mt-0.5 size-4 shrink-0 text-moss" /> {t}
            </li>
          ))}
        </ul>
        {!configured ? (
          <Notice tone="warn" className="mx-auto mt-6 max-w-lg text-left" title="Gmail sign-in isn't set up on this server yet">
            {setupHint ? (
              <>
                Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, enable the <strong>Gmail API</strong> in Google Cloud, and add <code className="break-all">{setupHint.redirectUri}</code> as an authorized redirect URI.
              </>
            ) : (
              "Ask the person who runs this FLOWT workspace to finish the Google setup."
            )}
          </Notice>
        ) : canManage ? (
          <Button className="mt-6" size="lg" onClick={connect} loading={connecting}>
            <Plug /> Connect Gmail
          </Button>
        ) : (
          <p className="mt-6 text-sm text-stone">Only workspace owners and admins can connect a mailbox.</p>
        )}
        <p className="mx-auto mt-4 max-w-lg text-xs text-stone">
          FLOWT asks Google for two permissions: read your mail and send mail. It never deletes, archives or changes your messages. Gmail and Google Workspace accounts work.
        </p>
      </GlassCard>
    );
  }

  const paused = active.status === "paused";
  const needsReconnect = active.status === "needs_reconnect";

  async function patch(body: Record<string, unknown>, ok?: string) {
    try {
      await api(`/mail/${active!.id}`, { method: "PATCH", json: body });
      if (ok) toast.success(ok);
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function checkNow() {
    try {
      const r = await api<{ synced: number; handled: number }>(`/mail/${active!.id}/sync`, { method: "POST" });
      toast.success(r.synced || r.handled ? `Read ${r.synced} new, handled ${r.handled}.` : "Nothing new right now.");
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function disconnect() {
    if (!confirm(`Disconnect ${active!.email}? Its reply history here is deleted and FLOWT's access to the Gmail account is removed.`)) return;
    try {
      await api(`/mail/${active!.id}`, { method: "DELETE" });
      toast.success("Mailbox disconnected");
      setActiveId("");
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  const s = active.settings;
  return (
    <div className="space-y-5">
      {mailboxes.length > 1 && (
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Mailboxes">
          {mailboxes.map((m) => (
            <button key={m.id} role="tab" aria-selected={m.id === active.id} onClick={() => setActiveId(m.id)} className={cn("rounded-lg px-3 py-1.5 text-sm", m.id === active.id ? "bg-white/12 text-white" : "text-fog hover:text-white")}>
              {m.email}
            </button>
          ))}
        </div>
      )}

      <GlassCard>
        <div className="flex flex-wrap items-center gap-4">
          <MailLogo className="size-11 shrink-0" title="Gmail" />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-lg font-semibold text-white">{active.email}</h2>
            <p className="text-sm text-fog">
              {needsReconnect ? "Disconnected by Google. Reconnect to resume." : paused ? "Paused" : s.enabled ? (s.mode === "auto" ? "Replying automatically" : "Preparing replies for your approval") : "Auto-reply is off"}
              {active.lastSyncedAt && !needsReconnect && <span className="text-stone"> · checked {timeAgo(active.lastSyncedAt)}</span>}
            </p>
          </div>
          {needsReconnect ? (
            canManage && (
              <Button onClick={connect} loading={connecting}>
                <Plug /> Reconnect Gmail
              </Button>
            )
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-sm text-fog">
                <Switch checked={s.enabled} onCheckedChange={(v) => canManage && patch({ settings: { enabled: v } }, v ? "Auto-reply is on. Only new mail from now on is answered." : "Auto-reply is off")} label="Auto-reply on" />
                {s.enabled ? "On" : "Off"}
              </label>
              {canManage && (
                <Button size="sm" variant="glass" onClick={() => patch({ status: paused ? "connected" : "paused" }, paused ? "Resumed" : "Paused")}>
                  {paused ? <Play /> : <Pause />} {paused ? "Resume" : "Pause"}
                </Button>
              )}
              <Button size="sm" variant="glass" onClick={checkNow} disabled={!s.enabled || paused}>
                <RefreshCw /> Check now
              </Button>
            </div>
          )}
        </div>
        {active.lastError && !paused && <Notice tone={needsReconnect ? "error" : "warn"} className="mt-4">{active.lastError}</Notice>}
        {canManage && s.enabled && !needsReconnect && (
          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-black/20 px-3 py-2.5 text-sm">
            <ShieldCheck className="size-4 text-moss" />
            <span className="text-fog">When a reply is ready:</span>
            <div className="inline-flex rounded-lg bg-black/30 p-0.5">
              {(["draft", "auto"] as const).map((m) => (
                <button key={m} onClick={() => s.mode !== m && patch({ settings: { mode: m } }, m === "auto" ? "Replies now send automatically" : "Replies now wait for your approval")} className={cn("rounded-md px-3 py-1 text-xs", s.mode === m ? "bg-white/15 text-white" : "text-fog hover:text-white")}>
                  {m === "draft" ? "Wait for my approval" : "Send automatically"}
                </button>
              ))}
            </div>
            {s.mode === "auto" && <span className="text-xs text-stone">Refunds, legal topics and anything unsure still wait for you.</span>}
          </div>
        )}
      </GlassCard>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Replied (30 days)" value={active.stats.replied30d} icon={<Mail />} tone="good" />
        <Stat label="Needs your approval" value={active.stats.needsApproval} icon={<Inbox />} tone={active.stats.needsApproval ? "warn" : "default"} />
        <Stat label="Waiting to be answered" value={active.stats.waiting} hint={s.delayMinutes ? `Replies wait ${s.delayMinutes} min` : undefined} />
        <Stat label="Sent today" value={`${active.stats.repliedToday}/${s.dailyLimit}`} hint="Automatic replies, last 24h" />
      </div>

      <Tabs defaultValue="replies">
        <TabsList>
          <TabsTrigger value="replies">Replies</TabsTrigger>
          <TabsTrigger value="settings">Customize</TabsTrigger>
          <TabsTrigger value="test">Test it</TabsTrigger>
        </TabsList>
        <TabsContent value="replies" className="mt-4">
          <MailActivity key={active.id} mailboxId={active.id} enabled={s.enabled} onChanged={() => router.refresh()} />
        </TabsContent>
        <TabsContent value="settings" className="mt-4">
          <MailSettingsForm key={active.id + JSON.stringify(active.settings)} mailbox={active} brands={brands} canManage={canManage} onSaved={() => router.refresh()} />
        </TabsContent>
        <TabsContent value="test" className="mt-4">
          <MailTest mailbox={active} />
        </TabsContent>
      </Tabs>

      {canManage && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/8 pt-4">
          <Button variant="ghost" size="sm" onClick={connect} loading={connecting}>
            <Plug /> Connect another Gmail
          </Button>
          <Button variant="ghost" size="sm" onClick={disconnect} className="text-red-300 hover:text-red-200">
            <Trash2 /> Disconnect {active.email}
          </Button>
        </div>
      )}
    </div>
  );
}
