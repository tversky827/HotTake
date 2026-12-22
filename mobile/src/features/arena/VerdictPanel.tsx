import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '@/components/ui/Text';
import { colors, radii, spacing } from '@/theme/tokens';
import type { Agreement } from '@/lib/api/types';
import { compactNumber } from '@/lib/format';
import { agreementSplit } from './agreementMath';

type Props = {
  agree: number;
  disagree: number;
  undecided: number;
  mine: Agreement | null;
  /** Your own take: show the split, no buttons. */
  isMine?: boolean;
  onVote: (stance: Agreement) => void;
};

// Agreement is deliberately styled apart from the 1–5 Take Quality scale:
// outlined buttons and a white / grey / red split bar instead of filled segments.
export const AGREEMENT_COLORS: Record<Agreement, string> = {
  agree: colors.text,
  undecided: colors.borderStrong,
  disagree: colors.accent,
};

const OPTIONS: Array<{ key: Agreement; label: string; icon: keyof typeof Ionicons.glyphMap }> = [
  { key: 'agree', label: 'Agree', icon: 'thumbs-up-outline' },
  { key: 'undecided', label: 'Undecided', icon: 'remove-outline' },
  { key: 'disagree', label: 'Disagree', icon: 'thumbs-down-outline' },
];

/**
 * People's Verdict — Agreement. Separate from Take Quality: "is it a good
 * take?" vs "do you agree with it?". The split stays hidden until you vote,
 * so people answer for themselves. Only aggregate counts ever reach the app.
 */
export const VerdictPanel = memo(function VerdictPanel({ agree, disagree, undecided, mine, isMine, onVote }: Props) {
  const split = agreementSplit({ agree_count: agree, disagree_count: disagree, undecided_count: undecided });
  const revealed = mine != null || isMine;

  return (
    <View style={styles.wrap} testID="verdict-panel">
      <View style={styles.titleRow}>
        <Text variant="micro" tone="tertiary">
          PEOPLE’S VERDICT · AGREEMENT
        </Text>
        {revealed && split.total > 0 ? (
          <Text variant="micro" tone="tertiary">
            {compactNumber(split.total)} {split.total === 1 ? 'VOTE' : 'VOTES'}
          </Text>
        ) : null}
      </View>

      {!isMine ? (
        <View style={styles.buttons}>
          {OPTIONS.map((o) => {
            const selected = mine === o.key;
            return (
              <Pressable
                key={o.key}
                testID={`agreement-${o.key}`}
                onPress={() => onVote(o.key)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={selected ? `${o.label}, selected. Tap again to clear.` : o.label}
                style={({ pressed }) => [
                  styles.btn,
                  selected && { borderColor: AGREEMENT_COLORS[o.key], backgroundColor: o.key === 'disagree' ? colors.accentMuted : colors.surfaceAlt },
                  pressed && { opacity: 0.7 },
                ]}
              >
                <Ionicons name={selected ? (o.icon.replace('-outline', '') as keyof typeof Ionicons.glyphMap) : o.icon} size={15}
                  color={selected ? (o.key === 'disagree' ? colors.accent : colors.text) : colors.textSecondary} />
                <Text variant="caption" style={{ fontWeight: '700', color: selected ? (o.key === 'disagree' ? colors.accent : colors.text) : colors.textSecondary }}>
                  {o.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {revealed ? (
        split.total > 0 ? (
          <Animated.View entering={FadeIn.duration(250)} style={{ gap: spacing.xs }}>
            <View style={styles.bar} accessibilityLabel={`${split.agree}% agree, ${split.undecided}% undecided, ${split.disagree}% disagree`}>
              {split.agree > 0 ? <View style={{ flex: split.agree, backgroundColor: AGREEMENT_COLORS.agree }} /> : null}
              {split.undecided > 0 ? <View style={{ flex: split.undecided, backgroundColor: AGREEMENT_COLORS.undecided }} /> : null}
              {split.disagree > 0 ? <View style={{ flex: split.disagree, backgroundColor: AGREEMENT_COLORS.disagree }} /> : null}
            </View>
            <View style={styles.legend}>
              <Text variant="caption" style={{ fontWeight: '800' }}>{split.agree}% agree</Text>
              <Text variant="caption" tone="tertiary">{split.undecided}% undecided</Text>
              <Text variant="caption" tone="accent" style={{ fontWeight: '800' }}>{split.disagree}% disagree</Text>
            </View>
          </Animated.View>
        ) : (
          <Text variant="caption" tone="tertiary">No agreement votes yet.</Text>
        )
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm, marginTop: spacing.md, paddingTop: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between' },
  buttons: { flexDirection: 'row', gap: spacing.sm },
  btn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    height: 36,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  bar: { flexDirection: 'row', height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: colors.surfaceAlt, gap: 2 },
  legend: { flexDirection: 'row', justifyContent: 'space-between' },
});
