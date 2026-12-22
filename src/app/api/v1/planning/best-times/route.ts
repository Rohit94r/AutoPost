import { apiRoute } from "@/server/http/handler";
import { bestTimes } from "@/server/planning/insights";

/** Best times to post, from this workspace's own published posts only. An estimate, labelled as one. */
export const GET = apiRoute({}, async ({ workspace }) => bestTimes(workspace.id, workspace.timezone));
