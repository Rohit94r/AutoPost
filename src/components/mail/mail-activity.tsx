"use client";
import { Check, RefreshCw, Send, Sparkles, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Select, Textarea } from "@/components/ui/field";
import { EmptyState, GlassCard, Spinner } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api-client";
import { MAIL_STATUS_LABEL, type MailMessageStatus, type MailMessageView } from "@/lib/mail";
import { cn, timeAgo } from "@/lib/utils";

const BADGE: Record<MailMessageStatus, string> = {
  received: "bg-white/10 text-fog",
  processing: "bg-white/10 text-fog",
  draft: "bg-amber-400/15 text-amber-200",
  replied: "bg-moss/15 text-moss",
  skipped: "bg-white/8 text-stone",
  failed: "bg-red-500/15 text-red-200",
  ignored: "bg-white/8 text-stone",
};

const FILTERS = [
  ["open", "Needs attention"],
  ["replied", "Replied"],
  ["skipped", "Skipped"],
  ["all", "Everything"],
] as const;

export function MailActivity({ mailboxId, enabled, onChanged }: { mailboxId: string; enabled: boolean; onChanged: () => void }) {
  const [status, setStatus] = useState<(typeof FILTERS)[number][0]>("open");
  const [items, setItems] = useState<MailMessageView[] | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const fetchItems = useCallback(async () => {
    try {
      return (await api<{ items: MailMessageView[] }>(`/mail/messages?mailboxId=${mailboxId}&status=${status}`)).items;
    } catch (err) {
      toast.error(errorMessage(err));
      return [] as MailMessageView[];
    }
  }, [mailboxId, status]);
  const load = () => fetchItems().then(setItems);

  useEffect(() => {
    let alive = true;
    fetchItems().then((list) => alive && setItems(list));
    return () => {
      alive = false;
    };
  }, [fetchItems]);

  async function act(m: MailMessageView, action: "send" | "dismiss" | "regenerate") {
    setBusy(m.id + action);
    try {
      if (action === "regenerate") {
        const r = await api<{ draftBody: string }>(`/mail/messages/${m.id}`, { method: "POST", json: { action } });
        setDrafts((d) => ({ ...d, [m.id]: r.draftBody }));
        toast.success("New draft written");
      } else {
        await api(`/mail/messages/${m.id}`, { method: "POST", json: action === "send" ? { action, body: drafts[m.id] ?? m.draftBody ?? undefined } : { action } });
        toast.success(action === "send" ? "Reply sent" : "Dismissed");
      }
      await load();
      onChanged();
    } catch (err) {
      toast.error(errorMessage(err));
      await load();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap gap-1 rounded-xl bg-black/25 p-1">
          {FILTERS.map(([k, label]) => (
            <button key={k} onClick={() => { setItems(null); setStatus(k); }} className={cn("rounded-lg px-3 py-1.5 text-sm", status === k ? "bg-white/12 text-white" : "text-fog hover:text-white")}>
              {label}
            </button>
          ))}
        </div>
        <Button size="sm" variant="ghost" onClick={() => void load()}>
          <RefreshCw /> Refresh
        </Button>
      </div>

      {items === null ? (
        <div className="grid place-items-center py-12">
          <Spinner className="size-6 text-fog" />
        </div>
      ) : items.length === 0 ? (
        <GlassCard>
          <EmptyState
            icon={<Check />}
            title={status === "open" ? "Nothing needs you right now" : "Nothing here yet"}
            description={enabled ? "New customer emails show up here after they arrive. Check now reads your inbox straight away." : "Switch auto-reply on above. Only emails that arrive after that are answered."}
          />
        </GlassCard>
      ) : (
        items.map((m) => {
          const draft = drafts[m.id] ?? m.draftBody ?? "";
          const actionable = m.status === "draft" || m.status === "failed" || m.status === "skipped" || m.status === "received";
          return (
            <GlassCard key={m.id} className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-medium text-white">{m.subject || "(no subject)"}</p>
                  <p className="text-xs text-stone">
                    {m.fromName ? `${m.fromName} · ` : ""}
                    {m.fromEmail} · {timeAgo(m.occurredAt)}
                  </p>
                </div>
                <span className={cn("rounded-full px-2.5 py-0.5 text-xs", BADGE[m.status])}>
                  {MAIL_STATUS_LABEL[m.status]}
                  {m.status === "replied" && m.repliedBy ? (m.repliedBy === "auto" ? " automatically" : " by you") : ""}
                </span>
              </div>
              <p className="line-clamp-4 whitespace-pre-line rounded-lg bg-black/20 px-3 py-2 text-sm text-mist">{m.bodyText || "(empty message)"}</p>
              {m.reason && m.status !== "replied" && <p className="text-xs text-amber-200/90">{m.reason}</p>}

              {m.status === "replied" && m.replyBody && (
                <details className="text-sm">
                  <summary className="cursor-pointer text-fog hover:text-white">What was sent{m.repliedAt ? ` · ${timeAgo(m.repliedAt)}` : ""}</summary>
                  <p className="mt-2 whitespace-pre-line rounded-lg border border-moss/20 bg-moss/5 px-3 py-2 text-mist">{m.replyBody}</p>
                </details>
              )}

              {actionable && (
                <div className="space-y-2">
                  {(m.status === "draft" || draft) && (
                    <Textarea aria-label="Reply to send" rows={Math.min(12, Math.max(5, draft.split("\n").length + 1))} value={draft} onChange={(e) => setDrafts((d) => ({ ...d, [m.id]: e.target.value }))} placeholder="Write the reply…" />
                  )}
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => act(m, "send")} loading={busy === m.id + "send"} disabled={!draft.trim() || !!busy}>
                      <Send /> Send reply
                    </Button>
                    <Button size="sm" variant="glass" onClick={() => act(m, "regenerate")} loading={busy === m.id + "regenerate"} disabled={!!busy}>
                      <Sparkles /> {draft ? "Write a new draft" : "Draft a reply"}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => act(m, "dismiss")} loading={busy === m.id + "dismiss"} disabled={!!busy}>
                      <X /> Dismiss
                    </Button>
                  </div>
                </div>
              )}
            </GlassCard>
          );
        })
      )}
    </div>
  );
}
