"use client";
import { LogOut, Monitor, ShieldCheck, Trash2 } from "lucide-react";
import QRCode from "qrcode";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { CardTitle, GlassCard, Notice } from "@/components/ui/misc";
import { Dialog, Switch } from "@/components/ui/overlay";
import { api, errorMessage } from "@/lib/api-client";
import { authClient } from "@/lib/auth-client";
import { timeAgo } from "@/lib/utils";

interface Session {
  id: string;
  token: string;
  userAgent?: string | null;
  ipAddress?: string | null;
  createdAt: string | Date;
  updatedAt: string | Date;
}

function TwoFactorCard({ enabled, hasPassword }: { enabled: boolean; hasPassword: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [setup, setSetup] = useState<{ qr: string; secret: string; codes: string[] } | null>(null);

  async function start(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    const { data, error } = await authClient.twoFactor.enable({ password: String(new FormData(e.currentTarget).get("password")) });
    setBusy(false);
    if (error || !data || !("totpURI" in data)) return toast.error(error?.message ?? "Couldn't start setup");
    const secret = new URL(data.totpURI).searchParams.get("secret") ?? "";
    setSetup({ qr: await QRCode.toDataURL(data.totpURI, { margin: 1, width: 192 }), secret, codes: data.backupCodes });
  }

  async function confirm(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    const { error } = await authClient.twoFactor.verifyTotp({ code: String(new FormData(e.currentTarget).get("code")).trim() });
    setBusy(false);
    if (error) return toast.error(error.message ?? "That code didn't work");
    toast.success("Two-factor authentication is on");
    setSetup(null);
    router.refresh();
  }

  async function disable(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    const { error } = await authClient.twoFactor.disable({ password: String(new FormData(e.currentTarget).get("password")) });
    setBusy(false);
    if (error) return toast.error(error.message ?? "Couldn't turn it off");
    toast.success("Two-factor authentication is off");
    router.refresh();
  }

  if (!hasPassword) return null;
  return (
    <GlassCard>
      <CardTitle description="Require a code from an authenticator app (Google Authenticator, 1Password, Authy) when you sign in.">
        <span className="inline-flex items-center gap-2"><ShieldCheck className="size-4" /> Two-factor authentication</span>
      </CardTitle>
      {setup ? (
        <div className="space-y-4">
          <div className="flex flex-col gap-4 sm:flex-row">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={setup.qr} alt="QR code to add FLOWT to your authenticator app" width={192} height={192} className="rounded-xl bg-white p-2" />
            <div className="min-w-0 space-y-2 text-sm text-fog">
              <p>Scan the QR code, or enter this key manually:</p>
              <code className="block break-all rounded-lg bg-black/30 px-3 py-2 text-mist">{setup.secret}</code>
              <p>Save these backup codes somewhere safe. Each works once if you lose your device:</p>
              <code className="grid grid-cols-2 gap-1 rounded-lg bg-black/30 px-3 py-2 text-mist">{setup.codes.map((c) => <span key={c}>{c}</span>)}</code>
            </div>
          </div>
          <form onSubmit={confirm} className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
            <Field label="Enter the 6-digit code to finish" htmlFor="tf-code">
              <Input id="tf-code" name="code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" required />
            </Field>
            <Button type="submit" loading={busy}>Turn on</Button>
          </form>
        </div>
      ) : (
        <form onSubmit={enabled ? disable : start} className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <Field label={enabled ? "Password (to turn off)" : "Password (to begin setup)"} htmlFor="tf-pw">
            <Input id="tf-pw" name="password" type="password" autoComplete="current-password" required />
          </Field>
          <Button type="submit" variant={enabled ? "danger" : "primary"} loading={busy}>{enabled ? "Turn off" : "Set up"}</Button>
        </form>
      )}
    </GlassCard>
  );
}

export function SecuritySettings({ email, hasPassword, currentToken, twoFactorEnabled = false, emailNotifications = true }: { email: string; hasPassword: boolean; currentToken: string | null; twoFactorEnabled?: boolean; emailNotifications?: boolean }) {
  const router = useRouter();
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [del, setDel] = useState(false);
  const [mailOn, setMailOn] = useState(emailNotifications);
  const [confirmEmail, setConfirmEmail] = useState("");

  const fetchSessions = async () => ((await authClient.listSessions()).data as Session[] | null) ?? [];
  const load = () => fetchSessions().then(setSessions);
  useEffect(() => {
    let alive = true;
    fetchSessions().then((s) => alive && setSessions(s));
    return () => {
      alive = false;
    };
  }, []);

  async function changePassword(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy("pw");
    const { error } = await authClient.changePassword({ currentPassword: String(f.get("current")), newPassword: String(f.get("next")), revokeOtherSessions: true });
    setBusy(null);
    if (error) return toast.error(error.message ?? "Couldn't change the password");
    toast.success("Password changed. Other sessions were signed out.");
    (e.target as HTMLFormElement).reset();
    void load();
  }

  async function deleteAccount() {
    setBusy("del");
    try {
      await api("/account", { method: "DELETE", json: { confirmEmail } });
      toast.success("Your account was deleted");
      router.replace("/");
    } catch (err) {
      toast.error(errorMessage(err));
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      {hasPassword ? (
        <GlassCard>
          <CardTitle>Change password</CardTitle>
          <form onSubmit={changePassword} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <Field label="Current password" htmlFor="cur">
              <Input id="cur" name="current" type="password" autoComplete="current-password" required />
            </Field>
            <Field label="New password" htmlFor="nxt">
              <Input id="nxt" name="next" type="password" autoComplete="new-password" minLength={10} required />
            </Field>
            <Button type="submit" loading={busy === "pw"}>
              Update
            </Button>
          </form>
        </GlassCard>
      ) : (
        <Notice tone="info">You sign in with Google, so there&apos;s no FLOWT password to manage.</Notice>
      )}

      <GlassCard>
        <CardTitle description="Failed posts, expiring connections, new-device sign-ins and a weekly summary. Sent only when the server has email configured.">Email notifications</CardTitle>
        <div className="flex items-center gap-3 text-sm text-fog">
          <Switch checked={mailOn} label="Email notifications" onCheckedChange={async (v) => { setMailOn(v); await api("/account/preferences", { method: "PATCH", json: { emailNotifications: v } }).catch((e) => { setMailOn(!v); toast.error(errorMessage(e)); }); }} />
          {mailOn ? "On" : "Off"}
        </div>
      </GlassCard>

      <TwoFactorCard enabled={twoFactorEnabled} hasPassword={hasPassword} />

      <GlassCard>
        <CardTitle
          description="Devices currently signed in to your account."
          action={
            <Button
              size="sm"
              variant="ghost"
              onClick={async () => {
                await authClient.revokeOtherSessions();
                toast.success("Signed out everywhere else");
                void load();
              }}
            >
              <LogOut /> Sign out others
            </Button>
          }
        >
          Active sessions
        </CardTitle>
        <ul className="space-y-2">
          {(sessions ?? []).map((s) => (
            <li key={s.id} className="flex items-center gap-3 rounded-xl bg-black/20 px-3 py-2.5 text-sm">
              <Monitor className="size-4 text-fog" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-mist">{s.userAgent ?? "Unknown device"}</p>
                <p className="text-xs text-stone">
                  {s.ipAddress ?? "unknown IP"} · active {timeAgo(new Date(s.updatedAt))}
                </p>
              </div>
              {s.token === currentToken ? (
                <span className="text-xs text-moss">This device</span>
              ) : (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    await authClient.revokeSession({ token: s.token });
                    void load();
                  }}
                >
                  Revoke
                </Button>
              )}
            </li>
          ))}
          {sessions?.length === 0 && <li className="text-sm text-fog">No sessions found.</li>}
        </ul>
      </GlassCard>

      <GlassCard className="border-red-400/20">
        <CardTitle description="Deletes your user, every workspace you solely own, stored files, and connected-account tokens. This can't be undone.">Delete account</CardTitle>
        <Button variant="danger" onClick={() => setDel(true)}>
          <Trash2 /> Delete my account
        </Button>
      </GlassCard>

      <Dialog
        open={del}
        onOpenChange={setDel}
        title="Delete your account permanently?"
        description={`Type ${email} to confirm.`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDel(false)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={deleteAccount} loading={busy === "del"} disabled={confirmEmail.trim().toLowerCase() !== email.toLowerCase()}>
              Delete forever
            </Button>
          </>
        }
      >
        <Input value={confirmEmail} onChange={(e) => setConfirmEmail(e.target.value)} placeholder={email} aria-label="Confirm email" />
      </Dialog>
    </div>
  );
}
