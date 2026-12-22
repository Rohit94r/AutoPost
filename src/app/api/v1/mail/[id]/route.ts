import { apiRoute, parseJson, uuidParam } from "@/server/http/handler";
import { disconnectMailbox, mailboxPatch, updateMailbox } from "@/server/mail/service";

export const PATCH = apiRoute<{ id: string }>({ role: "admin" }, async ({ req, params, user, workspace }) => {
  const mailbox = await updateMailbox({ workspaceId: workspace.id, userId: user.id, req }, uuidParam(params.id), await parseJson(req, mailboxPatch));
  return { mailbox };
});

export const DELETE = apiRoute<{ id: string }>({ role: "admin" }, async ({ req, params, user, workspace }) => {
  await disconnectMailbox({ workspaceId: workspace.id, userId: user.id, req }, uuidParam(params.id));
  return { ok: true };
});
