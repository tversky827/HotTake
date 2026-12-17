# Hot Take — Project Status

_Last updated: 2026-12-16 · Phase 1 complete, Phase 2 core built, backend for Phases 2–4 built_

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
- **Phase 3 UI:** Battles screens, Daily Debate screen, Leaderboards screen, image share cards
  (react-native-view-shot is installed), image/link attachments in compose (the backend supports
  both; the app doesn't expose them yet).
- **Deep links:** `hottake://` scheme and `/post/[id]` routes work; universal links need the
  `apple-app-site-association` file hosted on the web domain plus a web fallback page for `/t/:id`
  (not built). In-app routes `/t/[id]` and `/u/[username]` handle those links once the app is installed.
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

None of these are needed for local development of the database (see tests below).

## Database changes
Migrations in `supabase/migrations/` (apply in order):
`0100 foundation` · `0200 profiles/settings/categories/interests` · `0300 follows/blocks/mutes/rate limits/content check/devices` ·
`0400 posts/post_stats/ratings/rating_events/comments/reactions` · `0500 battles/daily debates/featured` ·
`0600 notifications/push/reports/moderation/appeals/reputation/analytics` · `0700 read API` ·
`0800 write API` · `0900 admin API` · `1000 RLS & grants` · `1100 storage buckets`.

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
| Mobile TypeScript (`tsc --noEmit`) | ✅ |
| Mobile iOS bundle (`expo export --platform ios`) | ✅ |
| Jest unit + component tests (format, rating math, cache updates, validation, RatingBar, guest sign-in gate) | ✅ 20 tests |
| Device / simulator run | ❌ not yet (needs macOS + credentials) |
| E2E critical flows | ❌ not yet |

Not covered by the local tests: real Supabase Auth, Storage policies against the real storage
schema, Edge Functions (Deno), Realtime.

## Next steps
1. You: create the Supabase project + Apple/Expo accounts and send the values in the table above.
2. `supabase db push`, deploy functions, run the app in a simulator, then a visual QA pass on the feed, compose and post detail.
3. Phase 3 UI: Battles, Daily Debate, Leaderboards, share cards, compose attachments, web fallback + AASA.
4. Phase 4: admin dashboard (Next.js on the existing admin RPCs), ML moderation hook, pg_cron jobs.
5. Phase 5: Maestro E2E flows, performance pass, App Store assets, privacy labels, TestFlight.
