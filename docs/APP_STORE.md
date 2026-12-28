# App Store submission guide

Status: **the app is not ready to submit yet.** This document lists what's
done, what's left and the answers App Store Connect will ask for. The answers
match how the code actually behaves today. Re-check them if you change data
collection.

## Blocking items (need you)

| Item | Why it blocks | Where it goes |
| --- | --- | --- |
| Apple Developer Program membership + Team ID | Required for signing, Sign in with Apple, push | eas.json / EAS credentials |
| App Store Connect app record | Its numeric id replaces `REPLACE_WITH_APP_STORE_CONNECT_APP_ID` | `mobile/eas.json` → `submit.production.ios.ascAppId` |
| Production Supabase project | The app has no backend without it | `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_ANON_KEY` (EAS env) |
| Sign in with Apple key (.p8) | Required for token revocation on account deletion (guideline 5.1.1(v)) | Edge Function secrets `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_CLIENT_ID`, `APPLE_PRIVATE_KEY` |
| Domain + web deploy | The privacy policy URL, support URL, universal links and share pages all live there | `web/` on Vercel; `EXPO_PUBLIC_WEB_URL` |
| Support mailbox | `support@hottake.app` is printed in the app and on the legal pages | Change `SUPPORT_EMAIL` in `mobile/src/lib/links.ts` if different |
| Legal review | `/privacy`, `/terms` and `/guidelines` are drafts with `[PLACEHOLDERS]` | `web/public/*.html` |
| OpenAI API key | Automated moderation. Without it, only the blocked-terms filter and human review run | `OPENAI_API_KEY` Edge Function secret |
| Device testing | Nothing has run on a physical iPhone yet, and the Maestro flows haven't run | See the release checklist below |
| Demo account | App Review needs to sign in | App Store Connect → App Review Information |

## App Store Connect status (2026-12-28)

Saved, nothing submitted: subtitle, categories, content rights, age rating (13+ in most regions; 16+/A16/15+ in a
few), pricing (free, all 175 regions), App Privacy answers (draft, unpublished until the Privacy Policy URL is set),
version 1.0 text (promo text, description, keywords, copyright "2026 Hot Take - Unfiltered") and TestFlight test
information. Still empty: Privacy Policy / Support / Marketing URLs, screenshots, build, App Review info + demo
account, Beta App Review info. Recommended: remove China mainland from availability (needs a security assessment
and AIGC declaration).

Interim URLs (until a custom domain): Privacy `https://hottake-web-liard.vercel.app/privacy`,
Support `https://hottake-web-liard.vercel.app/guidelines`. Legal pages: operator Aaron Tversky (Lincolnwood, IL), Illinois law,
effective December 28, 2026; DRAFT banners removed. Still pending: support email (pages and app show the placeholder
`support@hottake.app`) and a lawyer's review before public launch.

## App information

- **Name:** Hot Take
- **Subtitle (≤30 characters):** Rate opinions. Start debates.
- **Category:** Social Networking (secondary: Entertainment)
- **Bundle ID:** `com.tversky.hottake`
- **Privacy Policy URL:** `https://<your domain>/privacy`
- **Support URL:** `https://<your domain>/guidelines` (it includes contact details), or a dedicated support page
- **Encryption:** `usesNonExemptEncryption: false` is set. The app uses only standard HTTPS/TLS.

### Suggested description

> Everybody has an opinion. Now everybody can rate it.
>
> Post your hottest take on food, sports, movies, music and culture. The community rates it from 1 (Not Hot) to 5 (Volcanic), and you only see the split after you rate.
>
> • Rate takes with one tap and see where you stand
> • Post publicly or anonymously
> • Challenge a take with your counterargument
> • Go head-to-head in timed Battles that the crowd decides
> • Answer the Daily Debate
> • Climb the leaderboards
>
> Attack the take, not the person. Report and block are always one tap away.

**Keywords (≤100 characters):** opinions,debate,hot takes,rate,poll,vote,arguments,unpopular opinion,battle,social

## Age rating questionnaire

Answer honestly. As built:

- User-generated content: **Yes**. It is moderated, with reporting, blocking, filtering and human review.
- Messaging/chat between users: **No** (there are public comments only, no DMs)
- Unrestricted web access: **No** (links open in an in-app browser sheet, but the app is not a browser)
- Gambling, contests, mature themes, violence, sexual content: **None** provided by the app itself
- The in-app minimum age is **13** (users confirm they are 13+ during onboarding)

Apple calculates the rating from these answers. Apps with user-generated content are often given a higher rating than their own content would suggest. Accept whatever rating results; don't under-declare.

## App Privacy ("nutrition label")

**Tracking:** No. The app does not use IDFA, ad SDKs or data brokers, so you don't need the App Tracking Transparency prompt.

| Data type (Apple's category) | Collected | Linked to user | Used for tracking | Purposes |
| --- | --- | --- | --- | --- |
| Contact Info → Email Address | Yes | Yes | No | App Functionality (account) |
| Contact Info → Name | Yes (display name; optional name from Sign in with Apple) | Yes | No | App Functionality |
| User Content → Photos or Videos | Yes (avatars, take images) | Yes | No | App Functionality |
| User Content → Other User Content | Yes (takes, comments, ratings, battles, reports) | Yes | No | App Functionality |
| Identifiers → User ID | Yes (account id, username) | Yes | No | App Functionality |
| Identifiers → Device ID | Yes (salted hash of a random install id; not IDFA/IDFV) | Yes | No | App Functionality (ban-evasion prevention) |
| Usage Data → Product Interaction | Yes (in-app events; user can opt out in Settings) | Yes | No | Analytics |
| Diagnostics | No (no crash reporter is integrated yet; update this if you add Sentry or similar) | | | |
| Location, Contacts, Health, Financial, Browsing History, Purchases | No | | | |

Push tokens: Apple doesn't have a separate category for these. They're covered by Identifiers → Device ID / App Functionality.

## App Review notes (paste into "Notes")

> Hot Take is a social app where users post short opinions ("takes") and rate others' takes from 1–5.
>
> **Demo account:** <email> / <password> (already onboarded)
>
> **User-generated content safeguards (Guideline 1.2):**
> • Users must accept the Community Guidelines (zero tolerance for objectionable content and abusive users) before using the app (onboarding step 2).
> • Content filtering: every post is checked against a blocked-terms list when submitted and is then scored by an automated moderation model. High-risk content is removed or held for review automatically.
> • Reporting: the ⋯ menu on every take, comment, battle and profile → Report. Reports go to a moderation queue that staff review daily; we act on valid reports within 24 hours.
> • Blocking: ⋯ → Block on any take or profile. Blocked users' content disappears from the blocker's feeds right away.
> • Muting is also available. Moderators can remove content and suspend or ban accounts; users can appeal.
> • Contact: Settings → Contact support, and support@<domain>.
>
> **Anonymous posting:** users can post anonymously. The author's identity is hidden from all other users and moderators, but the same rules apply: moderators can act against the account behind an anonymous post without seeing who it is.
>
> **Account deletion (5.1.1(v)):** Settings → Delete account. Deletion is immediate and permanent. Sign in with Apple tokens are revoked.
>
> **Sign in with Apple** is offered alongside email sign-in.
>
> **Verified Personalities (The Arena):** public figures can apply for a "Verified Personality" badge. Staff confirm identity by hand before approving; the badge confirms identity, not endorsement, and the app says so. Users can report impersonation from any profile (Report → Impersonation), and staff can revoke the badge. No real public figures appear in the app's own content. Debates between personalities are text-only and use the same reporting, blocking and moderation as other posts.

## Screenshots

Required for iPhone 6.9" (1320×2868 or 1290×2796). Take them from a
production-like build with real seeded content (not lorem ipsum):
1. The For You feed with the rating bar revealed
2. Take detail with comments
3. A Battle in progress
4. Daily Debate
5. Leaderboards
6. Compose, with the Anonymous option visible

## Release checklist

**Backend**
- [x] Create the production Supabase project and run `supabase db push` (all migrations)
- [x] `select cron.job` lists the scheduled jobs (pg_cron enabled)
- [x] Deploy the Edge Functions: `delete-account`, `send-push`, `upload-anon-image`, `moderate-content`
- [x] Set the webhook secrets `MODERATION_WEBHOOK_SECRET`, `PUSH_WEBHOOK_SECRET`
- [ ] Set the remaining function secrets: Apple keys, `OPENAI_API_KEY`
- [x] Create the Vault secrets `hottake_project_url`, `push_webhook_secret`, `moderation_webhook_secret` (see README). The webhook triggers come from migration `20261224000100_webhooks.sql`
- [x] Auth: enable Email (with confirmation); set the redirect URLs to `hottake://auth/callback`
- [ ] Auth: enable the Apple provider (client ID `com.tversky.hottake`)
- [ ] Auth: configure custom SMTP (built-in mailer is limited to ~2 emails/hour)
- [ ] Do **not** apply `seed.sql` to production. It is development fixture data.
- [ ] Promote your own account to admin (`update profiles set role = 'admin' where username = '…'`)

**Web**
- [x] Deploy `web/` to Vercel with the variables in `web/.env.example` (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SITE_ORIGIN`, `APP_STORE_URL`, `APPLE_TEAM_ID`, `IOS_BUNDLE_ID`)
- [x] `/.well-known/apple-app-site-association` returns JSON with your Team ID (on the vercel.app URL; recheck after adding a domain)
- [x] Legal page placeholders filled, DRAFT banners removed
- [ ] Legal pages reviewed by a lawyer
- [ ] Real support email in the legal pages and `mobile/src/lib/links.ts`
- [x] Deploy `admin/` (Vercel or similar) with IP allow-listing or SSO if possible

**App**
- [ ] Set the EAS environment variables (production): `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_WEB_URL`, `EXPO_PUBLIC_APP_STORE_URL`
- [x] Fill in `ascAppId` in `eas.json`
- [ ] `npx eas-cli@latest build --profile preview --platform ios`, then install on a physical iPhone
- [ ] Run the Maestro flows (`mobile/.maestro/README.md`) against the preview backend
- [ ] Manual pass: sign up (email and Apple), onboarding, rate, comment, post anonymously, challenge, battle create/join/vote, daily debate, share card, push notification received, report, block, offline banner, delete account (both providers)
- [ ] VoiceOver pass on the feed, take detail and compose
- [ ] `npx eas-cli@latest build --profile production --platform ios`, then `npx eas-cli@latest submit --platform ios`
- [ ] TestFlight internal testing for at least a few days before submitting for review
