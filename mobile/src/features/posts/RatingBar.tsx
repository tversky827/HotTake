import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { colors, radii, RATING_LABELS, spacing } from '@/theme/tokens';
import { Text } from '@/components/ui/Text';
import type { Rating } from '@/lib/api/types';
import { compactNumber, distributionPercents, formatRating } from '@/lib/format';

type Props = {
  myRating: Rating | null;
  avg: number | null;
  count: number;
  dist: [number, number, number, number, number];
  disabled?: boolean;
  /** Show labels + full distribution (detail screen). */
  expanded?: boolean;
  onRate: (value: Rating) => void;
};

const VALUES: Rating[] = [1, 2, 3, 4, 5];

/**
 * One-tap 1–5 rating. Before voting, the community score is hidden so people
 * rate the take, not the crowd. After voting, average + distribution appear.
 */
export const RatingBar = memo(function RatingBar({ myRating, avg, count, dist, disabled, expanded, onRate }: Props) {
  const revealed = myRating != null || disabled;
  const pct = distributionPercents(dist);

  return (
    <View style={styles.wrap}>
      <View style={styles.row} accessibilityRole="adjustable" accessibilityLabel="Rate this take from 1 to 5">
        {VALUES.map((v) => (
          <Segment key={v} value={v} selected={myRating === v} disabled={disabled} onPress={() => onRate(v)} percent={revealed ? pct[v - 1] : null} />
        ))}
      </View>
      <View style={styles.meta}>
        {myRating ? (
          <Animated.View entering={FadeIn.duration(200)}>
            <Text variant="caption" style={{ color: colors.rating[myRating], fontWeight: '800' }}>
              You: {RATING_LABELS[myRating]}
            </Text>
          </Animated.View>
        ) : (
          <Text variant="caption" tone="tertiary">
            {disabled ? 'Your take' : 'How strong is this take?'}
          </Text>
        )}
        {revealed && count > 0 ? (
          <Animated.View entering={FadeIn.duration(250)} style={styles.score}>
            <Text variant="bodyStrong" style={{ fontWeight: '900' }}>
              {formatRating(avg)}
            </Text>
            <Text variant="caption" tone="tertiary">
              {compactNumber(count)} {count === 1 ? 'rating' : 'ratings'}
            </Text>
          </Animated.View>
        ) : null}
      </View>
      {expanded && revealed && count > 0 ? (
        <View style={styles.dist}>
          {VALUES.slice().reverse().map((v) => (
            <View key={v} style={styles.distRow}>
              <Text variant="caption" tone="secondary" style={styles.distLabel}>
                {v} · {RATING_LABELS[v]}
              </Text>
              <View style={styles.distTrack}>
                <View style={[styles.distFill, { width: `${pct[v - 1]}%`, backgroundColor: colors.rating[v] }]} />
              </View>
              <Text variant="caption" tone="secondary" style={styles.distPct}>
                {pct[v - 1]}%
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
});

function Segment({ value, selected, disabled, percent, onPress }: { value: Rating; selected: boolean; disabled?: boolean; percent: number | null; onPress: () => void }) {
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: withSpring(selected ? 1.06 : 1, { damping: 12, stiffness: 300 }) }] }));
  const color = colors.rating[value];
  return (
    <Pressable
      testID={`rate-${value}`}
      disabled={disabled}
      onPress={onPress}
      style={{ flex: 1 }}
      accessibilityRole="button"
      accessibilityLabel={`${value}: ${RATING_LABELS[value]}`}
      accessibilityState={{ selected, disabled: !!disabled }}
      hitSlop={{ top: 8, bottom: 8 }}
    >
      <Animated.View style={[styles.seg, selected && { backgroundColor: color, borderColor: color }, anim]}>
        {percent != null && !selected ? <View style={[styles.segFill, { height: `${Math.max(percent, 4)}%`, backgroundColor: color }]} /> : null}
        <Text variant="bodyStrong" style={{ fontWeight: '900', color: selected ? colors.onAccent : colors.text }}>
          {value}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.xs + 2 },
  seg: {
    height: 38,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  segFill: { position: 'absolute', left: 0, right: 0, bottom: 0, opacity: 0.22 },
  meta: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 20 },
  score: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.xs },
  dist: { gap: spacing.xs, marginTop: spacing.xs },
  distRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  distLabel: { width: 128 },
  distTrack: { flex: 1, height: 8, borderRadius: 4, backgroundColor: colors.surfaceAlt, overflow: 'hidden' },
  distFill: { height: '100%', borderRadius: 4 },
  distPct: { width: 36, textAlign: 'right' },
});
