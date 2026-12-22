import { listMembers } from "@/server/engagement/extras";
import { apiRoute } from "@/server/http/handler";

export const GET = apiRoute({}, async ({ workspace }) => ({ members: await listMembers(workspace.id) }));
