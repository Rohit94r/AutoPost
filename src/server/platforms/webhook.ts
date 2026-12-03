import "server-only";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { env } from "@/server/env";
import { BaseAdapter, meta } from "./base";
import { assertPublicHttpsUrl, platformFetch, readJson } from "./http";
import { PlatformError, type CredentialField, type PublishInput, type PublishResult } from "./types";
import { textToHtml } from "./wordpress";

/**
 * "Your website" (a personal site that isn't WordPress). Two ways to get posts onto it, use either
 * or both:
 * - Pull: the site reads FLOWT's public JSON Feed / RSS for this connection (no server code).
 * - Push: FLOWT POSTs each post as signed JSON to the site's endpoint:
 *     X-FLOWT-Timestamp: <unix seconds>
 *     X-FLOWT-Signature: sha256=<hex HMAC-SHA256(secret, `${timestamp}.${body}`)>
 */
export function signWebhook(secret: string, timestamp: number, body: string) {
  return `sha256=${createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex")}`;
}

const slugPart = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");

/** Stable, URL-safe slug for a post: its title plus a short id so two posts never collide. */
export const websiteSlug = (title: string, id: string) => [slugPart(title), id.replace(/-/g, "").slice(0, 6)].filter(Boolean).join("-");

/** The post title for the site: the version's title, else the first line of the text. */
export function websiteTitle(title: string | null | undefined, text: string) {
  const t = title?.trim();
  if (t && t !== "Untitled post") return t.slice(0, 200);
  const first = text.trim().split("\n")[0]?.replace(/[#*_>`]/g, "").trim() ?? "";
  return (first.length > 100 ? `${first.slice(0, 97).trimEnd()}…` : first) || "Post";
}

export const excerptOf = (text: string, max = 200) => {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
};

export const hashtagsOf = (text: string) => [...new Set([...text.matchAll(/(?:^|\s)#([\p{L}\p{N}_]+)/gu)].map((m) => m[1]!.toLowerCase()))];

/** Public feed + media URLs for one website connection. */
export function feedUrls(feedKey: string) {
  const base = `${env().APP_BASE_URL}/api/public/site/${feedKey}`;
  return { json: `${base}/posts.json`, rss: `${base}/rss.xml`, media: (mediaId: string) => `${base}/media/${mediaId}` };
}

export const newFeedKey = () => randomBytes(18).toString("base64url");

export function postUrlFrom(template: string | undefined, slug: string, id: string) {
  if (!template) return null;
  const url = template.replaceAll("{slug}", encodeURIComponent(slug)).replaceAll("{id}", encodeURIComponent(id));
  return /^https?:\/\//i.test(url) ? url : null;
}

export class WebhookAdapter extends BaseAdapter {
  readonly platform = "webhook" as const;

  credentialFields(): CredentialField[] {
    return [
      { key: "siteUrl", label: "Your website address", type: "url", placeholder: "https://yourname.dev", help: "Shown on your posts and used as the feed's home link." },
      {
        key: "postUrlTemplate",
        label: "Post link pattern (optional)",
        type: "text",
        placeholder: "https://yourname.dev/blog/{slug}",
        help: "Where each post lives on your site, so FLOWT can link to it. {slug} and {id} are filled in.",
      },
      {
        key: "url",
        label: "Push endpoint (optional)",
        type: "url",
        placeholder: "https://yourname.dev/api/flowt",
        help: "Leave empty if your site reads the feed. When set, FLOWT sends each post here as signed JSON the moment it publishes.",
      },
      {
        key: "secret",
        label: "Signing secret (only with an endpoint)",
        type: "password",
        help: "Make up a long random value (16+ characters) and store the same value on your server to check the X-FLOWT-Signature header.",
      },
    ];
  }

  private async send(url: string, secret: string, payload: unknown, opts: { ambiguous?: boolean } = {}) {
    const body = JSON.stringify(payload);
    const ts = Math.floor(Date.now() / 1000);
    const res = await platformFetch(
      url,
      { method: "POST", headers: { "Content-Type": "application/json", "User-Agent": "FLOWT-Webhook/1.0", "X-FLOWT-Timestamp": String(ts), "X-FLOWT-Signature": signWebhook(secret, ts, body) }, body },
      { userHost: true, timeoutMs: 20_000, ...opts },
    );
    if (res.status === 410) throw new PlatformError("auth", "Your endpoint returned 410 Gone. Reconnect with a new URL.");
    if (res.status === 429) throw new PlatformError("rate_limit", "Your endpoint is rate limiting requests.", { retryAfterSec: 60 });
    if (res.status >= 500) throw new PlatformError("transient", `Your endpoint returned ${res.status}.`);
    if (!res.ok) throw new PlatformError("validation", `Your endpoint rejected the post (HTTP ${res.status}).`);
    return readJson(res);
  }

  async connectWithCredentials(values: Record<string, string>) {
    const rawSite = values.siteUrl?.trim() ?? "";
    const rawEndpoint = values.url?.trim() ?? "";
    const template = values.postUrlTemplate?.trim() || undefined;
    if (!rawSite && !rawEndpoint) throw new PlatformError("validation", "Enter your website address, a push endpoint, or both.");

    let siteUrl: string | undefined;
    if (rawSite) {
      try {
        const u = new URL(rawSite);
        if (!/^https?:$/.test(u.protocol)) throw new Error();
        siteUrl = u.toString().replace(/\/+$/, "");
      } catch {
        throw new PlatformError("validation", "Your website address must start with https://.");
      }
    }
    if (template && (!/\{(slug|id)\}/.test(template) || !postUrlFrom(template, "test", "id"))) {
      throw new PlatformError("validation", "The post link pattern must be a full URL that contains {slug} or {id}, e.g. https://yourname.dev/blog/{slug}.");
    }

    let endpoint: string | undefined;
    const secret = values.secret?.trim() ?? "";
    if (rawEndpoint) {
      endpoint = (await assertPublicHttpsUrl(rawEndpoint)).toString();
      // The user chooses the secret so their server can verify signatures (a generated one would never be shown to them).
      if (secret.length < 16) throw new PlatformError("validation", "Use a signing secret of at least 16 characters, and store the same value on your server.");
      await this.send(endpoint, secret, { event: "flowt.ping", message: "FLOWT is checking this endpoint. Respond with any 2xx status." });
    }

    const host = new URL(siteUrl ?? endpoint!).host;
    return {
      tokens: { accessToken: endpoint ? secret : "feed-only", refreshToken: null, expiresAt: null, scopes: [] },
      profiles: [
        {
          externalId: createHash("sha256")
            .update(endpoint ?? siteUrl!)
            .digest("hex")
            .slice(0, 24),
          displayName: host,
          username: siteUrl ?? endpoint ?? null,
          accountType: "website",
          eligible: true,
          metadata: {
            ...(endpoint ? { url: endpoint, secretHint: `${secret.slice(0, 4)}…` } : {}),
            ...(siteUrl ? { siteUrl } : {}),
            ...(template ? { postUrlTemplate: template } : {}),
            feedKey: newFeedKey(),
          },
        },
      ],
    };
  }

  async publish(input: PublishInput): Promise<PublishResult> {
    const endpoint = meta(input.account, "url");
    const feedKey = meta(input.account, "feedKey");
    const id = input.idempotencyKey ?? crypto.randomUUID();
    const title = websiteTitle(input.title, input.text);
    const slug = websiteSlug(title, id);
    const templateUrl = postUrlFrom(meta(input.account, "postUrlTemplate"), slug, id);
    if (!endpoint) {
      // Feed-only: the post is live as soon as it's in the feed (the site reads it from there).
      if (!feedKey) throw new PlatformError("validation", "This website connection has no push endpoint or feed. Reconnect it.");
      return { externalPostId: id, url: templateUrl };
    }
    const media = await Promise.all(
      input.media.map(async (m) => ({
        id: m.id,
        // Permanent link while the post is published; falls back to a 24-hour signed link.
        url: feedKey ? feedUrls(feedKey).media(m.id) : await m.publicUrl(24 * 3600),
        mimeType: m.mimeType,
        kind: m.kind,
        altText: m.altText,
        width: m.width,
        height: m.height,
      })),
    );
    const res = (await this.send(
      endpoint,
      input.accessToken,
      {
        event: "post.published",
        id,
        slug,
        title,
        text: input.text,
        html: textToHtml(input.text),
        excerpt: excerptOf(input.text),
        tags: hashtagsOf(input.text),
        link: input.linkUrl ?? null,
        url: templateUrl,
        media,
        publishedAt: new Date().toISOString(),
      },
      { ambiguous: true },
    )) as { id?: string; url?: string };
    return {
      externalPostId: typeof res.id === "string" && res.id ? res.id : id,
      url: typeof res.url === "string" && /^https?:\/\//.test(res.url) ? res.url : templateUrl,
    };
  }
}
