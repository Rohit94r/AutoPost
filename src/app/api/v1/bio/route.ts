import { apiRoute, parseJson } from "@/server/http/handler";
import { bioInput, getBio, saveBio } from "@/server/bio/service";

export const GET = apiRoute({}, async ({ workspace }) => ({ page: await getBio(workspace.id) }));

export const PUT = apiRoute({ role: "admin" }, async ({ req, user, workspace }) => ({
  page: await saveBio({ workspaceId: workspace.id, userId: user.id }, await parseJson(req, bioInput)),
}));
