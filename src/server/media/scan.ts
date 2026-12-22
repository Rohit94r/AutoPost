import "server-only";
import sharp from "sharp";
import { env } from "@/server/env";
import { badRequest } from "@/server/errors";
import { logger } from "@/server/logger";

/** Standard anti-virus test file. Always blocked, so the hook can be verified without real malware. */
const EICAR = "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";

export type Scanner = (data: Buffer, meta: { filename: string; mime: string }) => Promise<{ infected: boolean; reason?: string }>;

/**
 * Pluggable upload scanner. Set MALWARE_SCAN_URL to a service that accepts the raw bytes
 * (POST application/octet-stream, optional Bearer MALWARE_SCAN_TOKEN) and answers JSON
 * `{ "infected": boolean }` (e.g. a thin wrapper around ClamAV). With the URL set the scan is
 * fail-closed: if the scanner is unreachable the upload is rejected. Without it only the built-in
 * EICAR check runs.
 */
const httpScanner: Scanner = async (data, meta) => {
  const e = env();
  const res = await fetch(e.MALWARE_SCAN_URL!, {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream", "X-Filename": encodeURIComponent(meta.filename), ...(e.MALWARE_SCAN_TOKEN ? { Authorization: `Bearer ${e.MALWARE_SCAN_TOKEN}` } : {}) },
    body: new Uint8Array(data),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`scanner HTTP ${res.status}`);
  const body = (await res.json()) as { infected?: boolean; reason?: string };
  return { infected: body.infected === true, reason: body.reason };
};

let custom: Scanner | undefined;
export const setScannerForTesting = (s: Scanner | undefined) => {
  custom = s;
};

export async function scanUpload(data: Buffer, meta: { filename: string; mime: string }) {
  if (data.includes(EICAR)) throw badRequest("This file was blocked by the malware check.");
  const scanner = custom ?? (env().MALWARE_SCAN_URL ? httpScanner : null);
  if (!scanner) return;
  try {
    const r = await scanner(data, meta);
    if (r.infected) {
      logger.warn({ mime: meta.mime, reason: r.reason }, "upload blocked by malware scanner");
      throw badRequest("This file was blocked by the malware check.");
    }
  } catch (err) {
    if (err instanceof Error && err.name === "AppError") throw err;
    logger.error({ err }, "malware scanner unavailable");
    throw badRequest("We couldn't verify this file is safe right now. Please try again shortly.");
  }
}

/**
 * Re-encodes a still image without EXIF/XMP/IPTC (GPS location, camera serial, editing history).
 * Orientation is applied to the pixels first so photos don't turn sideways. GIFs are left untouched
 * (re-encoding would drop animation). Controlled by STRIP_IMAGE_METADATA (default on).
 */
export async function stripImageMetadata(data: Buffer, mime: string): Promise<Buffer> {
  if (!env().STRIP_IMAGE_METADATA || mime === "image/gif") return data;
  const img = sharp(data).rotate();
  if (mime === "image/jpeg") return img.jpeg({ quality: 95, mozjpeg: true }).toBuffer();
  if (mime === "image/png") return img.png({ compressionLevel: 9 }).toBuffer();
  if (mime === "image/webp") return img.webp({ quality: 95 }).toBuffer();
  return data;
}
