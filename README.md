# HOT TAKE

**Everybody has an opinion. Now everybody can rate it.**

A mobile-first social platform for posting opinions, rating how strong they are (1–5), arguing in
the comments, and challenging takes you disagree with. iOS first (Expo / React Native), Android-ready,
backed by Supabase (Postgres + RLS + Edge Functions).

**The Arena** adds Verified Personalities (admin-approved public voices), a separate agree/disagree
verdict on their takes, and turn-based Host vs Host debates the community votes on. Design notes are in
[`docs/ARENA.md`](docs/ARENA.md).

* Architecture and the security model: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
* What's done, what's next, what credentials are needed: [`PROJECT_STATUS.md`](PROJECT_STATUS.md)

## Quick start

### 1. Backend (Supabase)

```bash
npm i -g supabase            # or use npx supabase
supabase login
supabase link --project-ref <your-project-ref>
supabase db push             # applies supabase/migrations/*
supabase functions deploy delete-account
supabase functions deploy upload-anon-image
supabase functions deploy send-push --no-verify-jwt
supabase functions deploy moderate-content --no-verify-jwt
supabase secrets set PUSH_WEBHOOK_SECRET=<random-string> MODERATION_WEBHOOK_SECRET=<random-string>
```

The database webhooks are triggers in `20261224000100_webhooks.sql` (pg_net). They read their
target URL and secrets from Supabase Vault, so run this once in the SQL editor:

```sql
-- one-time: webhook targets + shared secrets in Vault (read by 20261224000100_webhooks.sql)
select vault.create_secret('https://<ref>.supabase.co', 'hottake_project_url');
select vault.create_secret('<same as PUSH_WEBHOOK_SECRET>', 'push_webhook_secret');
select vault.create_secret('<same as MODERATION_WEBHOOK_SECRET>', 'moderation_webhook_secret');
```

### 2. Mobile app

```bash
cd mobile
cp .env.example .env.local   # fill in EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY
npm install
npx expo run:ios             # dev build (needs Xcode), or: npx eas-cli build --profile development
```

The app uses native modules (Sign in with Apple, SecureStore, notifications), so it needs a
**development build**, not Expo Go.

## Tests

```bash
./supabase/scripts/db-test.sh      # migrations + 14 SQL security/behaviour suites on a throwaway Postgres
./supabase/scripts/db-perf.sh      # load ~2M ratings of synthetic data and time the hot queries
node --experimental-strip-types --test supabase/functions/*/*.test.ts   # Edge Function helpers
cd mobile && npm test              # Jest unit + component tests
cd mobile && npm run typecheck && npm run lint
```
All of these run in GitHub Actions (`.github/workflows/ci.yml`) on every push.
End-to-end flows (Maestro) live in `mobile/.maestro/` and need a simulator build; see the README there.

## App Store
`docs/APP_STORE.md` has the privacy-label and age-rating answers, the review notes and the release
checklist. Icons are generated from the logo (two arguing speech bubbles) with `node mobile/scripts/generate-icons.mjs`.
Draft legal pages: `web/public/{privacy,terms,guidelines}.html` (pending legal review).

## Account deletion & Sign in with Apple
`delete-account` revokes Apple tokens for Apple users. Set `APPLE_TEAM_ID`, `APPLE_KEY_ID`,
`APPLE_CLIENT_ID` (the bundle id) and `APPLE_PRIVATE_KEY` (.p8 contents) as function secrets.

## Share-link website (`web/`)
Tiny Vercel project that serves `https://<domain>/t/<id>` (takes) and `/d/<id>` (Arena debates) when the app isn't installed (with link-preview
tags) plus the universal-link files. Deploy with `vercel` from `web/` and set the env vars in
`web/.env.example`. Tests: `cd web && npm test`.

## Admin dashboard (`admin/`)
```bash
cd admin && cp .env.example .env.local   # Supabase URL + anon key
npm install && npm run dev               # http://localhost:3001
```
Sign in with a Hot Take account whose `role` is `moderator` or `admin`.

## Automated moderation
Deploy `supabase/functions/moderate-content`, set `OPENAI_API_KEY` and `MODERATION_WEBHOOK_SECRET`.
The INSERT triggers on `posts`, `comments`, `battles`, `battle_participants` (migration
`20261224000100_webhooks.sql`) call it with header `x-webhook-secret` once the Vault secrets above exist.
