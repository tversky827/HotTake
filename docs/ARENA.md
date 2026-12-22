# The Arena

Status, phase by phase, is in `PROJECT_STATUS.md` (all three phases are built; not yet device-tested). This document covers the design.

## What already existed, and how the Arena reuses it

| Arena needs | Existing system it builds on | Change |
| --- | --- | --- |
| Categories + subcategories | `categories` (admin-managed via `admin_upsert_category`) | `parent_id` (subcategories), `is_arena`, `description`, `color`. The 5 Arena categories reuse the existing sports / politics / entertainment / business / technology rows. `posts.subcategory_id` is optional, so every existing category filter keeps working. |
| Personality takes | `posts` | None. A personality's take is an ordinary post, so it gets moderation, reports, ratings, comments, challenges, sharing, and **shows up in For You/Trending/Following like any other post**. |
| Take Quality | `post_ratings` (1–5, one per user, changeable, server-aggregated in `post_stats`) | None. |
| Agreement | none | New `post_agreements` (agree / disagree / undecided, one per user, changeable) + counters on `post_stats`. Separate from ratings by design. |
| Verified Personality | `profiles.is_verified` (identity badge) and `is_creator` | New `profiles.is_personality` flag that only admins can set, plus `personality_profiles` (role, affiliation, links, cover) and `personality_applications` (review workflow). Users have no write path to the flag. |
| Following personalities | `follows` | None. There is one follow system. |
| Host vs Host debates | posts + ratings + agreements + comments | New `arena_debates`, `arena_debate_rounds` (each round **is a post**, `kind = 'debate'`, so it gets quality + agreement + comments + moderation for free), `arena_debate_votes` (overall verdict), `arena_debate_follows`. |
| Personality battles | `battles` (`host_type` already reserves `'creator'`) | Battles between two personalities are marked `host_type = 'creator'` and listed in the Arena. |
| Featured personalities / debates | `featured_content` + `admin_feature` | New target types `personality` and `debate` and a new placement, `arena`. |
| Notifications | `notifications` + `private.notify` + push webhook | New types: `debate_invite`, `debate_round`, `debate_result`, `personality_status`. |
| Moderation, audit | reports, `moderation_actions`, admin dashboard | New audit actions for personality review/revoke and debate actions. Impersonation reports already exist (`report_reason = 'impersonation'`). |
| Share cards | `ShareCard` + `/t/:id` web pages | Personality badge + agreement split on cards. New debate card and `/d/:id` page. |

## Navigation decision

The bottom tab bar stays at five items. The Arena is reached from:
1. **A hero card at the top of Discover.** Discover already hosts the competitive features (the old "Daily Debate / Battles / Leaderboards" row sits under it).
2. **An Arena button in the Home header**, next to the wordmark.
3. **Personality takes in the regular feeds.** The verified-personality badge on a card links into the Arena.

## Privacy and integrity rules

- The overall debate vote split is hidden (counts are `null` in the API) until the viewer votes, takes part, or voting closes. Only the total is visible before that.
- Agreement votes and ratings are only ever returned as aggregates. No RPC returns another user's vote, so personalities never see who voted what.
- Agreement is only accepted on **public** (non-anonymous) takes by a current personality. Anonymous takes never show the personality badge and never accept agreement votes. Otherwise, whether voting was allowed would reveal who wrote an anonymous post.
- A personality can't vote on their own takes, and blocks apply. Voting is rate-limited (`agreement` action).
- Only admins can set `is_personality` (`admin_review_personality_application`, `admin_revoke_personality`). Every decision is written to the audit log. Revoking removes the badge immediately everywhere, because cards read the live flag.
- Only a debate's two participants can post its rounds, only in turn order, and only once the invitee has accepted. Invited debates are invisible to everyone else.
- Verification copy throughout says the badge **confirms identity**, not endorsement.

## Ranking

**Trending personalities** (`private.personality_trending_score`), computed from the last 7 days:
- Each take contributes `ln(1 + engagement)`, where engagement counts ratings + agreement votes + comments + shares, decayed by age (half-life of about 2 days). The log damping means one viral post can't dominate.
- `+ 2·ln(1 + new followers)` and `+ 1.5·ln(1 + debate rounds posted)`.
- `× (0.6 + 0.4 · active_days_last_14 / 14)`, which rewards sustained activity.
- Follower count is **not** an input.

**Arena take sorts:** trending (hot score), most discussed (comments + challenges), most controversial (agreement split closest to 50/50 with at least 5 votes; otherwise rating variance), highest rated (Bayesian quality), latest.

## Phases

1. **Phase 1:** category tree, personality profiles + admin verification workflow, People's Verdict (agreement), Arena landing + category browsing, personality takes in feeds, admin pages.
2. **Phase 2:** trending personalities, Host vs Host debates (invite → accept → rounds → verdict), debate notifications, share cards for personality takes and debates.
3. **Phase 3:** personality battles, creator analytics, Arena search/filtering, admin tools for categories/featuring/debates.

## Not built (out of scope by design)

Livestreaming, video infrastructure, DMs and monetization.

**Post view counts are not tracked.** The app records no impressions, so analytics doesn't show views instead of showing a made-up number.

There are no real personalities in any fixture. `seed.sql` creates obviously fictional accounts labelled as development fixtures.
