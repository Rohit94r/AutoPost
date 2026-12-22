import { z } from "zod";
import { adminRequeueJob } from "@/server/admin/service";
import { apiRoute, parseJson, uuidParam } from "@/server/http/handler";

const body = z.object({ confirmNotPublished: z.boolean().default(false) });

/** Admin-only (ADMIN_EMAILS) audited requeue of a failed publishing job. */
export const POST = apiRoute<{ id: string }>({ role: "viewer" }, async ({ req, params, user, correlationId }) =>
  adminRequeueJob({ id: user.id, email: user.email }, uuidParam(params.id), (await parseJson(req, body)).confirmNotPublished, correlationId),
);
