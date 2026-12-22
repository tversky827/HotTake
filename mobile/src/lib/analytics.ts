import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import { api } from './api';

/**
 * First-party product analytics. Events are buffered and flushed in batches
 * to the `track_events` RPC. The server drops events for users who opted out
 * (user_settings.analytics_opt_in) — no third-party SDKs, no IDFA.
 */
export type EventName =
  | 'session_start' | 'session_end' | 'account_created' | 'onboarding_completed'
  | 'post_created' | 'first_post' | 'rating_given' | 'first_rating'
  | 'comment_created' | 'first_comment' | 'follow' | 'first_follow'
  | 'feed_scrolled' | 'share' | 'challenge_created' | 'battle_vote' | 'screen_view'
  | 'battle_created' | 'battle_joined' | 'daily_debate_submitted' | 'leaderboard_viewed' | 'share_card'
  | 'agreement_vote' | 'arena_viewed' | 'debate_created' | 'debate_responded' | 'debate_round_submitted'
  | 'debate_vote' | 'personality_applied';

type QueuedEvent = { name: EventName; properties: Record<string, unknown>; at: string; session_id: string; platform: string; app_version: string };

let sessionId: string = Crypto.randomUUID();
let sessionStartedAt = Date.now();
let queue: QueuedEvent[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
const appVersion = Constants.expoConfig?.version ?? '0.0.0';

export function track(name: EventName, properties: Record<string, unknown> = {}) {
  queue.push({ name, properties, at: new Date().toISOString(), session_id: sessionId, platform: Platform.OS, app_version: appVersion });
  if (queue.length >= 20) void flush();
  else if (!timer) timer = setTimeout(() => void flush(), 10_000);
}

export async function flush() {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  if (queue.length === 0) return;
  const batch = queue.slice(0, 50);
  queue = queue.slice(50);
  try {
    await api.trackEvents(batch);
  } catch {
    // Analytics must never break the app; drop on failure to avoid unbounded growth.
  }
}

export function startSession() {
  sessionId = Crypto.randomUUID();
  sessionStartedAt = Date.now();
  track('session_start');
}

export function endSession() {
  track('session_end', { duration_s: Math.round((Date.now() - sessionStartedAt) / 1000) });
  void flush();
}
