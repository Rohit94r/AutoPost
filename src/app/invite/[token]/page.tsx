import { redirect } from "next/navigation";
import { AcceptInvite } from "./accept";
import { getSession } from "@/server/auth/session";

export const metadata = { title: "Join workspace", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const session = await getSession();
  if (!session) redirect(`/sign-in?next=${encodeURIComponent(`/invite/${token}`)}`);
  return (
    <main className="mx-auto grid min-h-dvh max-w-md place-items-center px-4">
      <div className="w-full rounded-3xl border border-border/70 bg-card p-8 text-center">
        <h1 className="font-display text-3xl tracking-tight">Join a workspace</h1>
        <p className="mt-2 text-sm text-muted-foreground">Signed in as {session.user.email}. Accept to join the workspace you were invited to.</p>
        <AcceptInvite token={token} />
      </div>
    </main>
  );
}
