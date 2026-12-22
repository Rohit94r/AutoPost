"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api, ApiError, errorMessage } from "@/lib/api-client";

export function AdminRequeue({ jobId, safeToRetry }: { jobId: string; safeToRetry: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function go() {
    let confirmNotPublished = false;
    if (!safeToRetry) {
      if (!window.confirm("The outcome of this post is unknown. Only requeue if you verified on the platform that it was NOT published. Continue?")) return;
      confirmNotPublished = true;
    }
    setBusy(true);
    try {
      await api(`/admin/jobs/${jobId}/requeue`, { method: "POST", json: { confirmNotPublished } });
      toast.success("Requeued");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? errorMessage(err) : "Couldn't requeue");
    } finally {
      setBusy(false);
    }
  }
  return <Button size="sm" variant="glass" onClick={go} loading={busy}>Requeue</Button>;
}
