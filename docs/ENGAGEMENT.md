# Engagement: inbox, autopilot and app pages

## How data flows

```
worker or scheduler (every 5 min)
  └─ syncDueAccounts: each connected account whose last sync is older than ENGAGEMENT_SYNC_MINUTES
       ├─ fetchRecentPosts   → published_posts (source=imported)    [platforms with importPosts]
       ├─ fetchComments      → engagement_items (per post, last 14 days)
       └─ fetchMentions      → engagement_items (kind=mention)
       └─ new Instagram comments → keyword deliveries (private replies, see below)
  └─ runAutopilot: enabled rules × new items (last 3 days)
       └─ draftReply (AI) → classify → reply via adapter, or save a draft for review
  └─ sendDueFollowUps: DM follow-ups whose time has come (window and no-reply checks)
```

Items are unique per `(social_account_id, external_id)`, so repeated syncs never duplicate them. Comments written by the account itself are stored with `status=own` and hidden.

### Instagram in real time

With the webhook set up (`META_WEBHOOK_VERIFY_TOKEN`, callback `/api/webhooks/instagram`, fields `comments` and `messages`), Instagram pushes events instead of waiting for the next sync:

```
POST /api/webhooks/instagram  (X-Hub-Signature-256 verified)
  ├─ comments → engagement_items (same rows as the sync; duplicates ignored)
  ├─ messages → direct_messages (echoes of our own sends are stored as outgoing)
  └─ after the 200: keyword deliveries (DMs), then runAutopilot
```

Accounts subscribe themselves (`POST /me/subscribed_apps`) when they connect. Without the webhook, comments still arrive through the sync and keyword comments still get their DM; incoming DMs need the webhook.

## Inbox → Comments (`/inbox`)

- Filters: To do (new + needs review), Replied, Ignored, All; by platform; comment/reply/mention.
- **Suggest reply** drafts a reply with AI. Nothing is posted until you press **Send reply**.
- **Send reply** posts on the platform immediately, as the connected account, and records `replied_by=user`.
- **Check for new** runs a sync for every account in the workspace right away.

## Inbox → Autopilot (`/inbox?tab=autopilot`)

| Setting | Meaning |
|---|---|
| Trigger | every comment · questions · keywords · mentions |
| Mode | **Draft**: prepare a reply for approval in the inbox. **Auto**: post it. |
| Daily limit | Max auto-replies per rule per UTC day |
| Negative → review | Negative comments are never auto-answered |
| Instructions | What to say, what not to promise, sign-off style |
| Accounts | Limit the rule to some accounts (default: all that support replies) |

Safety rules applied to every rule:
- spam and abusive comments are never answered (spam is marked ignored);
- no replies to the account's own comments;
- at most one auto-reply per author per post per 24 hours;
- previous replies are passed to the AI so wording doesn't repeat;
- replies are trimmed to each platform's limit;
- if the platform rejects a reply (for example X's mention-only rule), the item goes to review with the reason.

## Keyword DMs (Instagram, `delivery` on an Autopilot rule)

Following the ig-dm playbook: only people who moved first, the thing in message one, and no outreach.

| Trigger | What's sent | Instagram rule |
|---|---|---|
| Someone **comments** the keyword on your post | A **private reply** to that comment | Once per comment, within 7 days |
| Someone **messages** the keyword | A DM in that conversation | Within 24 hours of their message |
| A rule's **follow-up** (max 2) | Another DM after `delayHours` | Only if they messaged in the last 24 hours **and** haven't replied since the delivery; otherwise cancelled with the reason |

- Keywords match whole words in any case (`guide` matches “Guide please!”, not “guidelines”). Empty DM keyword: the rule's comment keywords.
- `{name}` becomes their handle; `{link}` places the link (otherwise it's added at the end).
- **Draft** rules (and anything over the daily limit) are stored as drafts. Approve or discard them in **Inbox → Messages**; a draft that outlives Instagram's window is cancelled, never sent late.
- Sending needs `instagram_business_manage_messages` (App Review) and `INSTAGRAM_REQUEST_MESSAGES=true`. Without it nothing is sent.

## Inbox → Messages (`/inbox?tab=messages`)

Every Instagram conversation: incoming DMs, keyword deliveries, private replies, follow-ups (with their due time, or why they were cancelled) and drafts. You can reply by hand while the 24-hour window is open; after that, reply in the Instagram app.

## App pages (sidebar → Apps ▾ → `/channels/<platform>`)

Account stats (followers etc., refreshed every 6 h), totals (posts, comments, likes, views, shares), a 30-day posting chart, delivery success through FLOWT, autopilot status, and every known post with its latest metrics. Below that is the app's own comment inbox: reply there and it posts on the platform. Each post's comment count filters the comments to that post (`?post=<id>`); **Check for new** syncs only that app.

## Costs to keep in mind

- **X**: every post read is billed, so inbox sync for X is opt-in (`ENGAGEMENT_X_ENABLED=true`). Replies also cost credits.
- **YouTube**: `comments.insert` costs 50 units out of the 10,000-unit daily quota.
- **Threads**: 1,000 replies per 24 h.
