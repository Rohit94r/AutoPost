import "server-only";
import { platformFetch } from "./http";

export interface LinkPreview {
  url: string;
  title: string | null;
  description: string | null;
  image: string | null;
}

const MAX_HTML = 512 * 1024;
const MAX_IMAGE = 5 * 1024 * 1024;

const decode = (s: string) =>
  s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(Number.parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

/** Read `<meta property|name="key" content="…">` in either attribute order. */
function metaContent(html: string, keys: string[]): string | null {
  for (const key of keys) {
    const k = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const a = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${k}["'][^>]*content=["']([^"']*)["']`, "i"));
    const b = html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${k}["']`, "i"));
    const v = a?.[1] ?? b?.[1];
    if (v && decode(v)) return decode(v);
  }
  return null;
}

/** Parse Open Graph / Twitter card / <title> data out of an HTML page (exported for tests). */
export function parseLinkPreview(html: string, pageUrl: string): LinkPreview {
  const title = metaContent(html, ["og:title", "twitter:title"]) ?? (html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] ? decode(html.match(/<title[^>]*>([^<]*)<\/title>/i)![1]!) : null);
  const description = metaContent(html, ["og:description", "twitter:description", "description"]);
  const rawImage = metaContent(html, ["og:image:secure_url", "og:image", "twitter:image"]);
  let image: string | null = null;
  if (rawImage) {
    try {
      image = new URL(rawImage, pageUrl).toString();
    } catch {
      image = null;
    }
  }
  return { url: pageUrl, title: title || null, description, image };
}

/** Read at most `cap` bytes. Over the cap: the first `cap` bytes when `truncate`, else null. */
async function readCapped(res: Response, cap: number, truncate = false): Promise<Uint8Array | null> {
  if (!res.body) {
    const all = new Uint8Array(await res.arrayBuffer());
    return all.length > cap && !truncate ? null : all.slice(0, cap);
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (total + value.length > cap) {
      await reader.cancel().catch(() => undefined);
      if (!truncate) return null;
      chunks.push(value.subarray(0, cap - total));
      total = cap;
      break;
    }
    total += value.length;
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

/**
 * Fetch a public HTTPS page and read its title, description and image (best effort: null on any
 * failure). The URL is user-supplied, so every hop is checked against private addresses.
 */
export async function fetchLinkPreview(url: string): Promise<LinkPreview | null> {
  try {
    const res = await platformFetch(
      url,
      { headers: { "User-Agent": "FLOWT-LinkPreview/1.0 (+link cards)", Accept: "text/html,application/xhtml+xml" } },
      { userHost: true, maxRedirects: 3, timeoutMs: 8_000 },
    );
    if (!res.ok || !/html/i.test(res.headers.get("content-type") ?? "")) return null;
    // A page bigger than the cap still has its <head> in the first part.
    const html = new TextDecoder().decode((await readCapped(res, MAX_HTML, true)) ?? new Uint8Array());
    return parseLinkPreview(html, res.url || url);
  } catch {
    return null;
  }
}

/** Download a preview image (JPEG/PNG/GIF, ≤ 5 MB) for platforms that need the bytes. */
export async function fetchPreviewImage(url: string): Promise<{ data: Buffer; mimeType: string } | null> {
  try {
    const res = await platformFetch(url, { headers: { "User-Agent": "FLOWT-LinkPreview/1.0" } }, { userHost: true, maxRedirects: 3, timeoutMs: 10_000 });
    const type = (res.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
    if (!res.ok || !["image/jpeg", "image/png", "image/gif"].includes(type)) return null;
    const bytes = await readCapped(res, MAX_IMAGE);
    return bytes ? { data: Buffer.from(bytes), mimeType: type } : null;
  } catch {
    return null;
  }
}
