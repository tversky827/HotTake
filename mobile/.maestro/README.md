# Maestro end-to-end flows

**Status: written, not yet run.** No simulator is available in the build
environment, so these flows have not been executed. Treat them as a starting
point; expect selector fixes on the first real run.

## What they cover

| Flow | Path |
| --- | --- |
| 01_signup_onboarding | email sign-up → username → guidelines → feed → profile |
| 02_rate_and_comment | sign in → rate a take → split revealed → comment |
| 03_post_anonymous | compose → Anonymous → post → shows "Anonymous (you)" |
| 04_report_take | ⋯ menu → Report → reason → confirmation |
| 05_guest_share_link | signed-out deep link opens a take; rating asks to sign in |
| 06_delete_account | throwaway account → Settings → Delete account → back to auth |

## Running

1. Install Maestro: https://maestro.mobile.dev
2. Point the app at a **non-production** Supabase project with email
   confirmation **disabled** (Auth → Providers → Email), and apply `seed.sql`
   there so the feeds have content.
3. Build and install a dev client on a simulator:
   `npx expo run:ios` (or `eas build --profile development --platform ios`).
4. Create one onboarded test account in that project, then:

```bash
maestro test .maestro \
  -e E2E_EMAIL=tester@example.com -e E2E_PASSWORD=... \
  -e E2E_TAKE_ID=<uuid of a public take>
```

Android: add `-e APP_ID=<your Android package>`.

Selectors use `testID`s (e.g. `signin-email`, `rate-4`, `post-card`,
`compose-submit`, `settings-delete-account`). Keep them stable when you change
those screens.
