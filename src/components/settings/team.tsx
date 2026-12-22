"use client";
import { Copy, Trash2, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { CardTitle, GlassCard } from "@/components/ui/misc";
import { api, errorMessage } from "@/lib/api-client";

interface Member { id: string; userId: string; role: string; name: string; email: string }
interface Invite { id: string; email: string; role: string; expiresAt: string }

export function Team({ members, invites, canAdmin, selfId, limit }: { members: Member[]; invites: Invite[]; canAdmin: boolean; selfId: string; limit: number }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("editor");
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<{ url: string; emailed: boolean } | null>(null);

  async function act(fn: () => Promise<unknown>, ok: string) {
    try {
      await fn();
      toast.success(ok);
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api<{ link: string; emailed: boolean }>("/team/invites", { method: "POST", json: { email, role } });
      setLink({ url: r.link, emailed: r.emailed });
      setEmail("");
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <GlassCard>
        <CardTitle description={`${members.length + invites.length} of ${limit} seats used on this plan.`}>Members</CardTitle>
        <ul className="space-y-2">
          {members.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-black/20 px-3 py-2.5 text-sm">
              <div className="min-w-0 flex-1">
                <p className="truncate text-mist">{m.name} {m.userId === selfId && <span className="text-xs text-stone">(you)</span>}</p>
                <p className="truncate text-xs text-stone">{m.email}</p>
              </div>
              {m.role === "owner" || !canAdmin || m.userId === selfId ? (
                <span className="rounded-md bg-white/10 px-2 py-0.5 text-xs capitalize text-mist">{m.role}</span>
              ) : (
                <>
                  <Select aria-label={`Role for ${m.name}`} className="h-8 w-32 text-xs" value={m.role} onChange={(e) => act(() => api(`/team/members/${m.id}`, { method: "PATCH", json: { role: e.target.value } }), "Role updated")}>
                    <option value="viewer">Viewer</option>
                    <option value="editor">Editor</option>
                    <option value="admin">Admin</option>
                  </Select>
                  <Button size="sm" variant="ghost" aria-label={`Remove ${m.name}`} onClick={() => window.confirm(`Remove ${m.name} from this workspace?`) && act(() => api(`/team/members/${m.id}`, { method: "DELETE" }), "Member removed")}><Trash2 /></Button>
                </>
              )}
            </li>
          ))}
          {invites.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-white/15 px-3 py-2.5 text-sm">
              <div className="min-w-0 flex-1">
                <p className="truncate text-mist">{i.email}</p>
                <p className="text-xs text-stone">Invited as {i.role} · expires {new Date(i.expiresAt).toLocaleDateString()}</p>
              </div>
              {canAdmin && <Button size="sm" variant="ghost" onClick={() => act(() => api(`/team/invites/${i.id}`, { method: "DELETE" }), "Invite revoked")}>Revoke</Button>}
            </li>
          ))}
        </ul>
      </GlassCard>

      {canAdmin ? (
        <GlassCard>
          <CardTitle icon={<UserPlus />} description="Roles: viewer reads, editor creates and schedules, admin approves and manages settings and people.">Invite a teammate</CardTitle>
          <form onSubmit={invite} className="grid gap-3 sm:grid-cols-[1fr_10rem_auto] sm:items-end">
            <Field label="Email" htmlFor="inv-email"><Input id="inv-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="teammate@company.com" /></Field>
            <Field label="Role" htmlFor="inv-role">
              <Select id="inv-role" value={role} onChange={(e) => setRole(e.target.value)}>
                <option value="viewer">Viewer</option>
                <option value="editor">Editor</option>
                <option value="admin">Admin</option>
              </Select>
            </Field>
            <Button type="submit" loading={busy}>Send invite</Button>
          </form>
          {link && (
            <div className="mt-4 rounded-xl bg-black/25 p-3 text-sm" role="status">
              <p className="text-fog">{link.emailed ? "We emailed the invite. You can also share this one-time link:" : "Email isn't configured on this server, so share this one-time link yourself:"}</p>
              <div className="mt-2 flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate text-xs text-mist">{link.url}</code>
                <Button size="sm" variant="glass" onClick={() => navigator.clipboard.writeText(link.url).then(() => toast.success("Copied"))}><Copy /> Copy</Button>
              </div>
              <p className="mt-2 text-xs text-stone">It only works for the invited email address and expires in 7 days. It won&apos;t be shown again.</p>
            </div>
          )}
        </GlassCard>
      ) : (
        <p className="text-sm text-stone">Only admins can invite people or change roles.</p>
      )}
    </div>
  );
}
