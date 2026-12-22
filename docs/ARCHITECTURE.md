# Hot Take — Architecture

## Repository layout

```
mobile/                 Expo (SDK 58) + React Native 0.88 + TypeScript app (iOS first, Android-ready)
  src/app/              Expo Router routes (file = screen)
    (auth)/             Welcome, email sign-in/up, forgot password
    (onboarding)/       Username/profile → interests + guidelines
    (app)/(tabs)/       Home · Discover · Create · Notifications · Profile
    (app)/…             post/[id], user/[username], compose (modal), settings/*
  src/components/ui/    Design system (Text, Button, TextField, Avatar, Sheet, Chip, Badge, states…)
  src/features/         Feature modules (auth, posts, comments, profile, safety, settings, notifications)
  src/lib/              Supabase client, typed RPC API, query client, analytics, formatting, errors
  src/theme/tokens.ts   Colors, spacing, radii, type scale, rating labels
supabase/
  migrations/           Ordered SQL migrations (schema, RLS, RPC API, admin, storage)
  functions/            Edge Functions (delete-account, send-push, upload-anon-image)
  tests/                SQL security/behaviour tests + local Supabase shim
  scripts/db-test.sh    Runs migrations + tests on a throwaway local Postgres (no Docker)
docs/                   This file and other design docs
```

## Data access model (the important part)

1. **RLS is enabled on every table.** API roles (`anon`, `authenticated`) have *no* table privileges
   except reading a few of their **own** private rows (`profiles` self row, `user_settings`,
   `user_interests`, `notifications` — the last one also powers Realtime).
2. **All content reads go through SECURITY DEFINER functions** (`get_feed`, `get_post`,
   `get_comments`, `get_profile`, …). They project rows through two private views
   (`private.post_cards`, `private.comment_cards`) that are the single source of truth for what a
   viewer may see.
3. **All writes go through SECURITY DEFINER RPCs** (`create_post`, `rate_post`, `create_comment`,
   `follow_user`, `report_content`, …). Each one checks auth + ban/suspension
   (`private.require_active_user`), applies a rate limit (`private.check_rate_limit`), runs the
   automated content check, and enforces business rules. Errors carry a stable code in the Postgres
   `HINT` that the app maps to copy (`mobile/src/lib/errors.ts`).
4. **Admin RPCs** (`admin_*`) check the caller's role server-side (`public.is_staff`) and write every
   action to `moderation_actions` (the audit log). Client-side role checks are cosmetic only.

## Anonymous posting

* `posts.author_id` is always set — anonymous posts belong to an account for moderation, bans,
  rate limits and deletion.
* Clients can't read `posts`. `private.post_cards` returns `author_*` = `NULL` for anonymous posts
  for **everyone, including the author** (who gets `is_mine = true` instead).
* Anonymous posts never appear in the Following feed, on profiles, in profile counts, or attached to
  an author on leaderboards.
* Notifications triggered by anonymous actions store `actor_id = NULL`; push copy says "Someone".
* When the author of an anonymous post comments on it, the comment is forced anonymous ("Anonymous (OP)").
* **Blocks/mutes apply only to public identities.** If blocking someone hid their anonymous posts,
  a viewer could unmask authors by blocking accounts one at a time and watching posts disappear.
  Instead the blocked person's anonymous content stays visible, the blocker never sees comments
  from blocked accounts, and gets no notifications from them.
* Images on anonymous posts go to a separate bucket under random paths via an Edge Function, because
  the normal `<user_id>/…` storage path would reveal the author in the public URL.
* Share text never includes the author of an anonymous take.

Covered by `supabase/tests/02_anonymity.sql`.

## Ratings, quality and controversy

* `post_ratings` has PK `(post_id, user_id)` → one active rating per user. `rate_post` upserts.
* Self-rating is rejected using the real `author_id` (anonymous posting ≠ anonymous voting).
* A trigger maintains `post_stats` (`r1..r5`, count, sum) atomically and logs every change to the
  append-only `rating_events` table for abuse detection.
* `compute_post_scores` (pure, unit-tested in SQL):
  * **quality** = Bayesian average `(5·3 + Σ) / (5 + n)` — one 5★ can't beat 200 ratings at 4.6.
  * **controversy** = rating variance / 4 (0 = unanimous, 1 = split between 1s and 5s). Only shown
    with ≥ 10 ratings (configurable in `app_config`).
  * **hot** = `ln(1 + engagement) + quality/controversy nudges + created_epoch / 45000`. Engagement
    weights comments and challenges above ratings. The time term means a post needs ~e× more
    engagement to beat one 12.5h newer, so nothing dominates forever.
* The feed hides the community score until you rate (so people rate the take, not the crowd).

## Feeds

Keyset pagination on `(cursor_score, id)`; the client de-duplicates by id.

| Feed | Ranking |
|---|---|
| For You | hot + 0.8 if category ∈ interests + 1.0 if you follow the (public) author − 0.6 if already rated − 0.4 own posts; last 14 days |
| Trending | hot; last 7 days |
| Following | newest public takes from people you follow |
| Latest | newest |

Discover adds Most Controversial (controversy), Highest Rated (quality) and per-category filters.

## Challenges and battles

A challenge **is a post** (`kind = 'challenge'`, `parent_post_id`), so it gets ratings, comments,
sharing, reporting and moderation for free. This replaces the separate `challenges` /
`challenge_ratings` tables from the brief. Battles have their own tables (`battles`,
`battle_participants`, `battle_votes` with PK `(battle_id, user_id)`); `host_type` and
`starts_at` are reserved for creator-hosted and scheduled battles.

## Moderation pipeline

1. **Pre-publication:** `private.content_check` — severity-3 terms are rejected outright (logged as
   `auto_block`); severity 1–2 terms or spammy patterns publish as `under_review` (visible only to
   the author). Designed to be extended with an ML moderation call.
2. **Post-publication:** reports (unique per reporter/target, with a content snapshot that survives
   deletion). At 5 distinct open reports (configurable), content is pulled into review automatically.
3. **Staff:** review queue, remove/restore, suspend/ban (bans copy device hashes to
   `banned_device_hashes` to slow ban evasion), verify, roles, appeals — all audited.

## Client state

* **TanStack Query** for all server state. `updatePostEverywhere` applies optimistic changes to every
  cached copy of a post (feeds, detail, profile) with snapshot rollback.
* **Zustand** for auth session and onboarding draft.
* NetInfo drives TanStack's `onlineManager`; AppState drives `focusManager` and token refresh.
* Sessions are stored in the Keychain via a chunked SecureStore adapter.

## Signed-out visitors (shared links)
- `/t/[id]` (root, outside the auth guards) renders a read-only take for signed-out visitors and
  redirects signed-in users to `/post/[id]`. `/u/[username]` does the same for profiles, but
  signed-out visitors go to sign in.
- `useRequireAccount().guard(reason, fn)` wraps every action in `PostCard` / `CommentItem`. When
  signed out it opens `SignInPrompt` instead of running `fn`. This is UX only; the anon role
  can't execute any write RPC.
- `guestStore.returnTo` remembers the take; `(app)/_layout` consumes it once the user is signed in
  and onboarded.

## Battles (Phase 3)
- Every battle read goes through `private.battle_cards` → `battle_card`. It computes the effective
  status (past the window = closed, winner on the fly), `can_join`, and the viewer's side/vote.
- The vote split (`votes_a`/`votes_b`) is null unless the viewer has voted, is a participant, or the
  battle is closed; `total_votes` is always shown. This stops people voting with the majority.
- Battles with a blocked participant are hidden from the viewer.

## Images on takes
- Public takes: `post-images/<uid>/<uuid>.<ext>`, uploaded directly under storage RLS.
- Anonymous takes: `anon-images/<uuid>/<uuid>.<ext>`, uploaded only by the `upload-anon-image` Edge
  Function; `create_post` checks ownership in `anon_image_uploads`. The URL never contains a user id.

## Web fallback (`web/`)
- `api/take.ts` renders `/t/:id` by calling the same `get_post` RPC with the public anon key, so
  anonymity and moderation are enforced by the database, not the page.

## Moderation operations (Phase 4)
- **Staff never see anonymous authors by default.** Masked in `admin_list_reports`, `admin_review_queue`,
  `admin_get_content` and `admin_audit_log`. `admin_act_on_author` suspends/bans "whoever wrote this"
  and logs against the content, so the log stays masked. `admin_reveal_author` is admin-only, needs a
  reason, and is itself logged.
- **Automated moderation** is two layers: `private.content_check` (word list, synchronous, before insert)
  and `moderate-content` → `apply_ml_moderation` (asynchronous, after insert). Decision rules and thresholds
  live in Postgres; the Edge Function only fetches scores.
- **Dashboard** (`admin/`) is a plain client of the admin RPCs using the staff member's own session; the UI
  role check is cosmetic, and Postgres is the authority.
- **pg_cron** runs `close_due_battles`, `recompute_recent_reputation`, `expire_suspensions`,
  `notify_daily_debate`, `purge_old_data`.

## The Arena

Personality takes are ordinary posts. The Arena is a set of extra tables, read functions and screens on
top of them; see `docs/ARENA.md` for the reuse table and ranking formulas.

- `profiles.is_personality` is set only by `admin_review_personality_application` / `admin_revoke_personality`
  (admin role checked in Postgres, audited). Cards read the live flag, so a revocation takes effect at once.
- `post_agreements` holds one agree/undecided/disagree per user per post. A trigger maintains counters on
  `post_stats`. Reads only ever return those counters plus the viewer's own choice.
  `private.agreement_target` refuses anonymous and non-personality posts with the same error, so the
  response can't reveal authorship.
- Debates: `arena_debates` (state machine `invited → active → voting → closed`, plus `declined` /
  `cancelled`), `arena_debate_rounds` (seq 1–6 → side/round type via `private.debate_round_spec`; each round
  references a `posts` row with `kind='debate'`), `arena_debate_votes`, `arena_debate_follows`.
  `private.can_see_debate` hides invitations from everyone but the two participants and staff.
  `private.debate_json` returns vote counts only when the viewer may see the split (voted, takes part, or
  closed). `private.close_due_debates` runs on pg_cron.
- Performance: `private.post_cards` stays at six joins with cheap columns only. The per-row Arena lookups
  (role, subcategory name, viewer's agreement, debate info) live in the plpgsql `private.to_card`, which
  skips them for ordinary posts. Functions returning many personality/debate rows call it once per row
  via `LATERAL` rather than `(to_card(...)).*` (that form evaluates the function once per column).
  `get_arena_feed` starts from the small set of personalities (`profiles_personality` partial index).
- App: `src/app/(app)/arena/*` (landing, debates, debate detail/new, personalities, apply, edit, analytics),
  `src/features/arena/*`. Agreement uses the same optimistic `updatePostEverywhere` cache helper as ratings.
