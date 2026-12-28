# Hot Take — Project Status

_Last updated: 2026-12-22 · Phases 1–5 and The Arena (expansion phases 1–3) built; nothing yet run against a live backend or device_

The app has **not been run against a live Supabase project or on a device yet**: no credentials
exist so far (see "Required credentials"). What *has* been verified is listed under "Testing status".
It is **not App Store ready**.

## Completed

### Phase 1 — Foundation ✅
- Expo SDK 58 / React Native 0.88 / TypeScript (strict) app in `mobile/`, Expo Router, typed routes.
- EAS config (`mobile/eas.json`), `app.config.ts` driven by env vars (bundle id, associated domains,
  Sign in with Apple entitlement, privacy manifest, notification + photo permissions).
- Design system: tokens (black base, grey trim, striking red accent), Text, Button, TextField, Avatar (with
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

### Phase 5 — Hardening & launch prep ✅ built, ⚠️ device/E2E runs still pending
- **Performance:** `supabase/scripts/db-perf.sh` loads a synthetic dataset (default 20k users,
  210k posts, ~2M ratings, 300k comments) and times 24 hot read paths (median of 5). Fixes in
  `20261219000100_performance.sql`: feeds/profile/leaderboard queries now use matching indexes
  (Latest feed **1.5 s → 19 ms**, Top Takes leaderboard **295 ms → 19 ms** weekly / 3 ms all-time,
  user profile takes 75 → 12 ms) and For You ranks a bounded candidate pool (~42 ms). Results are in
  "Testing status". New SQL test `13_feeds_pagination` checks the rewrites are still *correct*
  (cursor paging has no gaps or duplicates, visibility rules hold, leaderboard eligibility works).
  The app's feed list was already tuned (memoised cards, windowing, clipped subviews).
- **Sign in with Apple token revocation:** on Delete account, Apple users re-authenticate (the
  Apple sheet). `delete-account` exchanges the authorization code and calls Apple's `/auth/revoke`
  with an ES256 client-secret JWT. A failed revocation is logged but never blocks deletion.
  Needs the Apple key (see credentials).
- **E2E:** stable `testID`s on the critical screens plus six Maestro flows in `mobile/.maestro/`
  (sign-up + onboarding, rate + comment, anonymous post, report, signed-out share link, delete
  account). **They are written but not yet run.** They need a simulator build.
- **CI:** `.github/workflows/ci.yml` runs all 13 SQL suites on Postgres 16, a seed + perf smoke
  test, the Edge Function unit tests, mobile typecheck/lint/jest/iOS bundle export, web tests, and
  admin typecheck/tests/build. It passed on GitHub Actions for commit `bc6cd38`.
- **App Store prep:** real app icon, splash and Android adaptive/monochrome icons generated from the
  flame mark (`node mobile/scripts/generate-icons.mjs`). Draft Privacy Policy, Terms and Community
  Guidelines served at `/privacy`, `/terms`, `/guidelines` on `web/`. They are marked **DRAFT —
  pending legal review**, have placeholders to fill in, and were written to match how the code
  actually handles data. `docs/APP_STORE.md` has the App Privacy label answers, age-rating answers,
  App Review notes (UGC guideline 1.2 safeguards, anonymity, deletion), description/keywords,
  screenshot list, blocking items and a full release checklist. The iOS privacy manifest declares no tracking.
- Lint (`expo lint`) now has 0 errors. Compose derives its default identity/category instead of
  syncing them with effects.

### The Arena (expansion) ✅ built, ⚠️ not yet device-tested
Design notes, reuse table and ranking formulas: `docs/ARENA.md`. Everything below is real backend +
app code with permissions enforced in Postgres; nothing is a mock screen.

**Arena phase 1: foundation**
- **Category tree:** the five Arena categories (Sports, Politics, Entertainment & Pop Culture, Business &
  Money, Technology & AI) reuse the existing category rows and add descriptions, colors and the listed
  subcategories. Takes can carry an optional subcategory (compose has a subcategory picker). Admins manage
  the tree on the dashboard Categories page.
- **Verified Personality designation**, separate from the account-verified check: users apply in the app
  (role, affiliation, links, categories, how to confirm identity), staff see the queue (with the account
  email), and **only admins** approve, reject (reason required) or revoke (reason required). Every decision
  is audited and the user is notified. There is no self-assignment path. The app copy says the badge
  confirms identity and isn't an endorsement.
- **Personality profiles:** cover image, role · affiliation, official links, categories, People's Verdict
  summary (Take Quality + agreement split), debate/battle/take counts, and Takes / Challenges / Debates /
  Battles tabs. Personalities edit these on an "Arena profile" screen. There is one follow system.
- **People's Verdict:** Take Quality is the existing 1–5 rating. **Agreement** (agree / undecided /
  disagree) is new and separate, both in the data and visually (outlined buttons, white/grey/red split vs
  the filled grey→red quality scale). One vote per user, changeable or clearable, optimistic with rollback.
  The split is hidden until you vote. Only aggregates are ever returned. It's only accepted on public takes
  by a current personality, so it can't reveal who wrote an anonymous take.
- **Arena landing** (`/arena`), reached from a Home header button and a Discover hero card (no new tab):
  categories + subcategories, live debates, trending personalities, personality battles, recent verdicts,
  an apply prompt, and Arena takes sorted by trending / most discussed / most controversial / highest
  rated / latest. Personality takes also flow through For You / Trending / Following like any take.

**Arena phase 2: debates, trending, notifications, sharing**
- **Host vs Host debates:** a personality (or staff, for two personalities) sends an invitation; the invitee
  states a position and accepts (or declines). Nothing is public until both accept. Rounds alternate
  (opening A/B, rebuttal A/B, optional closing A/B, ≤1,500 chars). Each round is a post, so it gets
  ratings, agreement, comments, reports and moderation for free. The community votes once both
  openings are in (debaters can't vote); the split stays hidden until you vote. Voting stays open for
  the chosen window, then a cron job closes it and announces the verdict. Either debater can end the
  rounds early. Users can follow a debate for round alerts.
- **Trending personalities:** 7-day, log-damped engagement with time decay, plus new followers and
  debate activity, times an activity factor. Follower count is not an input, so one viral post can't
  dominate. List screen with trending / featured / most followed / newly verified sorts and category filter.
- **Notifications + push** for debate invitations, new rounds, results, and application decisions. All
  respect the battle-notification preference, blocks and mutes. Taps open the debate.
- **Sharing:** the image share card shows the personality badge, role, subcategory and agreement split
  (never for anonymous takes). Debates share via the native sheet with a `/d/:id` universal link. The web
  serves an Open Graph page for it, and the app has a signed-out read-only debate screen.

**Arena phase 3: battles, analytics, admin**
- **Personality battles:** a battle between two personalities is automatically flagged and listed in the Arena.
- **Private analytics** for personalities (7 / 30 / 90 days): followers gained, Take Quality, ratings,
  agreement split, comments, challenges, shares, engagement per take, debates and wins, invitations, a
  daily engagement chart and top takes. **No view or impression counts**, because none are recorded;
  the screen says so.
- **Admin dashboard:** *Personalities* page (pending/approved/rejected applications with approve/reject;
  verified list with search, feature/unfeature in the Arena, revoke, and the count of open impersonation
  reports), *Arena debates* page (filter by status, feature/unfeature, cancel with reason), Categories page
  with the tree fields, and an impersonation filter on Reports. All actions are audited.
- **Fixtures:** `seed.sql` adds two obviously fictional personalities (`dev_radio_host`, `dev_podcaster`)
  labelled DEV FIXTURE. No real people.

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
- **Bundle id: `com.tversky.hottake`** (decided 2026-12-17). The bundle id is the app's permanent internal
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
- **Arena gaps:** no image share card for a whole debate (debates share as a link with an Open Graph
  page; personality takes have the image card); Arena search is the category/sort filters plus the
  normal search (no personality-only search box); personality battles are started from the normal
  battle flow (invite another personality); there are no Maestro flows for the Arena yet; the Arena
  screens haven't had a visual pass on a device.
- **Phase 5 gaps:** Maestro flows not yet run; no on-device performance profiling (needs a device);
  App Store screenshots (need a running build); legal pages need a lawyer's review and placeholders
  filled in; no crash reporting (e.g. Sentry). If you add one, update the privacy label.

## Known issues / risks
- Not yet run on a device or simulator (this environment has no macOS). The JS bundle compiles for
  iOS (`expo export`) and typechecks, but layout, keyboard handling and animations need a visual pass.
- The For You feed's keyset cursor includes viewer-dependent boosts. Rating while scrolling can shift
  items between pages. The client de-duplicates, but a post can occasionally be skipped.
- `content_check` is a small term list plus heuristics. The OpenAI moderation layer (Phase 4) only
  runs once `OPENAI_API_KEY` and the webhooks are configured.
- The legal pages exist in `web/` but aren't live until `web/` is deployed on the real domain.
- `expo lint` reports 19 style warnings (no errors).
- Jest needs `--forceExit` (a TanStack Query GC timer outlives the tests); harmless.

## Launch setup progress (production Supabase project)
- ✅ Project created (us-west-2), pg_cron enabled, all migrations applied through the Management API
  and recorded in `supabase_migrations.schema_migrations` (so `supabase db push` sees them as applied).
- ✅ Verified: 43 tables all with RLS, 6 cron jobs, 3 storage buckets, 50 categories. `seed.sql` NOT applied.
- ✅ Edge Functions deployed: `delete-account`, `upload-anon-image` (JWT), `send-push`, `moderate-content` (webhook secret).
- ✅ `PUSH_WEBHOOK_SECRET` / `MODERATION_WEBHOOK_SECRET` set as function secrets and in Vault. Both webhooks
  were tested from the database (secret accepted by each function).
- ⏳ `OPENAI_API_KEY` deferred. Until it is set, `moderate-content` returns 503 for new content (async, no user impact;
  the blocked-terms check still runs on insert).
- ✅ Auth: email sign-up with confirmation, site URL `hottake://`, redirect allow-list `hottake://auth/callback`,
  `hottake://**`, `exp://**` (Expo Go dev), password ≥8 with a letter and a number (matches the app's form rules).
- ⏳ Custom SMTP: Supabase's built-in mailer sends only ~2 auth emails/hour and is for testing. Set up an email
  provider (e.g. Resend, Postmark, SES) under Auth → SMTP before TestFlight testers sign up.
- ✅ Expo/EAS: project `@tversky/hottake` (ID `be4d08e8-0159-4d8f-92fb-d60ffa4317cc`, set as the default
  `extra.eas.projectId` in `mobile/app.config.ts`; `EAS_PROJECT_ID` still overrides). `EXPO_PUBLIC_SUPABASE_URL` and
  `EXPO_PUBLIC_SUPABASE_ANON_KEY` stored as EAS env vars for development, preview and production. The iOS production
  profile resolves (bundle id `com.tversky.hottake`). First iOS build waits on Apple enrollment.
- ✅ Apple enrollment active, Team ID `9P833D29T4` (not secret). Supabase: Apple provider on (client ID `com.tversky.hottake`),
  function secrets `APPLE_TEAM_ID`, `APPLE_CLIENT_ID` set.
- ✅ Vercel (Hobby, team `gwc5`): `hottake-web` → https://hottake-web-liard.vercel.app (share pages, legal pages,
  AASA verified with `9P833D29T4.com.tversky.hottake`) and `hottake-admin` → https://hottake-admin.vercel.app.
  Both auto-deploy on push. EAS `EXPO_PUBLIC_WEB_URL` points at the web URL until a custom domain exists
  (changing it needs a new app build, since associated domains are baked in).
- ✅ Domain `hottakeunfiltered.com` (Vercel): apex → `hottake-web`, `www` → 308 to apex, `admin.` → `hottake-admin`.
  App, legal pages and EAS `EXPO_PUBLIC_WEB_URL` use it; support address `support@hottakeunfiltered.com`.
- ⏳ Admin promotion.
- ✅ Apple: App ID `com.tversky.hottake` registered, Sign in with Apple key created (`APPLE_KEY_ID` / `APPLE_PRIVATE_KEY`
  set on Supabase), App Store Connect app created (Apple ID `6853296642`, in `mobile/eas.json`).

## Required credentials / accounts (what I need from you)
| What | Where it goes | Why |
|---|---|---|
| Supabase project URL + anon key | `mobile/.env.local` (`EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`) and EAS env | Run the app against the backend |
| Supabase access to run `supabase db push` | Your machine / CI (`supabase link`) | Apply migrations |
| Apple Developer Program account | EAS (`eas credentials`) | Builds, TestFlight, Sign in with Apple |
| ~~Final iOS bundle id~~ | Decided: `com.tversky.hottake`. Use it when registering the App ID in Apple Developer and as the Supabase Apple provider `client_id` | Sign in with Apple must match |
| ~~Expo account + EAS project id~~ | Done: `@tversky/hottake`, ID in `app.config.ts` | Builds + push tokens |
| ~~Domain~~ | Done: `hottakeunfiltered.com` (bought on Vercel) | Share links, universal links, legal pages |
| `PUSH_WEBHOOK_SECRET` (any random string) | `supabase secrets set` + Vault `push_webhook_secret` (read by the webhook trigger) | Secure the push function |
| Support email | `support@hottakeunfiltered.com` (needs forwarding set up) | App Store requirement |
| Vercel account (free tier is fine) + DNS for the domain | Deploy `web/`; env vars in `web/.env.example` | Share-link pages + universal links |
| Apple Team ID | `APPLE_TEAM_ID` on Vercel | apple-app-site-association |
| OpenAI API key (moderation endpoint is free) | `supabase secrets set OPENAI_API_KEY=…` | Automated moderation |
| `MODERATION_WEBHOOK_SECRET` (any random string) | `supabase secrets set` + Vault `moderation_webhook_secret` | Secure the moderation function |
| Hosting for `admin/` (Vercel works) | `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Admin dashboard |
| Sign in with Apple key: Key ID + `.p8` file (Apple Developer → Keys → enable Sign in with Apple), plus Team ID | `supabase secrets set APPLE_TEAM_ID=… APPLE_KEY_ID=… APPLE_CLIENT_ID=com.tversky.hottake APPLE_PRIVATE_KEY="$(cat AuthKey_XXXX.p8)"` | Revoke Apple tokens on account deletion (App Store requirement) |
| App Store Connect app record id | `mobile/eas.json` → `ascAppId` | `eas submit` |
| Demo account for App Review | App Store Connect → App Review Information | Reviewers must be able to sign in |
| Lawyer review of the legal drafts | `web/public/{privacy,terms,guidelines}.html` | Placeholders: company name, address, jurisdiction, effective date |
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
`reveal_author`, `suspension_expired`) · `20261219000100 performance` (live-post indexes, index-friendly
`get_feed`/`get_user_posts`/`get_leaderboard`, For You candidate pool, faster `admin_metrics`) ·
`20261222000100 arena enums` (post kind `debate`, four notification types) · `20261222000200 arena`
(category tree, personalities + applications, agreements, debates/rounds/votes/follows, Arena feed,
trending personalities, analytics, admin RPCs, `notifications.debate_id`, cron `close-due-debates`) ·
`20261222000300 arena notifications` (`get_notifications` returns `debate_id`, `admin_unfeature_target`),
`20261224000100 webhooks` (pg_net INSERT triggers → `send-push` / `moderate-content`; URL + secrets from Vault, no-op when absent).

Deviations from the brief (on purpose):
- `challenges` / `challenge_ratings` → challenges are `posts` with `kind='challenge'` (reuses ratings/comments/moderation).
- `moderation_actions` doubles as the admin audit log.
- Added: `post_stats`, `rating_events`, `app_config`, `rate_limit_*`, `blocked_terms`, `reserved_usernames`,
  `account_devices`, `banned_device_hashes`, `push_tokens`, `conversation_mutes`, `appeals`, `anon_image_uploads`, `analytics_events`.
- Arena: `personality_profiles`, `personality_categories`, `personality_applications`, `post_agreements`,
  `arena_debates`, `arena_debate_rounds`, `arena_debate_votes`, `arena_debate_follows`. Debate rounds are
  `posts` with `kind='debate'`; categories gained `parent_id`; `post_stats` gained agreement counters.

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
| `13_feeds_pagination` — cursor paging (no gaps/dupes), under-review visibility, profile anon filtering, For You follows, leaderboard eligibility + anonymity | ✅ 13 |
| `14_arena` — category tree, admin-only verification, no self-assignment, agreement rules + no individual-vote leak + anonymity, Arena feed, debate flow (invite/accept/turns/visibility/voting/hidden split/close), notifications carry `debate_id`, personality battles, analytics, revoke, link validation, featuring | ✅ 73 |
| Web share pages (`web/`, `npm test`) — rendering, anonymity, HTML escaping, AASA, personality takes, debate pages | ✅ 9 tests |
| Moderation function helpers (`node --test`) — webhook mapping, image bucket, score normalisation | ✅ 5 tests |
| Apple revocation (`node --test`) — ES256 JWT verified with the public key, claims, code→token→revoke calls, failure handling | ✅ 4 tests |
| Mobile lint (`expo lint`) | ✅ 0 errors (19 warnings) |
| GitHub Actions CI (all of the above on a clean runner) | ✅ passed on `bc6cd38` |
| Admin dashboard — `tsc`, `next build`, redirect/flash helpers (3 tests), smoke test (signed-out → /login, security headers) | ✅ |
| Mobile TypeScript (`tsc --noEmit`) | ✅ |
| Mobile iOS bundle (`expo export --platform ios`) | ✅ |
| Jest unit + component tests (format, rating math, cache updates, validation, RatingBar, guest gate, battle math, links, share card anonymity, agreement math, debate rules, VerdictPanel, Arena forms) | ✅ 41 tests |
| Device / simulator run | ❌ not yet (needs macOS + credentials) |
| E2E critical flows (Maestro) | ⚠️ written, not yet run (needs a simulator build) |

**Load benchmarks** (`db-perf.sh`, local Postgres 16, 20k users / 210k posts / ~2M ratings / 300k
comments, median of 5, ms). These are database-only timings: network latency on a real project comes on top.

| Query | ms | Query | ms |
|---|---|---|---|
| For You feed | 40 | Post detail | 4.4 |
| Trending feed | 18 | Comments page | 7 |
| Latest feed | 18 | User profile takes | 9 |
| Following feed | 21 | Notifications | 0.3 |
| Discover tabs | ~16 | Search takes / users | 77 / 4 |
| Top Takes weekly / all-time | 19 / 3 | Trending categories | 29 |
| Most active weekly | 92 | Top debaters | 152 |
| Rate a post (write) | 1.0 | Admin metrics | ~650 |
| Arena takes (trending / latest / controversial) | 22 / 18 / 18 | Trending personalities | 7.5 |
| Live debates | 0.3 | | |

(Re-run 2026-12-22 with 100 synthetic personalities and ~20k agreement votes added. The Arena work
didn't slow any existing query.)

Not covered by the local tests: real Supabase Auth, Storage policies against the real storage
schema, Edge Functions (Deno), Realtime, image upload end-to-end, share-card capture (native module),
the `web/` handlers against a live Supabase/Vercel deployment, the admin dashboard signed in against a
real project, the OpenAI call, and pg_cron (not available in the local test database; the job
functions themselves are tested).

## Next steps
1. You: create the Supabase project + Apple/Expo accounts and send the values in the table above.
2. `supabase db push`, deploy functions, run the app in a simulator, then a visual QA pass on the feed, compose and post detail.
3. Visual QA of the Phase 3 screens on a device (battles voting, share card capture, image upload).
   Then the Arena: apply → approve on the dashboard → badge appears; agreement voting; start a debate
   between the two dev fixtures, play all rounds, vote, and let the close job announce the verdict.
4. Deploy `admin/`, set up the moderation webhooks, promote yourself to admin, and run a moderation drill (report → review → remove → appeal).
5. Run the Maestro flows on a simulator build and fix any selectors; profile scrolling on a real iPhone.
6. Legal review of the drafts, take screenshots, then follow the release checklist in `docs/APP_STORE.md` → TestFlight.
