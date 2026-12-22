import { MailView } from "@/components/mail/mail";
import { PageHeader } from "@/components/ui/misc";
import { isAdmin } from "@/server/admin/service";
import { requirePageContext } from "@/server/auth/session";
import { listBrands } from "@/server/brand/service";
import { gmailConfigured, mailRedirectUri } from "@/server/mail/gmail";
import { listMailboxes } from "@/server/mail/service";

export const metadata = { title: "Mail auto-reply" };
export const dynamic = "force-dynamic";

/** Mail auto-reply: connect Gmail, set how replies sound, approve or let them send, and test it safely. */
export default async function MailPage({ searchParams }: { searchParams: Promise<{ connected?: string; error?: string }> }) {
  const ctx = await requirePageContext();
  const sp = await searchParams;
  const [mailboxes, brands] = await Promise.all([listMailboxes(ctx.workspace.id), listBrands(ctx.workspace.id)]);
  const admin = isAdmin(ctx.user.email);
  return (
    <>
      <PageHeader
        eyebrow="Engagement"
        title="Mail auto-reply"
        description="Connect your Gmail and FLOWT answers customer emails in your voice: you approve each reply first, or let it send on its own. It never answers newsletters, bots or anything you flag."
      />
      <MailView
        configured={gmailConfigured()}
        mailboxes={mailboxes}
        brands={brands.map((b) => ({ id: b.id, name: b.name }))}
        canManage={ctx.role === "owner" || ctx.role === "admin"}
        flash={{ connected: sp.connected?.slice(0, 200), error: sp.error?.slice(0, 300) }}
        setupHint={admin ? { redirectUri: mailRedirectUri() } : null}
      />
    </>
  );
}
