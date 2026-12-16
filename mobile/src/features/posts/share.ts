import { Share } from 'react-native';
import type { PostCard } from '@/lib/api/types';
import { api } from '@/lib/api';
import { takeUrl } from '@/lib/links';
import { track } from '@/lib/analytics';
import { formatRating } from '@/lib/format';

/**
 * Shares a take via the system share sheet with a universal link.
 * Never includes the author for anonymous takes.
 * (Image share cards for Stories/TikTok are built in Phase 3 — see PROJECT_STATUS.md.)
 */
export async function shareTake(post: PostCard) {
  const url = takeUrl(post.id);
  const score = post.rating_count >= 5 ? ` — rated ${formatRating(post.avg_rating)}/5 by ${post.rating_count} people` : '';
  const by = !post.is_anonymous && post.author_username ? ` by @${post.author_username}` : '';
  const message = `🔥 "${truncate(post.body, 200)}"${by}${score}\n\nRate it on Hot Take: ${url}`;
  const res = await Share.share({ message, url }, { subject: 'A hot take' });
  if (res.action === Share.sharedAction) {
    track('share', { post_id: post.id, channel: res.activityType ?? 'unknown' });
    api.recordShare(post.id, res.activityType ?? undefined).catch(() => {});
  }
}

function truncate(s: string, n: number) {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}
