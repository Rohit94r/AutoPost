/** UTM helpers. Client-safe and pure. */
export const UTM_KEYS = ["source", "medium", "campaign", "content", "term"] as const;
export type UtmParams = Partial<Record<(typeof UTM_KEYS)[number], string>>;

/**
 * Adds utm_* parameters to an http(s) URL. Parameters already present on the link are kept, so a
 * hand-tagged link is never overwritten. Non-URLs are returned unchanged.
 */
export function applyUtm(link: string, utm: UtmParams): string {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return link;
  }
  if (!/^https?:$/.test(url.protocol)) return link;
  for (const k of UTM_KEYS) {
    const v = utm[k]?.trim();
    if (v && !url.searchParams.has(`utm_${k}`)) url.searchParams.set(`utm_${k}`, v);
  }
  return url.toString();
}
