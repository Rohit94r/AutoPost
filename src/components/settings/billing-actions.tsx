"use client";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api, errorMessage } from "@/lib/api-client";

/** Redirects to Stripe-hosted checkout / portal. No card details ever touch FLOWT. */
export function BillingActions({ plan, canManage, hasCustomer }: { plan: string; canManage: boolean; hasCustomer: boolean }) {
  const [busy, setBusy] = useState<string | null>(null);
  async function go(key: string, path: string, json?: object) {
    setBusy(key);
    try {
      const r = await api<{ url: string }>(path, { method: "POST", json });
      window.location.assign(r.url);
    } catch (err) {
      toast.error(errorMessage(err));
      setBusy(null);
    }
  }
  if (!canManage) return <p className="mt-5 text-sm text-fog">Only workspace admins can change the plan.</p>;
  return (
    <div className="mt-5 flex flex-wrap gap-2">
      {plan !== "pro" && plan !== "team" && (
        <Button onClick={() => go("pro", "/billing/checkout", { plan: "pro" })} loading={busy === "pro"}>
          Upgrade to Pro
        </Button>
      )}
      {plan !== "team" && (
        <Button variant="glass" onClick={() => go("team", "/billing/checkout", { plan: "team" })} loading={busy === "team"}>
          Upgrade to Team
        </Button>
      )}
      {hasCustomer && (
        <Button variant="outline" onClick={() => go("portal", "/billing/portal")} loading={busy === "portal"}>
          Manage billing
        </Button>
      )}
    </div>
  );
}
