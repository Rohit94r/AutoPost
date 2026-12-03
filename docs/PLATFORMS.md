# Platform setup (15 platforms)

Focus platforms (live for customers): **LinkedIn, Instagram, X, WordPress and Your website**. The rest show as Coming soon.

Replace `https://app.example.com` with your `APP_BASE_URL`. Register **exact** redirect URLs; platforms reject mismatches.

## URLs every app review asks for

| What | URL |
|---|---|
| Privacy Policy | `https://app.example.com/privacy` |
| Terms of Service | `https://app.example.com/terms` |
| Data deletion instructions | `https://app.example.com/data-deletion` |
| Meta deauthorize callback | `https://app.example.com/api/webhooks/meta/deauthorize` |
| Meta data deletion callback | `https://app.example.com/api/webhooks/meta/data-deletion` |
| OAuth redirect (any platform) | `https://app.example.com/api/v1/social-accounts/<platform>/callback` |

Set `LEGAL_ENTITY_NAME`, `SUPPORT_EMAIL` and `LEGAL_JURISDICTION` so the legal pages name you correctly. Have your own lawyer review them before launch.

## What each platform allows (official APIs only)

| Platform | Connect | Publish | Comments & replies | Mentions | Analytics | Key restriction |
|---|---|---|---|---|---|---|
| LinkedIn | OAuth | Text, up to 20 images, video, link card, first comment | Org pages only | No | Org/approved | Comments and analytics need Community Management API approval |
| Instagram | OAuth (Instagram Login) | Photo, carousel (≤ 10), Reel, Story, first comment | Yes, real time with the webhook | No | Yes | Business/Creator accounts; public media URL; app review. Keyword DMs need the messaging permission |
| X | OAuth 2.0 PKCE | Text, 4 images, video, threads, first reply | Yes* | Yes | Yes | Pay-per-use; *API replies only to posts that mention/quote you (since Feb 2026) |
| Facebook Pages | OAuth (Facebook Login) | Text/link, photo, video | Yes | No | Yes | Pages only (no personal timelines); app review + business verification |
| Threads | OAuth | Text, image, video | Yes | Yes | Yes | 500 chars; 250 posts / 1000 replies per day |
| YouTube | Google OAuth | Video | Yes | No | Yes | Upload quota 100/day by default |
| TikTok | OAuth (Login Kit) | Video | No API | No | Yes | Unaudited apps post privately until TikTok audits the app |
| Pinterest | OAuth | Image Pins | No API | No | Yes | Trial-access Pins are sandboxed; needs a board |
| Reddit | OAuth | Text/link posts | Yes | Yes | Basic | New apps need Reddit approval; commercial use needs an agreement |
| Bluesky | App password | Text, up to 4 images | Yes | Yes | Yes | 300 graphemes |
| Mastodon | Access token | Text, images, video | Yes | Yes | Yes | Instance character limit (read automatically) |
| Telegram | Bot token + channel | Text, photo, video | No | No | No | Bot must be a channel admin |
| Discord | Channel webhook | Text, files | No | No | No | Webhooks can't read messages |
| WordPress | Application password | Blog post + featured image | Yes | No | No | HTTPS site with REST API enabled |
| Your website | Site address and/or signed push endpoint | JSON Feed + RSS your site reads; optional signed JSON push | No | No | No | Verify `X-FLOWT-Signature` if you use push |

The app shows these same capabilities on the Accounts page, so users always know what will and won't work.

---

## LinkedIn
1. Create an app at https://www.linkedin.com/developers/apps (it must be linked to a LinkedIn Page).
2. Under **Products**, add **Sign In with LinkedIn using OpenID Connect** and **Share on LinkedIn**.
3. **Auth**: redirect `…/social-accounts/linkedin/callback`. Put the keys in `LINKEDIN_CLIENT_ID` and `LINKEDIN_CLIENT_SECRET`.
4. Optional: the **Community Management API** (separate vetted app) adds organization pages, comments and replies, and analytics. Set `LINKEDIN_ENABLE_ORGANIZATIONS=true`.

## Instagram (Instagram Login)
1. At https://developers.facebook.com/apps, create a **Business** app, add the **Instagram** product, and choose **API setup with Instagram login**.
2. Set the redirect `…/social-accounts/instagram/callback`. Use the **Instagram** app ID and secret (`INSTAGRAM_APP_ID` / `INSTAGRAM_APP_SECRET`).
3. Permissions: `instagram_business_basic`, `instagram_business_content_publish`, `instagram_business_manage_comments`, `instagram_business_manage_insights`. If one isn't enabled on your app, set `INSTAGRAM_REQUEST_COMMENTS=false` or `INSTAGRAM_REQUEST_INSIGHTS=false`.
4. Add the **Deauthorize** and **Data deletion** callback URLs from the table above.
5. **Real-time comments and DMs**: in Instagram → **Webhooks**, set the callback `…/api/webhooks/instagram` and a verify token you choose (also set it as `META_WEBHOOK_VERIFY_TOKEN`). Subscribe to `comments` and `messages`. Deliveries are signed with the Meta app secret: set `META_APP_SECRET` if it differs from `INSTAGRAM_APP_SECRET`. Accounts subscribe themselves when they connect (reconnect existing ones once).
6. Add testers while in development. Submit for **App Review** before public launch.
7. Media must be publicly downloadable. Use `STORAGE_DRIVER=s3`, or a public HTTPS `APP_BASE_URL`.

## Facebook Pages
1. In the same or a separate Meta app, add **Facebook Login for Business**. Set the redirect `…/social-accounts/facebook/callback`.
2. Permissions: `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `pages_read_user_content`, `pages_manage_engagement`, `publish_video`.
3. Put the keys in `FACEBOOK_APP_ID` and `FACEBOOK_APP_SECRET`. During sign-in, users pick the Pages to share; each Page becomes its own account.
4. Advanced Access needs App Review and Business Verification.

## Threads
1. Add the **Threads API** use case to a Meta app. Set the redirect `…/social-accounts/threads/callback`.
2. Permissions: `threads_basic`, `threads_content_publish`, `threads_read_replies`, `threads_manage_replies`, `threads_manage_insights`, `threads_manage_mentions`.
3. Put the keys in `THREADS_APP_ID` and `THREADS_APP_SECRET`. Add testers until App Review is approved.

## YouTube
1. In Google Cloud Console, enable **YouTube Data API v3** and create an OAuth client (Web). Set the redirect `…/social-accounts/youtube/callback`.
2. Scopes: `youtube.upload`, `youtube.force-ssl`, `youtube.readonly`. Configure the OAuth consent screen. In "Testing" mode, refresh tokens expire after 7 days, so publish the app for production.
3. Put the keys in `YOUTUBE_CLIENT_ID` / `YOUTUBE_CLIENT_SECRET`, or reuse `GOOGLE_*`. Uploads use their own quota bucket (100 per day by default); request more in Cloud Console.

## TikTok
1. At https://developers.tiktok.com, create an app and add **Login Kit** and the **Content Posting API** (Direct Post).
2. Set the redirect `…/social-accounts/tiktok/callback`. Scopes: `user.info.basic`, `user.info.profile`, `user.info.stats`, `video.publish`, `video.list`.
3. Put the keys in `TIKTOK_CLIENT_KEY` and `TIKTOK_CLIENT_SECRET`. Until TikTok audits the app, posts are visible only to the creator. Apply for the Direct Post audit.

## Pinterest
1. At https://developers.pinterest.com, create an app. Set the redirect `…/social-accounts/pinterest/callback`.
2. Scopes: `boards:read`, `pins:read`, `pins:write`, `user_accounts:read`. Put the keys in `PINTEREST_APP_ID` and `PINTEREST_APP_SECRET`.
3. Trial access creates sandboxed Pins. Apply for **Standard** access (demo video of the OAuth flow). Users pick a board under Accounts → Settings.

## Reddit
1. Request API access under Reddit's Responsible Builder Policy. Approval is required for new apps, and commercial use needs an agreement with Reddit.
2. Create a **web app** at https://www.reddit.com/prefs/apps. Set the redirect `…/social-accounts/reddit/callback`.
3. Set `REDDIT_CLIENT_ID`, `REDDIT_CLIENT_SECRET` and `REDDIT_USERNAME` (used in the required User-Agent). Posts go to the user's profile unless a subreddit is set in Accounts → Settings.

## X
1. In the X Developer Console (https://console.x.com), create an app, then open **User authentication settings**:
   - **App permissions**: Read and write
   - **Type of app**: Web App, Automated App or Bot (**Confidential client** — this is what issues a Client Secret)
   - **Callback URI**: `{APP_BASE_URL}/api/v1/social-accounts/x/callback` (exact match)
   - Fill Website URL, Organization name/URL, Terms of Service and Privacy Policy.
2. On **Keys and tokens**, copy the **OAuth 2.0 Client ID** and **Client Secret** into `X_CLIENT_ID` and `X_CLIENT_SECRET`. Fund pay-per-use credits.
   - Do **not** use the API Key/Secret, Bearer Token, or Access Token/Secret: those are OAuth 1.0a and will fail with `invalid_client`.
3. Inbox replies and mentions cost reads, so they're off until you set `ENGAGEMENT_X_ENABLED=true`. API replies only work on posts that mention or quote the account.

## Instagram messaging (DMs)

DM automation is a separate permission from comments: `instagram_business_manage_messages`.
Meta requires App Review for it, and the sending API is only available to professional accounts
linked to a Facebook Page. Keep `INSTAGRAM_REQUEST_MESSAGES=false` until the permission is
approved — requesting an ungranted scope makes the Instagram login fail.

The Autopilot rule editor always lets you save a keyword flow (message, link, one follow-up).
Once it's granted and `INSTAGRAM_REQUEST_MESSAGES=true` (reconnect Instagram after changing it):
- a comment with the keyword gets a **private reply** (one per comment, within 7 days);
- a DM with the keyword gets the delivery in that conversation;
- follow-ups go out only inside Instagram's **24-hour** window and only if the person hasn't replied;
- Inbox → Messages shows every conversation and lets you reply inside the window.

Without the permission nothing is sent. See `docs/ENGAGEMENT.md`.

## Bluesky, Mastodon, Telegram, Discord, WordPress, custom website
No server setup. Users connect from **Accounts** with:
- **Bluesky**: handle + **App Password** (Settings → Privacy and security → App passwords).
- **Mastodon**: instance URL + access token (Preferences → Development → New application, scopes `read write`).
- **Telegram**: bot token from @BotFather + channel (`@name` or `-100…`). The bot must be a channel admin.
- **Discord**: channel webhook URL (Channel settings → Integrations → Webhooks).
- **WordPress**: site URL + username + **Application Password** (Users → Profile).
- **Your website** (any site that isn't WordPress): the site's address, optionally a post link pattern such as `https://you.dev/blog/{slug}`. Accounts → Settings on the card shows two public feeds:
  - JSON Feed 1.1: `{APP_BASE_URL}/api/public/site/<feedKey>/posts.json` (Next.js, Astro, plain JS; CORS-enabled);
  - RSS 2.0: `…/rss.xml` (Hugo, Jekyll, Eleventy, feed readers).
  Images and videos get permanent links while the post stays published. Optional **push**: add an HTTPS endpoint and a secret (16+ characters). FLOWT then sends `POST` JSON (`event, id, slug, title, text, html, excerpt, tags, link, url, media[], publishedAt`) with headers `X-FLOWT-Timestamp` and `X-FLOWT-Signature: sha256=HMAC(secret, "<timestamp>.<body>")`. Reply with `{ "url": "…" }` to tell FLOWT where the post lives.

User-supplied hosts (Mastodon instances, WordPress sites, webhooks, self-hosted Bluesky) must be public HTTPS. Private and loopback addresses are blocked (SSRF protection).

## Approval tracker

| Platform | App created | Redirect registered | Permissions approved | Review/audit | Real-account test |
|---|---|---|---|---|---|
| LinkedIn | ☐ | ☐ | ☐ | CMA (optional) ☐ | ☐ |
| Instagram | ☐ | ☐ | ☐ | App Review ☐ | ☐ |
| Facebook Pages | ☐ | ☐ | ☐ | App Review + Business Verification ☐ | ☐ |
| Threads | ☐ | ☐ | ☐ | App Review ☐ | ☐ |
| YouTube | ☐ | ☐ | ☐ | OAuth verification ☐ | ☐ |
| TikTok | ☐ | ☐ | ☐ | Direct Post audit ☐ | ☐ |
| Pinterest | ☐ | ☐ | ☐ | Standard access ☐ | ☐ |
| Reddit | ☐ | ☐ | ☐ | API approval ☐ | ☐ |
| X | ☐ | ☐ | ☐ | Credits funded ☐ | ☐ |

Don't call a platform production-ready until its real-account test passes with production credentials.
