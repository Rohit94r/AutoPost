import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { audit } from "@/server/audit";
import { db } from "@/server/db";
import { bioPages } from "@/server/db/schema";
import { conflict } from "@/server/errors";

const RESERVED = new Set(["admin", "api", "app", "login", "sign-in", "sign-up", "settings", "flowt", "www", "help", "support"]);
const httpUrl = z.string().trim().max(2000).url().refine((u) => /^https?:\/\//i.test(u), "Links must start with http:// or https://");

export const bioInput = z.object({
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$/, "3-40 characters: letters, numbers and dashes").refine((s) => !RESERVED.has(s), "That name is reserved"),
  title: z.string().trim().min(1).max(80),
  bio: z.string().trim().max(300).default(""),
  links: z.array(z.object({ label: z.string().trim().min(1).max(60), url: httpUrl })).max(20).default([]),
  published: z.boolean().default(false),
});

export const getBio = async (workspaceId: string) => (await db.select().from(bioPages).where(eq(bioPages.workspaceId, workspaceId)))[0] ?? null;

/** Only published pages are ever returned publicly. */
export const getPublicBio = async (slug: string) => {
  const [row] = await db.select().from(bioPages).where(eq(bioPages.slug, slug.toLowerCase()));
  return row?.published ? row : null;
};

export async function saveBio(ctx: { workspaceId: string; userId: string }, input: z.infer<typeof bioInput>) {
  const [taken] = await db.select({ ws: bioPages.workspaceId }).from(bioPages).where(eq(bioPages.slug, input.slug));
  if (taken && taken.ws !== ctx.workspaceId) throw conflict("That page name is taken. Try another.");
  const [row] = await db
    .insert(bioPages)
    .values({ workspaceId: ctx.workspaceId, ...input })
    .onConflictDoUpdate({ target: bioPages.workspaceId, set: { ...input, updatedAt: new Date() } })
    .returning();
  await audit({ workspaceId: ctx.workspaceId, actorUserId: ctx.userId, action: "bio.saved", metadata: { published: input.published, links: input.links.length } });
  return row!;
}
