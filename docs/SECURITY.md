# Security & privacy

## Controls

| Threat | Control | Where |
|---|---|---|
| Token leakage | AES-256-GCM encrypted tokens in a separate table; never selected into API responses; logger redaction | `crypto/`, `oauth/service.ts`, `logger.ts` |
| Secret exposure | Server-only env (`server-only` import guard); no `NEXT_PUBLIC_` secrets; `.env*` git-ignored; CI check | `env.ts`, `.gitignore`, CI |
| CSRF (API) | Mutations require `Origin` equal to `APP_BASE_URL` and reject `Sec-Fetch-Site: cross-site`; cookies are SameSite=Lax and httpOnly | `http/handler.ts` |
| CSRF (OAuth) | Random single-use `state` stored hashed and bound to user + platform + 10-min expiry; PKCE for X | `oauth/service.ts` |
| Cross-workspace access | Workspace resolved from the session; every query filtered by `workspace_id`; role checks | `auth/session.ts`, services |
| SQL injection | Drizzle parameterised queries only; LIKE input escaped | services |
| XSS | React escaping; no `dangerouslySetInnerHTML`; CSP; uploads served with `nosniff` and their own CSP | `next.config.ts`, routes |
| SSRF | Outbound platform calls limited to HTTPS allow-listed hosts; `redirect: "error"` | `platforms/http.ts` |
| Malicious uploads | Magic-byte detection; extension and declared MIME must match; size limits; images re-encoded for thumbnails; private storage | `media/validate.ts` |
| Prompt injection | Untrusted text fenced; system prompt forbids following it; extractor flags embedded instructions; documents never re-routed to another provider | `ai/prompt-builder.ts`, `documents/service.ts` |
| Duplicate / replayed publishing | Idempotency keys; partial unique index; atomic claim; ambiguous outcomes need confirmation | `publishing/*` |
| AI abuse | Per-user AI rate limit + monthly quota | `rate-limit.ts`, `usage/service.ts` |
| Brute force | better-auth rate limiting with stricter per-endpoint rules (sign-in 8/min, sign-up 5/min, 2FA 6/min); 10+ character passwords; session revocation on password reset; optional TOTP 2FA with backup codes; optional Cloudflare Turnstile (`TURNSTILE_*`) plus a honeypot on sign-up/in | `auth/auth.ts`, `auth-form.tsx` |
| Unauthenticated endpoints | Per-IP Redis-backed limits (memory fallback) on public media, public feeds, webhooks, health and the contact form; webhooks verify HMAC over the raw body; public media is signed, expiring and restricted to `media/`/`derived/` keys | `http/public.ts`, `rate-limit.ts` |
| Feed import SSRF | https only, public IPs only (DNS-checked each hop), redirects re-validated, 2 MB cap, no XML entity expansion | `planning/feeds.ts` |
| Image proxy abuse | `images.remotePatterns` limited to Google avatars and the configured `S3_ENDPOINT` host | `next.config.ts` |
| Uploads | Allow-listed types by magic bytes (SVG and scripts are never accepted), size limits, EXIF/GPS stripped from still images (`STRIP_IMAGE_METADATA`), EICAR check plus an optional fail-closed scanner (`MALWARE_SCAN_URL`) on both media and document paths | `media/scan.ts`, `media/validate.ts` |
| Inline script injection | App and auth pages use a per-request nonce CSP with `strict-dynamic` (no `unsafe-inline` scripts); static marketing pages keep the static policy so they stay cacheable | `proxy.ts` |
| Team access | Invites store only a token hash, bind to the invited email, expire in 7 days, are single-use and seat-limited; the owner can't be demoted or removed | `workspaces/team.ts` |
| New-device sign-in | Email when a session starts from an unseen IP + browser (when email is configured and the user hasn't opted out) | `auth/auth.ts` |
| Headers | CSP, HSTS (prod), X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy | `next.config.ts` |

## Route protection model

| Route group | Model |
|---|---|
| `/api/v1/*` | `apiRoute`: same-origin + Sec-Fetch-Site, session, workspace membership + minimum role, per-user rate limit, zod validation. Admin routes also require `ADMIN_EMAILS`. |
| `/api/auth/*` | better-auth (trusted origin = `APP_BASE_URL`, httpOnly SameSite=Lax cookies, per-endpoint rate limits) |
| `/api/cron/tick` | `CRON_SECRET` bearer, timing-safe compare; closed (503) in production when unset; each task is claimed atomically |
| `/api/v1/mail/*` | as `/api/v1/*`; connect/settings/disconnect need admin. OAuth `state` is HMAC-signed, expires in 10 minutes and is bound to the user and workspace. Gmail tokens are AES-256-GCM encrypted and never serialized. Only `gmail.readonly` and `gmail.send` are requested; mail is never modified or deleted. Replies carry `Auto-Submitted: auto-replied`, and bots, lists, bounces and no-reply senders are never answered. Incoming email is fenced as untrusted data in the AI prompt. |
| `/api/webhooks/*`, `/api/aentazo` | per-IP limit + HMAC signature over the raw body (verification token for Meta's GET handshake) |
| `/api/public-media` | signed + expiring + key-pattern restricted; documents are never reachable |
| `/api/public/site/*` | public by design (published posts of a website connection, unguessable feed key), per-IP limit |
| `/api/v1/social-accounts/[key]/callback` | single-use hashed state bound to user + platform, 10-minute expiry, PKCE where supported |
| `/api/health` | per-IP limit; reports ok/error only, no configuration |
| `/api/contact` | same-origin, per-IP limit (5 per 10 min), honeypot, stored for admins |

## Audit log

Recorded actions (also: posting slots, feeds, recycling, approvals, CSV import, admin job requeue): content created/deleted/archived, publish requested/scheduled/cancelled/rescheduled/retried, social account connected/disconnected, media uploaded/deleted, document uploaded/deleted/file purged, workspace updated/exported, user deleted. Metadata never includes tokens or document text.

## Data retention & deletion

- Original documents: deleted after `documentRetentionDays` (workspace setting, default 30). Reviewed facts stay until the document is deleted.
- Disconnecting an account deletes its tokens immediately (and revokes them on X).
- Account deletion removes workspaces the user solely owns, with their stored files and tokens, then the user and sessions.
- Workspace export: `GET /api/v1/workspace/export` (admin).

## Dependency hygiene

- `pnpm audit` in CI or before releases; Dependabot or Renovate recommended.
- Pinned majors for BullMQ 5 and ioredis 5 (deliberately not the newest majors).

## Reporting

Report suspected vulnerabilities privately to the maintainers. Don't open public issues for security problems.
