# Hot Take — Project Status

_Last updated: 2026-12-18 · Phases 1–4 built; nothing yet run against a live backend or device_

The app has **not been run against a live Supabase project or on a device yet**: no credentials
exist so far (see "Required credentials"). What *has* been verified is listed under "Testing status".
It is **not App Store ready**.

## Completed

### Phase 1 — Foundation ✅
- Expo SDK 58 / React Native 0.88 / TypeScript (strict) app in `mobile/`, Expo Router, typed routes.
- EAS config (`mobile/eas.json`), `app.config.ts` driven by env vars (bundle id, associated domains,
  Sign in with Apple entitlement, privacy manifest, notification + photo permissions).
- Design system: tokens (dark-first, orange-red accent), Text, Button, TextField, Avatar (with
  anonymous mask), Badge, Chip, IconButton, Sheet (bottom sheet), Skeleton, Empty/Error/Loading
  states, offline banner, HOT TAKE wordmark + flame mark.
- Supabase client with Keychain-backed (chunked SecureStore) session storage, PKCE auth.
- Full database schema + migrations (11 files) with RLS on every table.
- Auth: email sign-up/sign-in, email confirmation deep link, forgot/reset password, Sign in with
  Apple (native ID-token + nonce), sign-out.
- Onboarding: username (live availability check, reserved/impersonation/profanity rules), display
  name, optional avatar + bio, optional interests, guidelines/terms + 13+ acceptance.
- Auth gate with `Stack.Protected`: signed out → onboarding → app; banned accounts get an appeal screen.

### Phase 2 — Core social experience (app + backend) ✅ built, ⚠️ not yet device-tested
- Home feed: For You / Trending / Following / Latest, cursor pagination, infinite scroll,
  pull-to-refresh, skeletons, de-duplication, per-filter scroll position preserved.
- Inline 1–5 rating with labels, optimistic update + rollback, score hidden until you rate,
  distribution after rating. Server-side aggregates, one rating per user, no self-rating.
- Compose: 500-char limit + live counter, category, Public/Anonymous with clear explanation,
  default from settings. Challenge mode.
- Post detail: expanded distribution, challenges strip, threaded comments (Top/Newest, depth 2,
  deeper replies flattened), replies, likes, delete, report.
- Profiles: stats (followers, following, public takes, ratings received, avg, reputation),
  Takes/Challenges tabs, follow/unfollow, mute, block, report, share; private "your anonymous takes".
- Notifications tab (in-app), unread badge, mark-read, Realtime refresh.
- Settings: edit profile/username, posting default, notification preferences, analytics opt-out,
  blocked & muted lists, guidelines/terms/privacy/support links, change password, log out,
  **delete account** (Edge Function).

### Phase 3 — Competitive & viral features ✅ built, ⚠️ not yet device-tested
- **Battles:** list (Live / Need an opponent / Results / Mine), detail with tap-to-vote (optimistic,
  rollback on error), join form, battle comments, report, "Start a battle" form (topic, your side,
  optional @opponent invite, 6h/1d/3d voting). The vote split stays hidden until you vote, you're a
  participant, or the battle ends. This is enforced in the database, not just the UI. A battle past
  its window reads as closed with a winner even before the close job runs. New notifications:
  invited to a battle, opponent joined.
- **Daily Debate:** screen with question, sponsor label, agree/disagree/"it's complicated" split,
  filter by stance, best answers ranked by quality; "Take a side" opens compose with a required stance;
  one answer per person per day (server-enforced). Banner at the top of For You.
- **Leaderboards:** Top Takes, Debaters, Battle Wins, Most Active, Creators; Today / This week / All time.
  Anonymous takes appear without an author.
- **Discover** has entry tiles for Daily Debate, Battles and Leaderboards.
- **Share cards:** share sheet with a 1080×1920 image card (take, category, author or "Anonymous",
  score + distribution once there are 5+ ratings, otherwise a "rate it" prompt), plus share link and copy link.
- **Compose attachments:** one image (public takes upload to `post-images/<uid>/…`; anonymous takes
  go through the `upload-anon-image` Edge Function so the URL can't identify the author) and one https link.
  Images and links render on takes; links open in the in-app browser.
- **Web fallback site (`web/`)** for share links when the app isn't installed: server-rendered `/t/:id`
  with Open Graph tags for link previews, "Open in the app" + App Store buttons, and
  `/.well-known/apple-app-site-association` + `assetlinks.json` generated from env vars. Built for Vercel.
  **Not deployed** (needs the domain and a Vercel account).

### Phase 4 — Moderation & operations ✅ built, ⚠️ not yet run against a live project
- **Admin dashboard (`admin/`, Next.js 16):** staff-only sign-in with a normal Hot Take account.
  Pages: Overview (DAU/MAU, D1/D7/D30 retention, session length, content and moderation volume,
  30-day DAU chart), Reports (open/actioned/dismissed; remove or dismiss), Review queue (approve/remove),
  Content detail (remove/restore, suspend or ban the author, moderation history), Users (search incl.
  email; suspend/ban/reinstate; admins: verified/creator/role), Appeals (uphold/overturn), Daily Debates
  (schedule/edit, warns about unscheduled days in the next 2 weeks), Categories (admins edit), Audit log.
  It holds **no service-role key**: every action is an `admin_*` RPC that checks the role in Postgres
  and writes the audit log. Pages are `noindex` and can't be framed.
- **Anonymity extends to staff.** Report queue, review queue, content detail and the audit log never show
  who wrote anonymous content. Moderators can still remove it and suspend/ban its author
  (`admin_act_on_author`) without seeing who that is. Only **admins** can reveal an anonymous author,
  must write a reason (10+ chars), and every reveal is logged with who and why.
- **Automated moderation:** `moderate-content` Edge Function (Database Webhooks on posts, comments,
  battles, battle sides) → OpenAI `omni-moderation-latest` (text + attached image) →
  `apply_ml_moderation` in Postgres, which owns the rules: severe categories above 90% (child
  sexualisation above 30%) are removed and the author notified; anything flagged or above 50% goes to
  the review queue; the rest is untouched. Thresholds are in `app_config`. It never overrides a staff restore,
  and every decision is logged as a system action. If the provider is down, content stays up.
- **Scheduled jobs (pg_cron):** close finished battles (5 min), recompute reputation for recently active
  users (hourly), lift expired suspensions (10 min), Daily Debate notification at 15:00 UTC (opt-out
  respected, once per user per debate), data retention purge (daily: rate-limit rows 2 days, read
  notifications 90 days, analytics 13 months).

### Backend already built for later phases
- Discover RPCs (trending, controversial, top rated, newest, category filter, trending categories)
  and search (takes + users). **The Discover screen is wired to these.**
- Challenges (as posts), Battles (create/join/vote/close/winner + notifications), Daily Debate
  (topics + stance submissions), leaderboards (takes, debaters, battles, creators, active;
  daily/weekly/all-time), featured/sponsored placements with mandatory sponsor labels.
- Notifications via triggers (comment, reply, challenge, follow, rating milestones, battle won,
  battle engagement, moderation), respecting preferences, blocks, mutes and conversation mutes.
- Moderation: reports (8 categories), auto-review threshold, pre-publication content check,
  rate limits for every write action (stricter for accounts < 24h old), device-hash ban-evasion
  signal, appeals, full audit log, staff RPCs (queue, remove/restore, suspend/ban/reinstate,
  verify/creator/roles, categories, daily debates, featuring, metrics incl. DAU/MAU/D1/D7/D30).
- Reputation formula (quality-weighted, log-damped volume, not follower-based).
- First-party analytics events with server-side opt-out.
- Edge Functions: `delete-account`, `send-push` (Expo push via DB webhook), `upload-anon-image`.

## Decisions made
- **Bundle id: `app.hottake.ios`** (decided 2026-12-17). The bundle id is the app's permanent internal
  identifier with Apple; users never see it. It doesn't need to match a domain you own. Set via `IOS_BUNDLE_ID`.
- **Signed-out share links (decided 2026-12-17):** a signed-out visitor who opens a shared take sees that
  take, its top challenges and the first page of comments, read-only. Rating, commenting, liking,
  challenging, reporting, opening a profile or another take, or loading more comments shows a sign-in
  sheet. After sign-up/sign-in (and onboarding) they are returned to the take. Shared profile links
  send signed-out visitors to sign in, then return them to the profile. Server-side, the anon role can
  only call read RPCs; every write is refused (tested in `01_access_control`).

## In progress / not built yet
- **Phase 3 gaps:** battles tab on profiles (`get_user_battles` exists, no UI yet); no share card
  for battles; the web site has no Open Graph *image* yet (text previews only); `/u/:username` on the
  web just shows the landing page.
- **Phase 4 gaps:** featured/sponsored placements exist in the database but nothing in the app reads
  them yet, so there's no dashboard page for them; content-detail history only looks at the latest 500
  audit entries; the Daily Debate fan-out inserts one row per user in a single statement, which is fine
  for tens of thousands of users but should be batched beyond that; no dashboard view of individual
  analytics events.
- **Deep links:** in-app routes `/t/[id]` and `/u/[username]` handle universal links once the app is
  installed; the `web/` site needs deploying on the real domain for universal links to verify.
- **Phase 4:** web admin dashboard (all admin RPCs exist and are tested; there's no UI yet).
  Scheduling `private.close_due_battles()` and reputation recompute via pg_cron.
- **Phase 5:** E2E tests (Maestro) for the critical flows, performance profiling on devices,
  App Store assets (final icon/screenshots), privacy policy/terms/guidelines pages.
- Sign in with Apple **account deletion token revocation** (Apple requires revoking the Apple
  refresh token on deletion; needs the Apple key, see credentials).

## Known issues / risks
- Not yet run on a device or simulator (this environment has no macOS). The JS bundle compiles for
  iOS (`expo export`) and typechecks, but layout, keyboard handling and animations need a visual pass.
- The For You feed's keyset cursor includes viewer-dependent boosts. Rating while scrolling can shift
  items between pages. The client de-duplicates, but a post can occasionally be skipped.
- `content_check` is a small term list plus heuristics. Production needs an ML moderation
  service (e.g. OpenAI moderation or Hive) called from an Edge Function, and image moderation.
- Placeholder app icon/splash (Expo defaults) — the flame mark in `Wordmark.tsx` is the concept.
- Legal URLs point at `https://hottake.app/{terms,privacy,guidelines}`, which don't exist yet.
- Jest needs `--forceExit` (a TanStack Query GC timer outlives the tests); harmless.

## Required credentials / accounts (what I need from you)
| What | Where it goes | Why |
|---|---|---|
| Supabase project URL + anon key | `mobile/.env.local` (`EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`) and EAS env | Run the app against the backend |
| Supabase access to run `supabase db push` | Your machine / CI (`supabase link`) | Apply migrations |
| Apple Developer Program account | EAS (`eas credentials`) | Builds, TestFlight, Sign in with Apple |
| ~~Final iOS bundle id~~ | Decided: `app.hottake.ios`. Use it when registering the App ID in Apple Developer and as the Supabase Apple provider `client_id` | Sign in with Apple must match |
| Expo account + EAS project id | `EAS_PROJECT_ID` env | Builds + push tokens |
| Domain (e.g. hottake.app) | `EXPO_PUBLIC_WEB_URL` | Share links, universal links, legal pages |
| `PUSH_WEBHOOK_SECRET` (any random string) | `supabase secrets set` + Database Webhook header | Secure the push function |
| Support email | `mobile/src/lib/links.ts` (`support@hottake.app` placeholder) | App Store requirement |
| Vercel account (free tier is fine) + DNS for the domain | Deploy `web/`; env vars in `web/.env.example` | Share-link pages + universal links |
| Apple Team ID | `APPLE_TEAM_ID` on Vercel | apple-app-site-association |
| OpenAI API key (moderation endpoint is free) | `supabase secrets set OPENAI_API_KEY=…` | Automated moderation |
| `MODERATION_WEBHOOK_SECRET` (any random string) | `supabase secrets set` + header on the 4 moderation Database Webhooks | Secure the moderation function |
| Hosting for `admin/` (Vercel works) | `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Admin dashboard |
| Your own account promoted to admin | SQL: `update profiles set role = 'admin' where username = '<you>';` | First admin (after that, use the dashboard) |

None of these are needed for local development of the database (see tests below).

## Database changes
Migrations in `supabase/migrations/` (apply in order):
`0100 foundation` · `0200 profiles/settings/categories/interests` · `0300 follows/blocks/mutes/rate limits/content check/devices` ·
`0400 posts/post_stats/ratings/rating_events/comments/reactions` · `0500 battles/daily debates/featured` ·
`0600 notifications/push/reports/moderation/appeals/reputation/analytics` · `0700 read API` ·
`0800 write API` · `0900 admin API` · `1000 RLS & grants` · `1100 storage buckets` ·
`20261217000100 battle cards` (battle_card type, `get_battle`, richer `get_battles`/`get_user_battles`,
battle invite/join notifications) · `20261218000100 moderation ops` (masked staff reads, `admin_get_content`,
`admin_act_on_author`, `admin_reveal_author`, `admin_list_daily_debates`, `admin_list_categories`,
`apply_ml_moderation`, maintenance functions, pg_cron schedule; new audit actions `ml_review`, `ml_remove`,
`reveal_author`, `suspension_expired`).

Deviations from the brief (on purpose):
- `challenges` / `challenge_ratings` → challenges are `posts` with `kind='challenge'` (reuses ratings/comments/moderation).
- `moderation_actions` doubles as the admin audit log.
- Added: `post_stats`, `rating_events`, `app_config`, `rate_limit_*`, `blocked_terms`, `reserved_usernames`,
  `account_devices`, `banned_device_hashes`, `push_tokens`, `conversation_mutes`, `appeals`, `anon_image_uploads`, `analytics_events`.

## Testing status
| Suite | Result |
|---|---|
| SQL migrations apply cleanly (local Postgres 16 + Supabase shim) | ✅ |
| `01_access_control` — direct table access, privilege escalation, admin RPCs, anon/guest read-only | ✅ 37 assertions |
| `02_anonymity` — feeds, detail, profile, search, notifications, OP comments, block side-channel | ✅ 25 |
| `03_ratings` — one per user, change, aggregates, self-rating, bounds, audit log, milestones | ✅ 17 |
| `04_scores` — quality/controversy/hot properties | ✅ 8 |
| `05_comments_follows` — replies, depth, likes, follow, notification prefs, conversation mute | ✅ 22 |
| `06_blocking_reporting` — block enforcement both ways, mute, reports, auto-review | ✅ 19 |
| `07_moderation_admin` — roles, removal, suspension, ban, appeals, audit log | ✅ 19 |
| `08_onboarding_limits` — username rules, terms, content checks, rate limits | ✅ 22 |
| `09_challenges_battles` — challenge links, battle voting/winner | ✅ 18 |
| `10_account_deletion` — cascade + legitimate retention | ✅ 9 |
| `11_battle_cards` — hidden split, effective status, can_join, invites, notifications, anon, blocks | ✅ 25 |
| `12_moderation_ops` — staff anonymity masking, act-on-author, admin-only logged reveal, ML rules, cron jobs | ✅ 35 |
| Web share pages (`web/`, `npm test`) — rendering, anonymity, HTML escaping, AASA | ✅ 5 tests |
| Moderation function helpers (`node --test`) — webhook mapping, image bucket, score normalisation | ✅ 5 tests |
| Admin dashboard — `tsc`, `next build`, redirect/flash helpers (3 tests), smoke test (signed-out → /login, security headers) | ✅ |
| Mobile TypeScript (`tsc --noEmit`) | ✅ |
| Mobile iOS bundle (`expo export --platform ios`) | ✅ |
| Jest unit + component tests (format, rating math, cache updates, validation, RatingBar, guest gate, battle math, links, share card anonymity) | ✅ 30 tests |
| Device / simulator run | ❌ not yet (needs macOS + credentials) |
| E2E critical flows | ❌ not yet |

Not covered by the local tests: real Supabase Auth, Storage policies against the real storage
schema, Edge Functions (Deno), Realtime, image upload end-to-end, share-card capture (native module),
the `web/` handlers against a live Supabase/Vercel deployment, the admin dashboard signed in against a
real project, the OpenAI call, and pg_cron (not available in the local test database; the job
functions themselves are tested).

## Next steps
1. You: create the Supabase project + Apple/Expo accounts and send the values in the table above.
2. `supabase db push`, deploy functions, run the app in a simulator, then a visual QA pass on the feed, compose and post detail.
3. Visual QA of the Phase 3 screens on a device (battles voting, share card capture, image upload).
4. Deploy `admin/`, set up the moderation webhooks, promote yourself to admin, and run a moderation drill (report → review → remove → appeal).
5. Phase 5: Maestro E2E flows, performance pass, App Store assets, privacy labels, TestFlight.
