import { MediaLibrary } from "@/components/media/media-library";
import { PageHeader } from "@/components/ui/misc";
import { requirePageContext } from "@/server/auth/session";
import { roleAtLeast } from "@/server/workspaces/service";

export const metadata = { title: "Media library" };
export const dynamic = "force-dynamic";

export default async function MediaPage() {
  const ctx = await requirePageContext();
  return (
    <>
      <PageHeader eyebrow="Create" title="Media library" description="Search, organise and prepare photos and videos. Images posted to the web keep their alt text." />
      <MediaLibrary canEdit={roleAtLeast(ctx.role, "editor")} />
    </>
  );
}
