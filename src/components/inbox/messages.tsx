"use client";
import { Bot, Clock, Mail, MessageSquareReply, Send, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/field";
import { EmptyState, GlassCard, Notice, Spinner } from "@/components/ui/misc";
import { PlatformIcon } from "@/components/ui/platform";
import { api, errorMessage } from "@/lib/api-client";
import type { Platform } from "@/lib/platforms";
import { cn, timeAgo } from "@/lib/utils";

interface Thread {
  accountId: string;
  contact: string;
  handle: string | null;
  text: string;
  direction: "in" | "out";
  status: string;
  at: string;
  account: { id: string; displayName: string; platform: Platform } | null;
  windowOpenUntil: string | null;
  drafts: number;
}

interface Message {
  id: string;
  direction: "in" | "out";
  kind: string;
  status: string;
  text: string;
  error: string | null;
  dueAt: string | null;
  occurredAt: string;
}

const KIND_LABEL: Record<string, string> = {
  private_reply: "Keyword reply to their comment",
  delivery: "Keyword delivery",
  follow_up: "Follow-up",
  manual: "Sent from FLOWT",
};

const who = (t: Pick<Thread, "handle" | "contact">) => (t.handle ? `@${t.handle.replace(/^@/, "")}` : `Instagram user ${t.contact.slice(-4)}`);

/**
 * Instagram DMs: keyword deliveries (from Autopilot rules), drafts waiting for approval, follow-ups
 * waiting for their time, and manual replies inside Instagram's 24-hour window.
 */
export function Messages({ setupHint }: { setupHint: string | null }) {
  const [threads, setThreads] = useState<Thread[] | null>(null);
  const [active, setActive] = useState<Thread | null>(null);

  const fetchThreads = useCallback(async () => {
    try {
      return (await api<{ threads: Thread[] }>("/messages")).threads;
    } catch (err) {
      toast.error(errorMessage(err));
      return [];
    }
  }, []);
  const apply = (list: Thread[]) => {
    setThreads(list);
    setActive((a) => list.find((t) => t.accountId === a?.accountId && t.contact === a?.contact) ?? list[0] ?? null);
  };
  const load = () => fetchThreads().then(apply);

  useEffect(() => {
    let alive = true;
    fetchThreads().then((list) => alive && apply(list));
    return () => {
      alive = false;
    };
  }, [fetchThreads]);

  return (
    <div className="space-y-4">
      {setupHint && <Notice tone="warn">{setupHint}</Notice>}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <GlassCard className="max-h-[75vh] overflow-y-auto p-2">
          {threads === null ? (
            <div className="grid place-items-center py-16">
              <Spinner className="size-6 text-moss" />
            </div>
          ) : threads.length === 0 ? (
            <EmptyState
              icon={<Mail />}
              title="No messages yet"
              description="When someone comments or messages your keyword, the delivery shows up here, along with their replies. Set up a keyword flow in Autopilot."
            />
          ) : (
            <ul className="space-y-1">
              {threads.map((t) => {
                const on = active?.accountId === t.accountId && active.contact === t.contact;
                return (
                  <li key={`${t.accountId}:${t.contact}`}>
                    <button
                      onClick={() => setActive(t)}
                      aria-current={on ? "true" : undefined}
                      className={cn("flex w-full gap-3 rounded-xl px-3 py-3 text-left transition", on ? "bg-white/12" : "hover:bg-white/6")}
                    >
                      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-white/10 text-xs font-semibold text-mist">{(t.handle ?? "?").replace(/^@/, "").slice(0, 1).toUpperCase()}</span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium text-white">{who(t)}</span>
                          {t.account && <PlatformIcon platform={t.account.platform} className="size-3 shrink-0 text-fog" />}
                          <span className="ml-auto shrink-0 text-[11px] text-stone">{timeAgo(t.at)}</span>
                        </span>
                        <span className="mt-0.5 line-clamp-2 block text-sm text-fog">
                          {t.direction === "out" ? "You: " : ""}
                          {t.text}
                        </span>
                        <span className="mt-1 flex items-center gap-2 text-[10px]">
                          {t.drafts > 0 && <span className="rounded-full bg-sun/15 px-2 py-0.5 text-sun">{t.drafts} to approve</span>}
                          {t.windowOpenUntil && <span className="text-moss">Can reply until {new Date(t.windowOpenUntil).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </GlassCard>
        {active ? (
          <ThreadPanel key={`${active.accountId}:${active.contact}`} thread={active} onChange={load} />
        ) : (
          <GlassCard>
            <EmptyState title="Select a conversation" />
          </GlassCard>
        )}
      </div>
    </div>
  );
}

function ThreadPanel({ thread, onChange }: { thread: Thread; onChange: () => void }) {
  const [data, setData] = useState<{ messages: Message[]; windowOpenUntil: string | null; account: { canSend: boolean; displayName: string } } | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const fetchThread = useCallback(async () => {
    const qs = new URLSearchParams({ accountId: thread.accountId, contact: thread.contact });
    try {
      return await api<NonNullable<typeof data>>(`/messages/thread?${qs}`);
    } catch (err) {
      toast.error(errorMessage(err));
      return null;
    }
  }, [thread.accountId, thread.contact]);
  const load = () => fetchThread().then((d) => d && setData(d));

  useEffect(() => {
    let alive = true;
    fetchThread().then((d) => alive && d && setData(d));
    return () => {
      alive = false;
    };
  }, [fetchThread]);

  async function run(key: string, fn: () => Promise<unknown>, ok: string) {
    setBusy(key);
    try {
      await fn();
      toast.success(ok);
      await load();
      onChange();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  if (!data) {
    return (
      <GlassCard className="grid place-items-center py-16">
        <Spinner className="size-6 text-moss" />
      </GlassCard>
    );
  }
  const open = Boolean(data.windowOpenUntil);
  return (
    <GlassCard className="flex max-h-[75vh] flex-col">
      <div className="mb-3 flex items-center gap-2 border-b border-white/8 pb-3">
        <p className="font-medium text-white">{who(thread)}</p>
        <span className="text-xs text-stone">via {data.account.displayName}</span>
      </div>
      <ol className="flex-1 space-y-2 overflow-y-auto pr-1">
        {data.messages.map((m) => (
          <li key={m.id} className={cn("flex", m.direction === "out" ? "justify-end" : "justify-start")}>
            <div className={cn("max-w-[85%] rounded-2xl px-3 py-2 text-sm", m.direction === "out" ? "bg-moss/15 text-white" : "bg-white/8 text-mist", (m.status === "cancelled" || m.status === "failed") && "opacity-60")}>
              {KIND_LABEL[m.kind] && (
                <p className="mb-1 inline-flex items-center gap-1 text-[10px] uppercase tracking-wide text-stone">
                  {m.kind === "manual" ? <MessageSquareReply className="size-3" /> : <Bot className="size-3" />} {KIND_LABEL[m.kind]}
                </p>
              )}
              <p className="whitespace-pre-wrap break-words">{m.text}</p>
              <p className="mt-1 text-[10px] text-stone">
                {m.status === "scheduled" && m.dueAt ? (
                  <span className="inline-flex items-center gap-1">
                    <Clock className="size-3" /> Goes out {timeAgo(m.dueAt)} if they haven&apos;t replied and the window is open
                  </span>
                ) : m.status === "draft" ? (
                  "Draft: waiting for your approval"
                ) : (
                  <>
                    {m.status === "sent" || m.status === "received" ? timeAgo(m.occurredAt) : m.status}
                    {m.error && <span className="block text-amber-200/90">{m.error}</span>}
                  </>
                )}
              </p>
              {(m.status === "draft" || m.status === "scheduled") && (
                <div className="mt-2 flex gap-2">
                  {m.status === "draft" && (
                    <Button size="sm" onClick={() => run(`send-${m.id}`, () => api(`/messages/${m.id}`, { method: "POST" }), "Sent")} loading={busy === `send-${m.id}`} disabled={!!busy || !data.account.canSend}>
                      <Send /> Send
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => run(`del-${m.id}`, () => api(`/messages/${m.id}`, { method: "DELETE" }), "Removed")} loading={busy === `del-${m.id}`} disabled={!!busy}>
                    <Trash2 /> {m.status === "draft" ? "Discard" : "Cancel"}
                  </Button>
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-3 border-t border-white/8 pt-3">
        {!data.account.canSend ? (
          <p className="text-xs text-stone">This account can&apos;t send messages yet. Instagram requires its messaging permission for that.</p>
        ) : !open ? (
          <p className="text-xs text-stone">Instagram only allows replies within 24 hours of their last message. Reply in the Instagram app, or wait for them to write again.</p>
        ) : (
          <>
            <Textarea aria-label="Your reply" rows={3} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a reply…" />
            <div className="mt-2 flex items-center justify-between">
              <span className="text-xs text-stone">Window open until {new Date(data.windowOpenUntil!).toLocaleString([], { hour: "2-digit", minute: "2-digit", day: "numeric", month: "short" })}</span>
              <Button
                size="sm"
                onClick={() =>
                  run("reply", () => api("/messages", { method: "POST", json: { accountId: thread.accountId, contactExternalId: thread.contact, text } }).then(() => setText("")), "Message sent")
                }
                loading={busy === "reply"}
                disabled={!!busy || !text.trim()}
              >
                <Send /> Send
              </Button>
            </div>
          </>
        )}
      </div>
    </GlassCard>
  );
}
