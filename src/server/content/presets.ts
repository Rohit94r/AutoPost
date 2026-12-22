import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/server/db";
import { composerPresets } from "@/server/db/schema";
import { notFound } from "@/server/errors";

const utmValue = z.string().trim().max(100).regex(/^[\w.\- +]*$/, "Use letters, numbers, dashes or underscores");
export const presetInput = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("hashtags"), name: z.string().trim().min(1).max(60), hashtags: z.array(z.string().trim().min(1).max(61)).min(1).max(30).transform((a) => a.map((t) => t.replace(/^#/, "")).filter(Boolean)) }),
  z.object({ kind: z.literal("utm"), name: z.string().trim().min(1).max(60), utm: z.object({ source: utmValue.optional(), medium: utmValue.optional(), campaign: utmValue.optional(), content: utmValue.optional(), term: utmValue.optional() }).refine((u) => Object.values(u).some(Boolean), "Add at least one parameter") }),
]);

export const listPresets = (workspaceId: string) => db.select().from(composerPresets).where(eq(composerPresets.workspaceId, workspaceId)).orderBy(asc(composerPresets.name));

export async function savePreset(ctx: { workspaceId: string; userId: string }, input: z.infer<typeof presetInput>) {
  const values = { workspaceId: ctx.workspaceId, createdBy: ctx.userId, kind: input.kind, name: input.name, hashtags: input.kind === "hashtags" ? [...new Set(input.hashtags)] : [], utm: input.kind === "utm" ? (Object.fromEntries(Object.entries(input.utm).filter(([, v]) => v)) as Record<string, string>) : {} };
  const [row] = await db.insert(composerPresets).values(values).onConflictDoUpdate({ target: [composerPresets.workspaceId, composerPresets.kind, composerPresets.name], set: { hashtags: values.hashtags, utm: values.utm } }).returning();
  return row!;
}

export async function deletePreset(workspaceId: string, id: string) {
  const res = await db.delete(composerPresets).where(and(eq(composerPresets.id, id), eq(composerPresets.workspaceId, workspaceId))).returning({ id: composerPresets.id });
  if (!res.length) throw notFound("Preset");
}
