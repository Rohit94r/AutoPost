"use client";
import { CheckCircle2, MessageSquare, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { CardTitle, GlassCard } from "@/components/ui/misc";
import { StatusBadge } from "@/components/ui/platform";
import { api, errorMessage } from "@/lib/api-client";
import { timeAgo } from "@/lib/utils";

interface Comment { id: string; body: string; createdAt: string; authorName: string | null }

/** Approval workflow + discussion for a saved post: draft → needs review → approved. */
export function ReviewPanel({ contentId, status, isAdmin, canEdit }: { contentId: string; status: string; isAdmin: boolean; canEdit: boolean }) {
  const router = useRouter();
  const [comments, setComments] = useState<Comment[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const load = () => api<{ comments: Comment[] }>(`/content/${contentId}/comments`).then((r) => setComments(r.comments)).catch(() => undefined);
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contentId]);

  async function act(action: "submit" | "approve" | "request_changes") {
    setBusy(true);
    try {
      await api(`/content/${contentId}/review`, { method: "POST", json: { action, note: text.trim() || undefined } });
      setText("");
      toast.success(action === "submit" ? "Sent for review" : action === "approve" ? "Approved" : "Sent back to draft");
      router.refresh();
      void load();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function comment() {
    if (!text.trim()) return;
    setBusy(true);
    try {
      await api(`/content/${contentId}/comments`, { method: "POST", json: { body: text.trim() } });
      setText("");
      await load();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <GlassCard>
      <CardTitle icon={<MessageSquare />} description="Collaborate before anything goes live." action={<StatusBadge status={status} />}>Review & comments</CardTitle>
      <ul className="mb-3 max-h-48 space-y-2 overflow-y-auto" aria-live="polite">
        {comments.map((c) => (
          <li key={c.id} className="rounded-xl bg-black/20 px-3 py-2 text-sm">
            <p className="text-mist">{c.body}</p>
            <p className="text-xs text-stone">{c.authorName ?? "Someone"} · {timeAgo(new Date(c.createdAt))}</p>
          </li>
        ))}
        {comments.length === 0 && <li className="text-sm text-fog">No comments yet.</li>}
      </ul>
      {canEdit && (
        <>
          <div className="flex gap-2">
            <Input aria-label="Add a comment or note" value={text} onChange={(e) => setText(e.target.value)} placeholder="Leave a note for your team…" maxLength={2000} />
            <Button variant="glass" onClick={comment} disabled={busy || !text.trim()}>Comment</Button>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {status === "draft" && <Button size="sm" variant="glass" disabled={busy} onClick={() => act("submit")}>Submit for review</Button>}
            {isAdmin && (status === "draft" || status === "needs_review") && <Button size="sm" disabled={busy} onClick={() => act("approve")}><CheckCircle2 /> Approve</Button>}
            {isAdmin && (status === "needs_review" || status === "approved") && <Button size="sm" variant="ghost" disabled={busy} onClick={() => act("request_changes")}><Undo2 /> Request changes</Button>}
          </div>
        </>
      )}
    </GlassCard>
  );
}
