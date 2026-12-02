import { NextResponse } from "next/server";
import { auditProfile, listAudits, profileAuditInput } from "@/server/grow/service";
import { apiRoute, parseJson } from "@/server/http/handler";
import { RATE_LIMITS } from "@/server/rate-limit";

export const GET = apiRoute({}, async ({ workspace }) => ({ audits: await listAudits(workspace.id) }));

/** Score the profile against the 12-part rubric, pulling live numbers when an account is chosen. */
export const POST = apiRoute({ rateLimit: RATE_LIMITS.default }, async ({ req, user, workspace }) => {
  const input = await parseJson(req, profileAuditInput);
  return NextResponse.json(await auditProfile({ workspaceId: workspace.id, userId: user.id }, input), { status: 201 });
});
