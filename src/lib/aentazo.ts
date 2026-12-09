// lib/aentazo.ts — server-only (reads the API key)
import "server-only";

const API = (process.env.AENTAZO_API_URL || "https://agents.layerflow.dev").replace(/\/$/, "");
const KEY = process.env.AENTAZO_API_KEY || "";

export type AentazoPost = {
  slug: string;
  title?: string;
  excerpt?: string;
  summary?: string;
  category?: string;
  readingTime?: string;
  publishedAt?: string;
  createdAt?: string;
  author?: string;
  hero?: string;
  content?: string;
  html?: string;
  sections?: Array<{ heading: string; body: string[] }>;
  [key: string]: unknown;
};

async function az<T>(path: string): Promise<T> {
  if (!KEY) {
    throw new Error("AENTAZO_API_KEY is not set");
  }
  const res = await fetch(`${API}/api/public/v1${path}`, {
    headers: { Authorization: `Bearer ${KEY}`, Accept: "application/json" },
    next: { revalidate: 300, tags: ["aentazo"] },
  });
  if (!res.ok) {
    throw new Error(`Aentazo ${path} failed: ${res.status}`);
  }
  return (await res.json()) as T;
}

/** Published posts, newest first. */
export function getPosts(opts: { limit?: number; tag?: string } = {}) {
  const q = new URLSearchParams({ limit: String(opts.limit ?? 20) });
  if (opts.tag) q.set("tag", opts.tag);
  return az<{ items: AentazoPost[]; total: number }>(`/content?${q}`);
}

/** One published post by slug, or null. */
export async function getPost(slug: string) {
  try {
    return await az<AentazoPost>(`/content/${encodeURIComponent(slug)}`);
  } catch {
    return null;
  }
}

/** Records from a public dataset (optional helper). */
export function getRecords(
  dataset: string,
  opts: { q?: string; limit?: number; sort?: string } = {},
) {
  const q = new URLSearchParams({ limit: String(opts.limit ?? 50) });
  if (opts.q) q.set("q", opts.q);
  if (opts.sort) q.set("sort", opts.sort);
  return az<{ items: any[]; total: number }>(
    `/datasets/${encodeURIComponent(dataset)}/records?${q}`,
  );
}
