import { z } from "zod";
import { PLATFORMS } from "@/lib/platforms";
import { getNote, noteInput, saveNote } from "@/server/engagement/extras";
import { apiRoute, parseJson, parseQuery } from "@/server/http/handler";

const query = z.object({ platform: z.enum(PLATFORMS), handle: z.string().min(1).max(200) });

/** Workspace-private notes about a person; never shared across workspaces. */
export const GET = apiRoute({}, async ({ req, workspace }) => {
  const q = parseQuery(req, query);
  return getNote(workspace.id, q.platform, q.handle);
});
export const PUT = apiRoute({ role: "editor" }, async ({ req, user, workspace }) => {
  await saveNote({ workspaceId: workspace.id, userId: user.id }, await parseJson(req, noteInput));
  return { ok: true };
});
