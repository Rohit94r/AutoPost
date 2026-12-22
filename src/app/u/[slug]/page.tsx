import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { absoluteUrl, SITE_NAME } from "@/lib/site";
import { getPublicBio } from "@/server/bio/service";

export const dynamic = "force-dynamic";

type P = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const page = await getPublicBio((await params).slug);
  if (!page) return { title: "Not found", robots: { index: false } };
  return { title: page.title, description: page.bio || page.title, alternates: { canonical: absoluteUrl(`/u/${page.slug}`) } };
}

/** Public link-in-bio page. Only published pages render; links open with rel="noopener nofollow ugc". */
export default async function BioPage({ params }: P) {
  const page = await getPublicBio((await params).slug);
  if (!page) notFound();
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center px-5 py-14 text-center">
      <h1 className="font-display text-3xl text-foreground">{page.title}</h1>
      {page.bio && <p className="mt-3 text-muted-foreground">{page.bio}</p>}
      <ul className="mt-8 w-full space-y-3">
        {page.links.map((l) => (
          <li key={l.url + l.label}>
            <a href={l.url} target="_blank" rel="noopener nofollow ugc" className="block rounded-2xl border border-border bg-card px-5 py-3.5 font-medium text-foreground transition hover:bg-muted">
              {l.label}
            </a>
          </li>
        ))}
      </ul>
      <p className="mt-12 text-xs text-muted-foreground">Made with {SITE_NAME}</p>
    </main>
  );
}
