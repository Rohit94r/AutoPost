import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

// Browsers upload large files straight to the storage bucket (see src/lib/upload.ts), so the
// bucket's origin must be allowed for fetch. R2 and AWS S3 hosts, plus any custom S3_ENDPOINT.
const storageOrigins = ["https://*.r2.cloudflarestorage.com", "https://*.amazonaws.com"];
if (process.env.S3_ENDPOINT && URL.canParse(process.env.S3_ENDPOINT)) {
  const u = new URL(process.env.S3_ENDPOINT);
  storageOrigins.push(u.origin, `${u.protocol}//*.${u.host}`);
}

// Content-Security-Policy: scripts/styles from self only (Next needs 'unsafe-inline' for its
// bootstrap scripts unless nonces are used). Images may come from the configured storage CDN.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com${isProd ? "" : " 'unsafe-eval'"}`,
  "frame-src https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  "font-src 'self' data:",
  `connect-src 'self' ${storageOrigins.join(" ")}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self' https://www.linkedin.com https://www.instagram.com https://x.com https://twitter.com https://accounts.google.com",
  "object-src 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  ...(isProd ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }] : []),
];

const nextConfig: NextConfig = {
  // Records that this app was upgraded by the security policy (read by `next upgrade`).
  // workerThreads: shared hosts (Hostinger) block the loopback TCP that PostCSS child processes need.
  experimental: { agentUpgrade: "security", turbopackPluginRuntimeStrategy: "workerThreads" },
  poweredByHeader: false,
  serverExternalPackages: ["sharp", "pino", "bullmq", "ioredis", "unpdf", "postgres"],
  // next/image only optimises our own bundled assets; user media is rendered with plain <img> from
  // signed URLs. Allow just Google avatars and the configured storage host, never "**".
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
      ...(process.env.S3_ENDPOINT && URL.canParse(process.env.S3_ENDPOINT)
        ? [{ protocol: new URL(process.env.S3_ENDPOINT).protocol.replace(":", "") as "http" | "https", hostname: new URL(process.env.S3_ENDPOINT).hostname }]
        : []),
    ],
  },
  // Pages merged in the v2 navigation: Documents → Create post, Library → History, Autopilot → Inbox.
  // /studio is a real page now (the thirteen playbooks), so it must not redirect.
  async redirects() {
    return [
      { source: "/documents", destination: "/compose?start=document", permanent: true },
      { source: "/documents/:id", destination: "/compose?document=:id", permanent: true },
      { source: "/library", destination: "/history?tab=posts", permanent: true },
      { source: "/autopilot", destination: "/inbox?tab=autopilot", permanent: true },
    ];
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Private document previews are embedded same-origin on the review page.
      {
        source: "/api/v1/documents/:id/file",
        headers: [
          { key: "Content-Security-Policy", value: "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; object-src 'self'; frame-ancestors 'self'" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
        ],
      },
    ];
  },
};

export default nextConfig;
