import { apiRoute } from "@/server/http/handler";
import { listTeam } from "@/server/workspaces/team";

export const GET = apiRoute({}, async ({ workspace }) => listTeam(workspace.id));
