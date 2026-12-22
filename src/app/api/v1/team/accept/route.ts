import { NextResponse } from "next/server";
import { WORKSPACE_COOKIE } from "@/server/auth/session";
import { apiRoute, parseJson } from "@/server/http/handler";
import { RATE_LIMITS } from "@/server/rate-limit";
import { acceptInput, acceptInvite } from "@/server/workspaces/team";

/** The invited person (signed in with the invited email) joins the workspace and switches to it. */
export const POST = apiRoute({ role: "viewer", rateLimit: RATE_LIMITS.oauth }, async ({ req, user }) => {
  const { workspaceId } = await acceptInvite({ id: user.id, email: user.email }, (await parseJson(req, acceptInput)).token);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(WORKSPACE_COOKIE, workspaceId, { httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production" });
  return res;
});
