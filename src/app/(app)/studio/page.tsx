import { Studio } from "@/components/studio/studio";
import { PageHeader } from "@/components/ui/misc";
import type { PlaybookMeta } from "@/lib/craft";
import { PLAYBOOKS } from "@/server/craft/playbooks";
import { requirePageContext } from "@/server/auth/session";

export const metadata = { title: "Studio" };
export const dynamic = "force-dynamic";

export default async function StudioPage() {
  await requirePageContext();
  const playbooks: PlaybookMeta[] = PLAYBOOKS.map(({ id, section, title, description, command, manual }) => ({
    id,
    section,
    title,
    description,
    command,
    manual,
  }));

  return (
    <div>
      <PageHeader
        eyebrow="Create"
        title="Studio"
        description="Thirteen playbooks for the formats you actually post. Every draft comes back with the deterministic checks already run — hook, caption, AI-tells, beat sheet."
      />
      <Studio playbooks={playbooks} />
    </div>
  );
}
