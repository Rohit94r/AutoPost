import "server-only";
import { env } from "@/server/env";
import { bearer, errorFromStatus, expiresAtFrom, platformFetch, readJson } from "@/server/platforms/http";
import { PlatformError } from "@/server/platforms/types";
import { buildReplyMime, toBase64Url, type GmailMessage, type ParsedEmail, parseGmailMessage, type ReplyMime } from "./parse";

/**
 * Gmail API (REST) with Google OAuth. Two scopes only:
 *  - gmail.readonly: read incoming mail (we never modify, label, archive or delete anything);
 *  - gmail.send: send the replies.
 * Docs: developers.google.com/gmail/api. Both scopes are "restricted": for other people's
 * mailboxes the Google OAuth app needs verification; until then up to 100 test users work.
 */
const AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN = "https://oauth2.googleapis.com/token";
const REVOKE = "https://oauth2.googleapis.com/revoke";
const API = "https://gmail.googleapis.com/gmail/v1/users/me";

export const GMAIL_SCOPES = ["https://www.googleapis.com/auth/gmail.readonly", "https://www.googleapis.com/auth/gmail.send"] as const;

export interface MailTokens {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: Date | null;
  scopes: string[];
}

const cfg = () => {
  const e = env();
  return { id: e.GOOGLE_CLIENT_ID, secret: e.GOOGLE_CLIENT_SECRET };
};

export const gmailConfigured = () => Boolean(cfg().id && cfg().secret);
export const mailRedirectUri = () => `${env().APP_BASE_URL}/api/v1/mail/callback`;

async function fail(res: Response, what: string): Promise<never> {
  const body = (await readJson(res)) as { error?: { message?: string; status?: string; errors?: { reason?: string }[] } | string; error_description?: string };
  const err = typeof body.error === "object" ? body.error : undefined;
  const code = typeof body.error === "string" ? body.error : (err?.status ?? "");
  const reason = err?.errors?.[0]?.reason ?? "";
  const msg = err?.message ?? body.error_description ?? "";
  if (code === "invalid_grant" || res.status === 401) throw new PlatformError("auth", "Google access expired or was revoked. Reconnect the mailbox.");
  if (res.status === 403 && /accessNotConfigured|has not been used|disabled/i.test(`${reason} ${msg}`)) {
    throw new PlatformError("permission", "The Gmail API isn't enabled for this Google project. Enable it in Google Cloud → APIs & Services → Gmail API.");
  }
  if (res.status === 403 && /insufficient|scope/i.test(`${reason} ${msg}`)) throw new PlatformError("auth", "Gmail permission is missing. Reconnect and allow reading and sending mail.");
  if (res.status === 403 && /rateLimit|quota|userRateLimit/i.test(`${reason} ${msg}`)) throw new PlatformError("rate_limit", "Gmail rate limit reached. Trying again soon.", { retryAfterSec: 120 });
  throw errorFromStatus(res.status, msg ? `${what}: ${msg.slice(0, 200)}` : "", res);
}

export function buildAuthorizeUrl(state: string): string {
  const u = new URL(AUTH);
  for (const [k, v] of Object.entries({
    client_id: cfg().id!,
    redirect_uri: mailRedirectUri(),
    response_type: "code",
    scope: GMAIL_SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    state,
  }))
    u.searchParams.set(k, v);
  return u.toString();
}

async function tokenRequest(params: Record<string, string>): Promise<MailTokens> {
  const res = await platformFetch(TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: cfg().id!, client_secret: cfg().secret!, ...params }),
  });
  if (!res.ok) await fail(res, "Google sign-in");
  const b = (await readJson(res)) as { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string };
  if (!b.access_token) throw new PlatformError("auth", "Google did not return an access token.");
  return { accessToken: b.access_token, refreshToken: b.refresh_token ?? null, expiresAt: expiresAtFrom(b.expires_in), scopes: (b.scope ?? "").split(" ").filter(Boolean) };
}

export const exchangeCode = (code: string) => tokenRequest({ grant_type: "authorization_code", code, redirect_uri: mailRedirectUri() });
export const refreshAccessToken = (refreshToken: string) => tokenRequest({ grant_type: "refresh_token", refresh_token: refreshToken });

export async function revokeToken(token: string): Promise<boolean> {
  try {
    const res = await platformFetch(REVOKE, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token }) });
    return res.ok;
  } catch {
    return false;
  }
}

async function get<T>(path: string, token: string): Promise<T> {
  const res = await platformFetch(`${API}${path}`, { headers: bearer(token) });
  if (!res.ok) await fail(res, "Gmail");
  return (await readJson(res)) as T;
}

export async function getProfile(token: string): Promise<{ email: string }> {
  const p = await get<{ emailAddress?: string }>("/profile", token);
  if (!p.emailAddress) throw new PlatformError("validation", "Gmail didn't return the mailbox address.");
  return { email: p.emailAddress.toLowerCase() };
}

/** Message ids in the inbox received after `afterMs`, newest first (all pages, up to `max`). Promotions, social, forums and updates are excluded by Gmail itself. */
export async function listInboxIds(token: string, afterMs: number, max = 1000): Promise<string[]> {
  const q = `in:inbox after:${Math.floor(afterMs / 1000)} -category:promotions -category:social -category:forums -category:updates -in:chats`;
  const ids: string[] = [];
  let pageToken: string | undefined;
  do {
    const params = new URLSearchParams({ q, maxResults: "100", ...(pageToken ? { pageToken } : {}) });
    const r = await get<{ messages?: { id: string }[]; nextPageToken?: string }>(`/messages?${params}`, token);
    ids.push(...(r.messages ?? []).map((m) => m.id));
    pageToken = r.nextPageToken;
  } while (pageToken && ids.length < max);
  return ids;
}

export async function fetchEmail(token: string, id: string): Promise<ParsedEmail> {
  const m = await get<GmailMessage>(`/messages/${encodeURIComponent(id)}?format=full`, token);
  return parseGmailMessage(m);
}

/** Sends a plain-text reply inside the conversation. Never retried automatically after a network error: it may have gone out. */
export async function sendReply(token: string, input: ReplyMime & { threadId: string; auto: boolean }): Promise<{ id: string; threadId: string }> {
  const raw = toBase64Url(buildReplyMime(input, { auto: input.auto }));
  const res = await platformFetch(
    `${API}/messages/send`,
    { method: "POST", headers: { ...bearer(token), "Content-Type": "application/json" }, body: JSON.stringify({ raw, threadId: input.threadId }) },
    { ambiguous: true },
  );
  if (!res.ok) await fail(res, "Gmail");
  const b = (await readJson(res)) as { id?: string; threadId?: string };
  if (!b.id) throw new PlatformError("ambiguous", "Gmail did not confirm the reply. Check your Sent folder before retrying.");
  return { id: b.id, threadId: b.threadId ?? input.threadId };
}

/** True when someone already replied from this mailbox (a Sent message) after `afterMs` in the conversation. */
export async function threadHasReplyAfter(token: string, threadId: string, afterMs: number): Promise<boolean> {
  const t = await get<{ messages?: { labelIds?: string[]; internalDate?: string }[] }>(`/threads/${encodeURIComponent(threadId)}?format=minimal`, token);
  return (t.messages ?? []).some((m) => m.labelIds?.includes("SENT") && Number(m.internalDate) > afterMs);
}
