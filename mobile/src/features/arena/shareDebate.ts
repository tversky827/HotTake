import { Share } from 'react-native';
import type { ArenaDebate } from '@/lib/api/types';
import { debateUrl } from '@/lib/links';
import { track } from '@/lib/analytics';

/** Native share sheet for a public debate: topic, the two hosts, deep link. */
export async function shareDebate(d: ArenaDebate) {
  const url = debateUrl(d.id);
  const a = d.side_a.display_name ?? d.side_a.username;
  const b = d.side_b.display_name ?? d.side_b.username;
  const verdict =
    d.status === 'closed' && d.votes_a != null && d.votes_b != null && d.votes_a !== d.votes_b
      ? ` — the people picked ${d.votes_a > d.votes_b ? a : b}`
      : '';
  const message = `${a} vs ${b}: "${d.topic}"${verdict}\n\nWatch the debate and vote on Hot Take: ${url}`;
  const res = await Share.share({ message, url }, { subject: 'An Arena debate on Hot Take' });
  if (res.action === Share.sharedAction) track('share', { debate_id: d.id, channel: res.activityType ?? 'unknown' });
}
