import { BioEditor } from "@/components/settings/bio-editor";
import { PageHeader } from "@/components/ui/misc";
import { absoluteUrl } from "@/lib/site";
import { requirePageContext } from "@/server/auth/session";
import { getBio } from "@/server/bio/service";
import { roleAtLeast } from "@/server/workspaces/service";

export const metadata = { title: "Link in bio" };
export const dynamic = "force-dynamic";

export default async function BioAdminPage() {
  const ctx = await requirePageContext();
  const page = await getBio(ctx.workspace.id);
  return (
    <>
      <PageHeader eyebrow="Grow" title="Link in bio" description="One public page for the link on your profiles. Only published pages are visible, and only the links you add." />
      <BioEditor initial={page ? { slug: page.slug, title: page.title, bio: page.bio, links: page.links, published: page.published } : null} origin={absoluteUrl("").replace(/\/$/, "")} canEdit={roleAtLeast(ctx.role, "admin")} />
    </>
  );
}
