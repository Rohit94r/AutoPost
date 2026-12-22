# REST API (v1)

Base path: `/api/v1`. All endpoints require a session cookie (from `/api/auth/*`) and act on the caller's **active workspace**. Request and response bodies are JSON unless noted.

## Conventions

| Topic | Rule |
|---|---|
| Auth | 401 `unauthorized` without a session; 403 `forbidden` for missing membership or role |
| Roles | GET → viewer; mutations → editor; connections/settings → admin |
| CSRF | Mutations must send `Origin: <APP_BASE_URL>` (browsers do automatically) |
| Errors | `{ "error": { "code", "message", "details", "correlationId" } }` |
| Validation | 400 `validation_error` with zod `details` |
| Rate limits | 429 `rate_limited` + `Retry-After`. Buckets: api 120/min, ai 20/min, upload 20/min, publish 30/min, oauth 10/min (per user) |
| Quotas | 402 `quota_exceeded` with `{ kind, used, limit, plan }` |
| Idempotency | `Idempotency-Key` header on `POST /publishing-jobs`. Replays return the stored response with `Idempotent-Replay: true`. |
| Tracing | `x-request-id` response header (send your own to propagate it) |
| Pagination | `page` (1-based) and `pageSize`. Responses include `total`. |

## Endpoints

### Mail auto-reply (Gmail)
| Method | Path | Notes |
|---|---|---|
| GET | `/mail` | `{ configured, mailboxes[] }`: each with `settings` and `stats`. Tokens are never returned |
| POST | `/mail/connect` | admin. `{ url }` to Google's consent screen (read + send mail). Redirect target: `/api/v1/mail/callback` |
| PATCH | `/mail/:id` | admin. `{ settings?: partial, status?: "connected" \| "paused" }`. Missing settings keep their value. Switching auto-reply on (or resuming) starts listening from that moment |
| DELETE | `/mail/:id` | admin. Revokes the Google grant and deletes the mailbox and its mail history |
| POST | `/mail/:id/sync` | "Check now": read new mail and answer what is due |
| POST | `/mail/:id/preview` | dry run: `{ settings?, email: { fromName, fromEmail, subject, body } }` → `{ outcome: send \| approve \| skip, note, reply }`. Sends and saves nothing |
| GET | `/mail/messages` | `mailboxId?`, `status` (`open` \| `draft` \| `replied` \| `skipped` \| `failed` \| `all`), `page`, `pageSize` |
| POST | `/mail/messages/:id` | `{ action: "send", body? }` (send the draft, optionally edited), `{ action: "dismiss" }`, `{ action: "regenerate" }` |

### Account & workspace
| Method | Path | Notes |
|---|---|---|
| GET | `/me` | user, workspace, memberships, integration + AI status |
| PATCH | `/me` | `{ name?, timezone?, completeOnboarding? }` |
| GET / PATCH | `/workspace` | PATCH (admin): `{ name?, timezone?, documentRetentionDays?, aiProcessingConsent? }` |
| POST | `/workspace/switch` | `{ workspaceId }` → sets active workspace cookie after a membership check |
| GET | `/workspace/export` | JSON download (admin) |
| DELETE | `/account` | `{ confirmEmail }` |
| GET | `/usage` | plan, monthly usage vs limits |
| GET / POST | `/notifications` | POST marks all read |
| GET | `/dashboard` | widget data |
| GET | `/admin/overview` | `ADMIN_EMAILS` only |

### Content
| Method | Path | Notes |
|---|---|---|
| GET | `/content` | `q, view(all\|drafts\|published\|templates\|ai\|archived), status, tag, campaign, page, pageSize` |
| POST | `/content` | `{ title, body, linkUrl?, hashtags[], callToAction?, campaign?, tags[], brandProfileId?, mediaIds[], variants: [{ platform, body, hashtags[], includeMedia, options? }] }` |
| GET / PATCH / DELETE | `/content/:id` | DELETE removes drafts; posts with history are archived |
| POST | `/content/:id/duplicate` · `/unarchive` · `/retry-failed` | |

### AI
| Method | Path | Body |
|---|---|---|
| POST | `/ai/generate` | `{ idea, platforms[], link?, brandProfileId?, controls? }` → `{ variants[{platform,text,hashtags,issues}], notes, provider, model }` |
| POST | `/ai/rewrite` | `{ text, operation(improve\|rewrite\|shorten\|expand\|tone\|simplify\|fix_grammar), platform?, controls? }` → `{ before, after, changes, issues }` |
| POST | `/ai/adapt` | `{ text, platforms[] }` |
| POST | `/ai/hashtags` | `{ text, platform, count }` |
| POST | `/ai/critique` | `{ text, platform, source? }` → `{ score, issues[] }` |

`controls` = `{ tone, length, audience, perspective, formality, emoji, hashtags, callToAction, language, avoid[], vocabulary[] }`, all optional (brand defaults fill gaps).

### Documents
| Method | Path | Notes |
|---|---|---|
| GET | `/documents` | list |
| POST | `/documents` | multipart: `file`, `consent=true`. Validates, stores privately, queues extraction. |
| GET / DELETE | `/documents/:id` | includes latest extraction |
| GET | `/documents/:id/file` | private preview |
| POST | `/documents/:id/extract` | re-run extraction |
| PUT | `/documents/:id/review` | `{ fields[{key,label,value,confidence,source}], userClaims? }` |
| POST | `/documents/:id/directions` | content directions from reviewed facts |
| POST | `/documents/:id/generate` | `{ direction, platforms[] }` → creates a draft, returns `contentId` |

### Media
| Method | Path | Notes |
|---|---|---|
| GET / POST | `/media` | POST multipart `file`, `altText?` |
| PATCH / DELETE | `/media/:id` | `{ altText }` |
| GET | `/media/:id/file[?variant=thumb]` | |

### Social accounts
| Method | Path | Notes |
|---|---|---|
| GET | `/social-accounts` | accounts (no tokens) + platform configuration |
| POST | `/social-accounts/:platform/connect` | → `{ url }` official consent screen (admin) |
| GET | `/social-accounts/:platform/callback` | OAuth redirect target |
| POST | `/social-accounts/:id/refresh` | where supported |
| DELETE | `/social-accounts/:id` | disconnect + revoke where supported |

### Engagement
| Method | Path | Notes |
|---|---|---|
| GET | `/engagement` | inbox: `status(open|new|needs_review|replied|ignored|all), platform, accountId, postId, kind, q, page` + counts |
| PATCH | `/engagement/:id` | `{ status: new|needs_review|ignored }` |
| POST | `/engagement/:id/suggest` | AI draft + sentiment (nothing posted) |
| POST | `/engagement/:id/reply` | `{ text }` → posted on the platform now |
| POST | `/engagement/sync` | sync posts/comments/mentions for every connected account (`?platform=` for one app) |
| GET / POST | `/autopilot/rules` | list / create (admin). `delivery: { keyword?, message?, link?, withinHours }` and `followUps: [{ delayHours, text }]` (max 2) turn on keyword DMs |
| PATCH / DELETE | `/autopilot/rules/:id` | update / delete (admin) |

### Messages (Instagram DMs)
| Method | Path | Notes |
|---|---|---|
| GET | `/messages` | conversations (latest message per person) with `windowOpenUntil` and `drafts`, plus `counts` |
| GET | `/messages/thread?accountId&contact` | one conversation, oldest first, with `windowOpenUntil` and `account.canSend` |
| POST | `/messages` | `{ accountId, contactExternalId, text }`: manual reply. 409 outside Instagram's 24-hour window; 422 without the messaging permission |
| POST | `/messages/:id` | approve and send a drafted keyword delivery |
| DELETE | `/messages/:id` | discard a draft or cancel a pending follow-up |

### More AI
| Method | Path | Body |
|---|---|---|
| POST | `/ai/brand-autofill` | `{ description }` → brand voice fields (not saved) |
| POST | `/ai/image` | `{ text?, prompt?, style?, platform?, aspectRatio?, generate? }` → prompt + alt text; with `generate` saves an image to the media library |

### Social accounts (credential platforms)
| Method | Path | Notes |
|---|---|---|
| POST | `/social-accounts/:platform/credentials` | `{ values }` for bluesky, mastodon, telegram, discord, wordpress, webhook |
| PATCH | `/social-accounts/:id/settings` | `{ subreddit?, boardId?, privacy?, tiktokPrivacy? }` |

`webhook` ("Your website") takes `{ siteUrl?, postUrlTemplate?, url?, secret? }`: at least a site address or a push endpoint; `secret` (16+ characters) is required with an endpoint. Every website connection gets a public feed (see Public).

### Webhooks (called by platforms)
| Method | Path | Notes |
|---|---|---|
| GET | `/api/webhooks/instagram` | Meta verification: echoes `hub.challenge` when `hub.verify_token` = `META_WEBHOOK_VERIFY_TOKEN` |
| POST | `/api/webhooks/instagram` | comments and messages; `X-Hub-Signature-256` checked against `META_APP_SECRET` / `INSTAGRAM_APP_SECRET`. Stored before the 200; DMs and autopilot run after it |
| POST | `/api/webhooks/meta/deauthorize` | Meta `signed_request` (HMAC-verified) |
| POST | `/api/webhooks/meta/data-deletion` | returns `{ url, confirmation_code }` |

### Publishing
| Method | Path | Notes |
|---|---|---|
| GET | `/publishing-jobs` | `status` (comma list), `platform, from, to, page, pageSize, order` |
| POST | `/publishing-jobs` | `{ contentId, targets[{socialAccountId}], mode(now\|schedule), scheduledAtLocal?, timezone }`. 422 `preflight_failed` lists per-destination problems. Duplicates are returned in `skipped`. |
| POST | `/publishing-jobs/:id/cancel` | only before processing starts |
| POST | `/publishing-jobs/:id/reschedule` | `{ scheduledAtLocal, timezone }` (scheduled only) |
| POST | `/publishing-jobs/:id/retry` | `{ confirmNotPublished? }`. 409 `confirm_required` for ambiguous failures. |
| GET | `/publishing-jobs/:id/attempts` | per-attempt outcomes |

### Analytics
| Method | Path | Notes |
|---|---|---|
| GET | `/analytics?days=30` | `{ publishing: { totals, byPlatform, series }, platforms: [{ metrics[{metric,total,postsWithData,postsWithout,reasons}], engagement, lastCollectedAt }] }` |

### Public
| Method | Path | Notes |
|---|---|---|
| GET | `/api/health` | `{ status, checks: { database, redis } }` |
| GET | `/api/public-media?key&exp&sig` | HMAC-signed, expiring media URL for platforms (local storage driver) |
| GET | `/api/public/site/:feedKey/posts.json[?limit]` | JSON Feed 1.1 of a website connection (CORS `*`). Items carry `title, content_html, content_text, summary, image, date_published, tags, attachments` and `_flowt: { slug, media[] }` |
| GET | `/api/public/site/:feedKey/rss.xml[?limit]` | the same as RSS 2.0 |
| GET | `/api/public/site/:feedKey/media/:mediaId` | permanent media link, only for files of posts published to that feed |

### Variant options
`options` on a platform version: `igFormat` (`auto | feed | reel | story`, Instagram), `firstComment` (Instagram, LinkedIn; a reply on X), `title` (WordPress, Your website). X threads need no option: separate posts with a line containing only `---`. A published job whose first comment or later thread posts failed has `lastErrorCode = published_with_warnings`; it is never retried.


## Planning & review (added)

| Method | Path | Role | Notes |
|---|---|---|---|
| GET/POST | `/api/v1/planning/slots` | viewer / editor | weekly posting slots |
| DELETE | `/api/v1/planning/slots/:id` | editor | |
| GET | `/api/v1/planning/next-slot?accountIds=&count=` | viewer | preview free slots |
| GET | `/api/v1/planning/best-times` | viewer | own-history estimate |
| GET/POST | `/api/v1/planning/feeds` | viewer / admin | RSS/Atom → drafts |
| PATCH/DELETE | `/api/v1/planning/feeds/:id` | admin | |
| POST | `/api/v1/planning/feeds/:id/run` | admin | check now |
| GET/POST, PATCH/DELETE | `/api/v1/planning/recycle[/:id]` | viewer·admin | evergreen rules |
| POST | `/api/v1/content/:id/review` | editor (approve: admin) | `submit` / `approve` / `request_changes` |
| GET/POST | `/api/v1/content/:id/comments` | viewer / editor | |
| POST | `/api/v1/content/import` | editor | CSV → review drafts |
| POST | `/api/v1/publishing-jobs` | editor | `mode`: `now` \| `schedule` \| `next_slot` |
| POST | `/api/v1/admin/jobs/:id/requeue` | ADMIN_EMAILS | audited dead-letter requeue |
| POST | `/api/contact` | public | contact / plan-interest form |

| GET/PATCH/DELETE | `/api/v1/team`, `/team/invites[/:id]`, `/team/members/:id`, `/team/accept` | viewer·admin | members, invites, roles |
| GET/POST/DELETE | `/api/v1/engagement/saved-replies[/:id]` | viewer·editor | |
| GET/PUT | `/api/v1/engagement/notes` | viewer·editor | private contact notes |
| POST | `/api/v1/engagement/:id/assign` | editor | `{ userId \| null }` |
| GET/POST/DELETE | `/api/v1/presets[/:id]` | viewer·editor | hashtag sets, UTM presets |
| PATCH | `/api/v1/account/preferences` | any | email notifications |
| GET | `/api/v1/analytics/export?days=` | viewer | CSV |
| POST | `/api/v1/billing/checkout`, `/billing/portal` | admin | Stripe-hosted URLs |
| POST | `/api/webhooks/stripe` | signature | raw-body HMAC, idempotent by event id |
| GET/PUT | `/api/v1/bio` | viewer / admin | link-in-bio page |
| GET/PATCH | `/api/v1/media?q=&folder=&tag=&unused=` , `/media/:id` | viewer / editor | folders, tags, alt text |
