import { gmailConfigured } from "@/server/mail/gmail";
import { listMailboxes } from "@/server/mail/service";
import { apiRoute } from "@/server/http/handler";

/** Connected mailboxes with their settings and numbers. Tokens are never included. */
export const GET = apiRoute({}, async ({ workspace }) => ({ configured: gmailConfigured(), mailboxes: await listMailboxes(workspace.id) }));
