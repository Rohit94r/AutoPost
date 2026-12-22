# Planning & automation

Everything here is workspace-scoped, role-checked, audited, and **review-first**. Nothing publishes content a person hasn't been able to see, unless they explicitly opted in to auto-scheduling.

## Posting slots ("Add to next slot")
- Weekly slots per connected account (`posting_slots`: ISO weekday, `HH:mm`, IANA time zone). Manage them at **Planning**.
- Composer mode **Next slot** (API: `POST /api/v1/publishing-jobs` with `mode: "next_slot"`) picks the earliest free slot across the selected accounts. Taken minutes (queued/scheduled jobs) are skipped, so two posts never share a slot. DST is handled by converting wall-clock times per date.
- `GET /api/v1/planning/next-slot?accountIds=a,b&count=3` previews upcoming slots.

## Feed → drafts
- `feed_sources` (RSS 2.0 / Atom, https only, public hosts only: same SSRF guard as website connections, ≤3 redirects, 2 MB cap).
- Entries are deduped by GUID (unique `(source_id, guid)`; the row is claimed *before* the draft is created, so overlapping runs can't duplicate). The first run imports only the 3 newest entries.
- Drafts are AI-adapted to your brand voice when AI is configured (falls back to a plain draft) and land as **needs review**. `auto_schedule` mode (explicit opt-in per feed) puts them in the next slot; if that is blocked (no slots, approval required, quota) they stay in review.
- Runs from the scheduler every 15 minutes, or **Check now**.

## Evergreen recycling
- `recycle_rules` are opt-in per account: minimum age, max repeats, optional tag filter.
- At most **one** old post per rule per day is copied into the next free slot; only posts that published successfully on that account, never archived/template content, never more than `maxRepeats` times and not twice within `minAgeDays`. Copies are tagged `recycled`; every repeat is recorded in `recycle_runs` and the audit log. Without slots nothing happens.

## Approvals & comments
- Workspace setting `requireApproval`. Flow: draft → needs review (editor) → approved (admin/owner). While on, drafts and in-review posts cannot be scheduled/published (`approval_required`), including by feeds and recycling.
- Comments thread per post (`content_comments`).

## CSV import
`POST /api/v1/content/import` — header row with `text` (required), `title`, `link`, `hashtags`, `tags`. ≤200 rows, each over-limit/empty row is reported and skipped; imported rows are drafts marked *needs review*.

## Best times (estimate)
`GET /api/v1/planning/best-times` ranks weekday+hour buckets by the average interactions of your own published posts. Needs ≥8 posts with metrics and ≥2 per bucket; otherwise it says so. Never uses outside benchmarks.

## Scheduler tasks
`feeds` (15 min) and `recycle` (60 min) run inside `tick()` alongside publishing, reminders, analytics, tokens and retention; each is claimed atomically so overlapping ticks are safe.

## Inbox, team & presets (added)
- **Inbox:** assignment to workspace members, filters for assignee, sentiment and "waiting over 24h", saved replies, and private per-contact notes (workspace-scoped, keyed by platform + handle).
- **Presets:** hashtag sets and UTM presets in the composer. UTM never overwrites parameters already on a link.
- **Team:** Settings → Team. Invite by email (or copy the one-time link), change roles, remove members; limited by the plan's seat count.
- **Email:** failures, expiring connections and a weekly summary (only when `RESEND_API_KEY` is set; per-user opt-out in Settings → Account & security).
- **Analytics export:** `GET /api/v1/analytics/export?days=30` returns CSV; unavailable metrics stay blank.

## Billing, media library & link in bio
- **Billing (Stripe, optional):** set `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_PRO`, `STRIPE_PRICE_TEAM`. Admins start Stripe-hosted Checkout from Settings → Usage & plan (`POST /api/v1/billing/checkout`) and manage cards/cancel in the Stripe portal (`/billing/portal`). Add the webhook `<APP_BASE_URL>/api/webhooks/stripe` for `checkout.session.completed` and `customer.subscription.created|updated|deleted`. Signatures are verified on the raw body with a 5-minute window; each event id is processed once; `workspaces.plan` follows the subscription (past-due keeps the plan; cancelled returns to Free). Without the keys the app says payments aren't enabled and pricing stays "free during beta". Card data never touches FLOWT.
- **Media library** (`/media`): search by file name or alt text, folders, tags, "unused only", missing-alt badges, and a crop editor (1:1, 4:5, 1.91:1, 16:9) that saves a new image and leaves the original.
- **Link in bio** (`/bio`, public at `/u/<name>`): admin-edited, draft until published, http(s) links only, reserved names blocked.
