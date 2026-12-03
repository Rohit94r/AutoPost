# Craft engine

The thirteen Instagram playbooks from the MIT-licensed
[instagram-agent-skill](https://github.com/Jakeschincariol/instagram-agent-skill) are part of FLOWT
in two halves:

- **Prompts** — `src/data/craft/playbooks/*.md`, vendored at build time into
  `src/data/craft/playbooks/index.ts` (`node scripts/build-craft-playbooks.mjs`).
- **Deterministic tools** — `src/server/craft/*.ts`, a TypeScript port of the Python utilities.
  They run without a model call, on the client and the server, with the same results.

Attribution lives in `NOTICE` and `src/data/craft/LICENSE`.

## Where each skill lives

| Playbook | Module | What changed |
|---|---|---|
| `/ig-reel` | Create · Studio | Hook scorer + beat sheet (wpm, hook window, loop check) |
| `/ig-carousel` | Create · Studio · **Publish** | Playbook prompt; caption lint; 2–10 files publish as a real carousel |
| `/ig-story` | Create · Studio · **Publish** | Playbook prompt; "Post as Story" publishes a Story (no caption) |
| `/ig-caption` | Create · Studio | Caption linter (feed window, hashtags, one ask, links) |
| `/ig-human` | Cross-cutting | `humanize()` runs on every generated draft and from the Studio button |
| `/ig-plan` | Plan · Calendar | `POST /api/v1/plan/week` builds a week of drafts with format, job and playbook |
| `/ig-repurpose` | Create · Studio | Playbook prompt |
| `/ig-viral` | Grow · Swipe file | `rankOutliers()` ranks by each account's median, not raw views |
| `/ig-profile` | Grow · Profile audit | 12-part rubric, live followers/posts/last-post from the connected account |
| `/ig-comment` | Engage · Studio | Manual worksheet: the API cannot read other people's posts |
| `/ig-reply` | Engage · Inbox/Autopilot | Playbook prompt + deterministic checks on the draft |
| `/ig-dm` | Engage · Autopilot · Inbox → Messages | Keyword delivery **sent** as a private reply (comment keyword) or DM (DM keyword); follow-ups only inside the 24-hour window and only without a reply; drafts for approval. Needs the messaging permission |
| `/ig-audit` | Measure · Analytics | Post-mortem: rate by post/format/day/hour, hook bucket vs rate |

Two skills stay manual on purpose: `/ig-comment` and `/ig-viral` need other accounts' content and
views, which the official APIs do not expose. The product produces the copy or the ranking and
says where the numbers came from.

## Deterministic tools

| Function | File | Output |
|---|---|---|
| `scoreHook` / `scoreHooks` | `hook-score.ts` | Five checks (length, specificity, stakes, front-load, address), weakest link, verdict |
| `buildBeatSheet` | `beats.ts` | Per-line timing, HOOK/MID/CTA labels, loop and concreteness notes |
| `lintCaption` | `caption.ts` | Limit, feed window, first line, hashtags, tag placement, links, asks, emoji |
| `humanize` | `humanize.ts` | Rewrites slop, invisible chars, typography and formulaic structures |
| `detectAi` | `detect.ts` | Burstiness, specificity, slop density, fingerprint, voice |
| `rankOutliers` | `outliers.ts` | Multiple over account median, hook formula classification |
| `scoreProfile` | `rubric.ts` | Twelve weighted items and ordered fixes |

`/api/v1/craft` exposes all of them (`tool: "hook" | "hooks" | "beats" | "caption" | "humanize" |
"detect" | "outliers" | "profile" | "report"`). `/api/v1/craft/generate` runs a playbook prompt with
the brand voice and returns the draft plus its report. `/api/v1/craft/save` recomputes the report
server-side and stores it on `content_items.craft`.

## Constraints, stated plainly

- The hook and AI-tell scores are checklists. They are not view predictors and the UI never claims
  they are. The upstream data is ~0.56 AUC on hit-vs-miss and ~0.83 on real-vs-deliberately-bad.
- Instagram's hashtag cap is enforced as **5** (December 2025), not the 30 the platform registry
  records.
- Instagram DMs require `instagram_business_manage_messages` (App Review). Private replies go to
  people who commented (once per comment, within 7 days); anything else only within 24 hours of
  the person's last message. Outreach to people who didn't interact is never sent, as the
  playbook says. Set `INSTAGRAM_REQUEST_MESSAGES=true` only after approval; until then nothing
  is sent.
- Swipe-file rows are hand-captured because no official endpoint returns another account's views.
