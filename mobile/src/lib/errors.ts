/**
 * Maps backend error codes (returned in Postgres HINT by private.fail) to
 * user-facing copy. Falls back to the server message, then a generic line.
 */
const MESSAGES: Record<string, string> = {
  not_authenticated: 'Please sign in to do that.',
  not_onboarded: 'Finish setting up your profile first.',
  account_suspended: 'Your account is temporarily suspended.',
  account_banned: 'This account has been banned.',
  rate_limited: 'Slow down — try again in a bit.',
  self_rating: "You can't rate your own take.",
  self_challenge: "You can't challenge your own take.",
  self_follow: "You can't follow yourself.",
  blocked: "You can't interact with this account.",
  not_found: 'This is no longer available.',
  content_blocked: 'That breaks our Community Guidelines.',
  too_long: "That's too long.",
  empty: 'Write something first.',
  invalid_category: 'Pick a category.',
  username_taken: 'That username is taken.',
  username_reserved: "That username isn't available.",
  username_inappropriate: "That username isn't allowed.",
  username_invalid_format: 'Use 3–20 lowercase letters, numbers or underscores.',
  terms_required: 'Please accept the Community Guidelines and Terms.',
  inappropriate: 'Please choose something different.',
  forbidden: "You don't have permission to do that.",
  agreement_unavailable: 'Agreement voting is only on Verified Personality takes.',
  self_vote: "You can't vote on your own take.",
  not_personality: 'This is for Verified Personalities.',
  not_your_turn: "Wait for your opponent's round.",
};

export type AppError = { code: string | null; message: string };

export function toAppError(err: unknown): AppError {
  if (!err) return { code: null, message: 'Something went wrong.' };
  const e = err as { hint?: string; message?: string; code?: string; name?: string };
  const code = e.hint && MESSAGES[e.hint] ? e.hint : e.hint ?? null;
  if (code && MESSAGES[code]) return { code, message: MESSAGES[code] };
  if (e.message && /network|fetch|Failed to fetch/i.test(e.message)) {
    return { code: 'network', message: "You're offline. Check your connection and try again." };
  }
  if (e.message) return { code, message: e.message };
  return { code, message: 'Something went wrong.' };
}

export function errorMessage(err: unknown) {
  return toAppError(err).message;
}
