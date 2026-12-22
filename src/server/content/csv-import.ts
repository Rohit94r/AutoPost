import "server-only";
import { z } from "zod";
import { platformLimits } from "@/lib/platforms";
import { audit } from "@/server/audit";
import { createContent } from "@/server/content/service";
import { db } from "@/server/db";
import { contentItems, socialAccounts } from "@/server/db/schema";
import { and, eq, inArray } from "drizzle-orm";
import { badRequest } from "@/server/errors";

export const csvImportInput = z.object({
  csv: z.string().min(1).max(500_000),
  socialAccountId: z.string().uuid(),
});

export const MAX_ROWS = 200;

/** RFC 4180-ish CSV parser (quotes, escaped quotes, newlines in quotes). Pure; unit-tested. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim())) rows.push(row);
  return rows;
}

export interface CsvRowResult { row: number; ok: boolean; error?: string; contentId?: string }

/**
 * Each row becomes a draft for the chosen account's platform, marked "needs review" so nothing goes live
 * without approval. Columns: `text` (required), `title`, `link`, `hashtags` (space/comma separated), `tags`.
 */
export async function importCsvDrafts(ctx: { workspaceId: string; userId: string }, input: z.infer<typeof csvImportInput>) {
  const [account] = await db.select().from(socialAccounts).where(and(eq(socialAccounts.id, input.socialAccountId), eq(socialAccounts.workspaceId, ctx.workspaceId)));
  if (!account) throw badRequest("Pick one of your connected accounts.");
  const [header, ...data] = parseCsv(input.csv);
  const cols = (header ?? []).map((h) => h.trim().toLowerCase());
  const textIdx = cols.indexOf("text");
  if (textIdx < 0) throw badRequest('The first row must be a header that includes a "text" column.');
  if (data.length > MAX_ROWS) throw badRequest(`Import up to ${MAX_ROWS} rows at a time.`);
  const get = (r: string[], name: string) => r[cols.indexOf(name)]?.trim() ?? "";
  const max = platformLimits(account.platform).maxChars;
  const results: CsvRowResult[] = [];
  const created: string[] = [];
  for (const [i, r] of data.entries()) {
    const text = (r[textIdx] ?? "").trim();
    const row = i + 2;
    if (!text) { results.push({ row, ok: false, error: "Empty text" }); continue; }
    if (text.length > max) { results.push({ row, ok: false, error: `Over the ${max}-character limit for ${account.platform}` }); continue; }
    const link = get(r, "link");
    const hashtags = get(r, "hashtags").split(/[\s,]+/).map((h) => h.replace(/^#/, "")).filter(Boolean).slice(0, 30);
    try {
      const content = await createContent(ctx, {
        title: (get(r, "title") || text).slice(0, 80),
        body: text,
        linkUrl: /^https?:\/\//i.test(link) ? link : null,
        hashtags,
        tags: ["imported", ...get(r, "tags").split(/[\s,]+/).filter(Boolean)].slice(0, 20),
        aiGenerated: false,
        isTemplate: false,
        mediaIds: [],
        variants: [{ platform: account.platform, body: text, hashtags, includeMedia: true, aiGenerated: false }],
      });
      created.push(content.id);
      results.push({ row, ok: true, contentId: content.id });
    } catch (err) {
      results.push({ row, ok: false, error: err instanceof Error ? err.message.slice(0, 120) : "Failed" });
    }
  }
  if (created.length) {
    await db.update(contentItems).set({ status: "needs_review" }).where(and(eq(contentItems.workspaceId, ctx.workspaceId), inArray(contentItems.id, created)));
    await audit({ workspaceId: ctx.workspaceId, actorUserId: ctx.userId, action: "content.csv_imported", metadata: { created: created.length, failed: results.length - created.length } });
  }
  return { created: created.length, failed: results.filter((r) => !r.ok).length, results };
}
