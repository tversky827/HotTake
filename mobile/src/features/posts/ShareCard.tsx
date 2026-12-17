import { forwardRef } from 'react';
import { StyleSheet, View, type HostInstance } from 'react-native';
import { FlameMark } from '@/components/ui/Wordmark';
import { Text } from '@/components/ui/Text';
import { colors, radii, spacing } from '@/theme/tokens';
import type { PostCard } from '@/lib/api/types';
import { formatRating } from '@/lib/format';
import { distribution } from './ratingMath';

export const CARD_WIDTH = 270;
export const CARD_HEIGHT = 480; // 9:16, exported at 1080×1920
const MIN_RATINGS_TO_SHOW = 5;

/**
 * The image people post to Stories / TikTok / iMessage. Rendered on-device
 * and captured with react-native-view-shot. Anonymous takes always read
 * "Anonymous" — including when the author is the one sharing.
 */
export const ShareCard = forwardRef<HostInstance, { post: PostCard; host: string }>(function ShareCard({ post, host }, ref) {
  const showScore = post.rating_count >= MIN_RATINGS_TO_SHOW;
  const dist = distribution(post);
  const total = dist.reduce((a, b) => a + b, 0) || 1;
  const byline = post.is_anonymous ? 'Anonymous' : `@${post.author_username}`;
  const long = post.body.length > 220;

  return (
    <View ref={ref} collapsable={false} style={styles.card}>
      <View style={styles.top}>
        <FlameMark size={22} />
        <Text variant="caption" style={{ fontWeight: '900', letterSpacing: -0.2 }}>
          HOT TAKE
        </Text>
        <View style={{ flex: 1 }} />
        <Text variant="micro" tone="tertiary">
          {post.category_name.toUpperCase()}
        </Text>
      </View>

      <View style={styles.middle}>
        {post.kind === 'challenge' && post.parent_body ? (
          <Text variant="micro" tone="tertiary" numberOfLines={2} style={{ marginBottom: spacing.sm }}>
            CHALLENGING: “{post.parent_body}”
          </Text>
        ) : null}
        <Text style={[styles.body, long && styles.bodyLong]} numberOfLines={long ? 12 : 9} adjustsFontSizeToFit minimumFontScale={0.7}>
          “{post.body}”
        </Text>
        <Text variant="caption" tone="secondary" style={{ marginTop: spacing.md }}>
          — {byline}
        </Text>
      </View>

      {showScore ? (
        <View style={styles.score}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: spacing.xs }}>
            <Text style={styles.avg}>{formatRating(post.avg_rating)}</Text>
            <Text variant="caption" tone="secondary">
              / 5 from {post.rating_count} ratings
            </Text>
          </View>
          <View style={styles.dist}>
            {dist.map((n, i) => (n > 0 ? <View key={i} style={{ flex: n / total, backgroundColor: colors.rating[(i + 1) as 1 | 2 | 3 | 4 | 5] }} /> : null))}
          </View>
        </View>
      ) : (
        <View style={styles.score}>
          <Text variant="bodyStrong">How would you rate this?</Text>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {[1, 2, 3, 4, 5].map((n) => (
              <View key={n} style={[styles.pip, { backgroundColor: colors.rating[n as 1 | 2 | 3 | 4 | 5] }]}>
                <Text variant="caption" style={{ fontWeight: '900' }}>
                  {n}
                </Text>
              </View>
            ))}
          </View>
        </View>
      )}

      <Text variant="micro" tone="tertiary" style={{ textAlign: 'center' }}>
        RATE IT AT {host.toUpperCase()}
      </Text>
    </View>
  );
});

const styles = StyleSheet.create({
  card: {
    width: CARD_WIDTH, height: CARD_HEIGHT, backgroundColor: colors.bg, borderRadius: radii.lg,
    padding: spacing.xl, justifyContent: 'space-between', borderWidth: 1, borderColor: colors.border, overflow: 'hidden',
  },
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  middle: { flex: 1, justifyContent: 'center' },
  body: { color: colors.text, fontSize: 22, lineHeight: 28, fontWeight: '800', letterSpacing: -0.4 },
  bodyLong: { fontSize: 17, lineHeight: 22 },
  score: { gap: spacing.sm, padding: spacing.md, borderRadius: radii.md, backgroundColor: colors.surface, marginBottom: spacing.md },
  avg: { color: colors.accent, fontSize: 34, lineHeight: 38, fontWeight: '900' },
  dist: { flexDirection: 'row', height: 6, borderRadius: 3, overflow: 'hidden', gap: 1 },
  pip: { flex: 1, height: 30, borderRadius: radii.sm, alignItems: 'center', justifyContent: 'center' },
});
