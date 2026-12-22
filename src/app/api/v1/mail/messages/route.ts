import { apiRoute, parseQuery } from "@/server/http/handler";
import { listMessages, messagesQuery } from "@/server/mail/service";

export const GET = apiRoute({}, async ({ req, workspace }) => listMessages(workspace.id, parseQuery(req, messagesQuery)));
