import { reviewAction, reviewContent } from "@/server/content/review";
import { apiRoute, parseJson, uuidParam } from "@/server/http/handler";
import { roleAtLeast } from "@/server/workspaces/service";

/** Draft → needs review → approved. Approving / requesting changes needs admin; submitting needs editor. */
export const POST = apiRoute<{ id: string }>({ role: "editor" }, async ({ req, params, user, workspace, role }) =>
  reviewContent({ workspaceId: workspace.id, userId: user.id, isAdmin: roleAtLeast(role, "admin") }, uuidParam(params.id), await parseJson(req, reviewAction)),
);
