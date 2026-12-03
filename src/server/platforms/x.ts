import "server-only";
import { MAX_THREAD_POSTS, splitThread } from "@/lib/platforms";
import { env } from "@/server/env";
import { errorFromStatus, expiresAtFrom, platformFetch, readJson, retryAfterFrom, sleep } from "./http";
import { PlatformError, type AccountStats, type ConnectedProfile, type EngagementInput, type MetricValue, type PlatformAdapter, type PublishInput, type PublishResult, type RemotePost, type ReplyInput, type TokenSet } from "./types";

/**
 * X adapter — OAuth 2.0 Authorization Code with PKCE + X API v2 (posts, v2 media upload).
 * Docs: docs.x.com/x-api/posts/create-post, docs.x.com/x-api/media/upload-media
 * X uses pay-per-use pricing; posts containing URLs cost more (surfaced in the composer).
 */
const AUTH_URL = "https://x.com/i/oauth2/authorize";
const API = "https://api.x.com/2";
const CHUNK = 4 * 1024 * 1024;

export class XAdapter implements PlatformAdapter {
  readonly platform = "x" as const;
  readonly usesPkce = true;

  private get cfg() {
    const e = env();
    return { id: e.X_CLIENT_ID, secret: e.X_CLIENT_SECRET, metrics: e.ANALYTICS_X_ENABLED };
  }

  isConfigured() {
    return Boolean(this.cfg.id && this.cfg.secret);
  }

  requestedScopes() {
    return ["tweet.read", "tweet.write", "users.read", "media.write", "offline.access"];
  }

  requiredPublishScopes() {
    return ["tweet.write", "users.read"];
  }

  private basic() {
    return `Basic ${Buffer.from(`${this.cfg.id}:${this.cfg.secret}`).toString("base64")}`;
  }

  private async fail(res: Response): Promise<never> {
    const body = (await readJson(res)) as { detail?: string; title?: string; error_description?: string; errors?: { message?: string }[]; type?: string };
    const msg = body.detail ?? body.error_description ?? body.errors?.[0]?.message ?? body.title ?? "";
    const requestId = res.headers.get("x-transaction-id");
    if (res.status === 402 || /credits|client-not-enrolled|not enrolled|access level/i.test(`${msg} ${body.type ?? ""}`)) {
      throw new PlatformError("permission", `X API access problem: ${msg || "insufficient credits or access level"}. Check your X developer account billing/plan.`, { status: res.status, requestId });
    }
    if (res.status === 403 && /duplicate/i.test(msg)) {
      throw new PlatformError("validation", "X rejected this as duplicate content (an identical post already exists).", { status: res.status, requestId });
    }
    if (res.status === 429) throw new PlatformError("rate_limit", "X rate limit reached. Will retry after the reset window.", { status: 429, retryAfterSec: retryAfterFrom(res, 900), requestId });
    if (res.status === 400 && /invalid_grant|invalid_request/i.test(JSON.stringify(body))) {
      throw new PlatformError("auth", "X authorization is invalid or expired. Reconnect the account.", { status: 400, requestId });
    }
    throw errorFromStatus(res.status, msg ? `X: ${msg}` : "", res, requestId);
  }

  buildAuthorizeUrl({ state, redirectUri, codeChallenge }: { state: string; redirectUri: string; codeChallenge?: string }) {
    if (!codeChallenge) throw new Error("PKCE code challenge required for X");
    const u = new URL(AUTH_URL);
    u.searchParams.set("response_type", "code");
    u.searchParams.set("client_id", this.cfg.id!);
    u.searchParams.set("redirect_uri", redirectUri);
    u.searchParams.set("scope", this.requestedScopes().join(" "));
    u.searchParams.set("state", state);
    u.searchParams.set("code_challenge", codeChallenge);
    u.searchParams.set("code_challenge_method", "S256");
    return u.toString();
  }

  private async token(params: Record<string, string>): Promise<TokenSet> {
    const res = await platformFetch(`${API}/oauth2/token`, {
      method: "POST",
      headers: { Authorization: this.basic(), "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(params),
    });
    if (!res.ok) await this.fail(res);
    const b = (await readJson(res)) as { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string };
    if (!b.access_token) throw new PlatformError("auth", "X did not return an access token.");
    return { accessToken: b.access_token, refreshToken: b.refresh_token ?? null, expiresAt: expiresAtFrom(b.expires_in), scopes: (b.scope ?? "").split(" ").filter(Boolean) };
  }

  exchangeCode({ code, redirectUri, codeVerifier }: { code: string; redirectUri: string; codeVerifier?: string }) {
    if (!codeVerifier) throw new PlatformError("auth", "Missing PKCE verifier.");
    return this.token({ code, grant_type: "authorization_code", redirect_uri: redirectUri, code_verifier: codeVerifier });
  }

  canRefresh(t: { refreshToken?: string | null }) {
    return Boolean(t.refreshToken);
  }

  /** Always persist the returned refresh token — X may rotate it. */
  refresh({ refreshToken }: { refreshToken?: string | null }) {
    if (!refreshToken) throw new PlatformError("auth", "No X refresh token. Reconnect the account.");
    return this.token({ grant_type: "refresh_token", refresh_token: refreshToken });
  }

  async fetchAccounts(tokens: TokenSet): Promise<ConnectedProfile[]> {
    const res = await platformFetch(`${API}/users/me?user.fields=profile_image_url,username,name`, { headers: { Authorization: `Bearer ${tokens.accessToken}` } });
    if (!res.ok) await this.fail(res);
    const { data } = (await readJson(res)) as { data?: { id: string; name: string; username: string; profile_image_url?: string } };
    if (!data?.id) throw new PlatformError("auth", "X did not return the user id.");
    const canPost = tokens.scopes.length === 0 || tokens.scopes.includes("tweet.write");
    return [
      {
        externalId: data.id,
        displayName: data.name,
        username: data.username,
        avatarUrl: data.profile_image_url ?? null,
        accountType: "user",
        eligible: canPost,
        eligibilityReason: canPost ? undefined : "The tweet.write permission was not granted.",
        metadata: { mediaWrite: tokens.scopes.includes("media.write") },
      },
    ];
  }

  async revoke({ accessToken, refreshToken }: { accessToken: string; refreshToken?: string | null }) {
    let revoked = false;
    for (const [token, hint] of [
      [refreshToken, "refresh_token"],
      [accessToken, "access_token"],
    ] as const) {
      if (!token) continue;
      try {
        const res = await platformFetch(`${API}/oauth2/revoke`, {
          method: "POST",
          headers: { Authorization: this.basic(), "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ token, token_type_hint: hint }),
        });
        revoked ||= res.ok;
      } catch {
        /* best effort */
      }
    }
    return { revoked };
  }

  private async uploadMedia(token: string, media: PublishInput["media"][number], signal?: AbortSignal): Promise<string> {
    const data = await media.load();
    const auth = { Authorization: `Bearer ${token}` };
    if (media.kind === "image" && data.length <= 5 * 1024 * 1024) {
      const form = new FormData();
      form.append("media", new Blob([new Uint8Array(data)], { type: media.mimeType }), "upload");
      form.append("media_category", media.mimeType === "image/gif" ? "tweet_gif" : "tweet_image");
      const res = await platformFetch(`${API}/media/upload`, { method: "POST", headers: auth, body: form, signal }, { timeoutMs: 120_000 });
      if (!res.ok) await this.fail(res);
      const { data: d } = (await readJson(res)) as { data?: { id?: string } };
      if (!d?.id) throw new PlatformError("media", "X did not return a media id.");
      return d.id;
    }

    const category = media.kind === "video" ? "tweet_video" : media.mimeType === "image/gif" ? "tweet_gif" : "tweet_image";
    const init = await platformFetch(`${API}/media/upload/initialize`, {
      method: "POST",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({ media_type: media.mimeType, total_bytes: data.length, media_category: category }),
      signal,
    });
    if (!init.ok) await this.fail(init);
    const id = ((await readJson(init)) as { data?: { id?: string } }).data?.id;
    if (!id) throw new PlatformError("media", "X did not return a media upload id.");

    for (let i = 0, seg = 0; i < data.length; i += CHUNK, seg++) {
      const form = new FormData();
      form.append("segment_index", String(seg));
      form.append("media", new Blob([new Uint8Array(data.subarray(i, i + CHUNK))]), "chunk");
      const res = await platformFetch(`${API}/media/upload/${id}/append`, { method: "POST", headers: auth, body: form, signal }, { timeoutMs: 180_000 });
      if (!res.ok) await this.fail(res);
    }

    const fin = await platformFetch(`${API}/media/upload/${id}/finalize`, { method: "POST", headers: auth, signal });
    if (!fin.ok) await this.fail(fin);
    let info = ((await readJson(fin)) as { data?: { processing_info?: { state?: string; check_after_secs?: number } } }).data?.processing_info;
    for (let i = 0; info && info.state !== "succeeded" && i < 60; i++) {
      if (info.state === "failed") throw new PlatformError("media", "X could not process the media file.");
      await sleep(Math.max(1, info.check_after_secs ?? 5) * 1000, signal);
      const st = await platformFetch(`${API}/media/upload?command=STATUS&media_id=${id}`, { headers: auth, signal });
      if (!st.ok) await this.fail(st);
      info = ((await readJson(st)) as { data?: { processing_info?: { state?: string; check_after_secs?: number } } }).data?.processing_info;
    }
    if (info && info.state !== "succeeded") throw new PlatformError("transient", "X is still processing the media. Will retry.");
    return id;
  }

  private async createPost(token: string, body: Record<string, unknown>) {
    const res = await platformFetch(
      `${API}/tweets`,
      { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) },
      { ambiguous: true, timeoutMs: 60_000 },
    );
    if (!res.ok) await this.fail(res);
    const { data } = (await readJson(res)) as { data?: { id?: string } };
    if (!data?.id) throw new PlatformError("ambiguous", "X did not return a post id. Check your profile before retrying.");
    return { id: data.id, requestId: res.headers.get("x-transaction-id") };
  }

  /**
   * One post, or a thread when the text has "---" separator lines: media go on the first post and
   * every later post replies to the one before it. An optional first comment replies to the last.
   */
  async publish(input: PublishInput): Promise<PublishResult> {
    if (input.media.length > 4) throw new PlatformError("validation", "X allows up to 4 media items.");
    if (input.media.some((m) => m.kind === "video") && input.media.length > 1) {
      throw new PlatformError("validation", "X allows one video per post (without other media).");
    }
    const parts = splitThread(input.text);
    if (parts.length > MAX_THREAD_POSTS) throw new PlatformError("validation", `X threads here are limited to ${MAX_THREAD_POSTS} posts.`);
    const mediaIds: string[] = [];
    for (const m of input.media) mediaIds.push(await this.uploadMedia(input.accessToken, m, input.signal));
    const body: Record<string, unknown> = { text: parts[0] };
    if (mediaIds.length) body.media = { media_ids: mediaIds };
    const first = await this.createPost(input.accessToken, body);

    // The first post is live: later failures become warnings so a retry never double-posts.
    const warnings: string[] = [];
    let last = first.id;
    const rest = [...parts.slice(1), ...(input.options?.firstComment?.trim() ? [input.options.firstComment.trim()] : [])];
    for (let i = 0; i < rest.length; i++) {
      try {
        last = (await this.createPost(input.accessToken, { text: rest[i], reply: { in_reply_to_tweet_id: last } })).id;
      } catch (err) {
        const isComment = i >= parts.length - 1;
        warnings.push(
          isComment
            ? `The first reply wasn't posted: ${(err as Error).message}`
            : `The thread stopped after post ${i + 1} of ${parts.length}: ${(err as Error).message} Post the rest by hand.`,
        );
        break;
      }
    }
    const handle = input.account.username;
    return {
      externalPostId: first.id,
      url: handle ? `https://x.com/${handle}/status/${first.id}` : `https://x.com/i/web/status/${first.id}`,
      platformRequestId: first.requestId,
      warnings,
    };
  }

  async fetchMetrics({ accessToken, externalPostId }: { accessToken: string; externalPostId: string }): Promise<MetricValue[]> {
    const names = { impressions: "impression_count", likes: "like_count", replies: "reply_count", reposts: "retweet_count", quotes: "quote_count", bookmarks: "bookmark_count" } as const;
    if (!this.cfg.metrics) {
      return Object.keys(names).map((metric) => ({
        metric,
        value: null,
        availability: "unavailable" as const,
        note: "X metrics collection is off (each read is billed). Set ANALYTICS_X_ENABLED=true to enable.",
      }));
    }
    const res = await platformFetch(`${API}/tweets/${externalPostId}?tweet.fields=public_metrics`, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (!res.ok) {
      const availability = res.status === 403 || res.status === 402 ? "permission_missing" : "unavailable";
      return Object.keys(names).map((metric) => ({ metric, value: null, availability }));
    }
    const pm = ((await readJson(res)) as { data?: { public_metrics?: Record<string, number> } }).data?.public_metrics ?? {};
    return Object.entries(names).map(([metric, key]) =>
      typeof pm[key] === "number" ? { metric, value: pm[key]!, availability: "available" as const } : { metric, value: null, availability: "unsupported" as const },
    );
  }

  private async getJson<T>(path: string, token: string): Promise<T> {
    const res = await platformFetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) await this.fail(res);
    return (await readJson(res)) as T;
  }

  private toItems(
    body: { data?: { id: string; text: string; author_id?: string; created_at?: string; conversation_id?: string; in_reply_to_user_id?: string }[]; includes?: { users?: { id: string; name: string; username: string; profile_image_url?: string }[] } },
    kind: "comment" | "mention",
    ownId: string,
  ): EngagementInput[] {
    const users = new Map((body.includes?.users ?? []).map((u) => [u.id, u]));
    return (body.data ?? []).map((t) => {
      const u = t.author_id ? users.get(t.author_id) : undefined;
      return {
        externalId: t.id,
        kind,
        postExternalId: t.conversation_id ?? null,
        parentExternalId: t.conversation_id ?? null,
        authorName: u?.name ?? null,
        authorHandle: u?.username ?? null,
        authorExternalId: t.author_id ?? null,
        authorAvatarUrl: u?.profile_image_url ?? null,
        text: t.text,
        permalink: u ? `https://x.com/${u.username}/status/${t.id}` : `https://x.com/i/web/status/${t.id}`,
        occurredAt: t.created_at ? new Date(t.created_at) : new Date(),
        isOwn: t.author_id === ownId,
      };
    });
  }

  private static readonly FIELDS = "tweet.fields=created_at,conversation_id,author_id,in_reply_to_user_id&expansions=author_id&user.fields=username,name,profile_image_url";

  /** Replies in the post's conversation (search covers the last 7 days; each post read is billed). */
  async fetchComments({ accessToken, account, postExternalId }: { accessToken: string; account: PublishInput["account"]; postExternalId: string }) {
    const q = encodeURIComponent(`conversation_id:${postExternalId}`);
    const body = await this.getJson<Parameters<XAdapter["toItems"]>[0]>(`/tweets/search/recent?query=${q}&max_results=50&${XAdapter.FIELDS}`, accessToken);
    return this.toItems(body, "comment", account.externalAccountId).filter((i) => i.externalId !== postExternalId);
  }

  async fetchMentions({ accessToken, account }: { accessToken: string; account: PublishInput["account"] }) {
    const body = await this.getJson<Parameters<XAdapter["toItems"]>[0]>(`/users/${account.externalAccountId}/mentions?max_results=50&${XAdapter.FIELDS}`, accessToken);
    return this.toItems(body, "mention", account.externalAccountId);
  }

  /** Since Feb 2026, self-serve API replies only work when the author mentioned or quoted you. */
  async reply({ accessToken, target, text }: ReplyInput) {
    const res = await platformFetch(`${API}/tweets`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ text, reply: { in_reply_to_tweet_id: target.externalId } }),
    });
    if (res.status === 403) {
      const b = (await readJson(res)) as { detail?: string };
      throw new PlatformError("permission", `X only allows API replies to posts that mention or quote you. ${b.detail ?? ""}`.trim());
    }
    if (!res.ok) await this.fail(res);
    const { data } = (await readJson(res)) as { data?: { id?: string } };
    if (!data?.id) throw new PlatformError("ambiguous", "X didn't confirm the reply.");
    return { externalId: data.id, url: `https://x.com/i/web/status/${data.id}` };
  }

  async fetchRecentPosts({ accessToken, account, limit }: { accessToken: string; account: PublishInput["account"]; limit: number }): Promise<RemotePost[]> {
    const body = await this.getJson<{ data?: { id: string; text: string; created_at?: string }[] }>(
      `/users/${account.externalAccountId}/tweets?max_results=${Math.max(5, Math.min(limit, 20))}&exclude=replies,retweets&tweet.fields=created_at`,
      accessToken,
    );
    return (body.data ?? []).map((t) => ({
      externalPostId: t.id,
      url: account.username ? `https://x.com/${account.username}/status/${t.id}` : null,
      text: t.text,
      publishedAt: t.created_at ? new Date(t.created_at) : new Date(),
    }));
  }

  async fetchAccountStats({ accessToken }: { accessToken: string; account: PublishInput["account"] }): Promise<AccountStats> {
    const body = await this.getJson<{ data?: { public_metrics?: { followers_count?: number; following_count?: number; tweet_count?: number } } }>("/users/me?user.fields=public_metrics", accessToken);
    const m = body.data?.public_metrics;
    return { followers: m?.followers_count ?? null, following: m?.following_count ?? null, posts: m?.tweet_count ?? null };
  }

}
