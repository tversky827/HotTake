import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Avatar, Badge, Text } from '@/components/ui';
import { colors, radii, spacing } from '@/theme/tokens';
import type { ArenaDebate, BattleSide } from '@/lib/api/types';
import { compactNumber, timeLeft } from '@/lib/format';
import { debateWinner, STATUS_LABEL, totalRounds, votePercents } from './debateFormat';
import { PersonalityBadge } from './PersonalityBadge';

/** Host vs Host summary. `compact` is the horizontal-rail size on the Arena landing. */
export const DebateCard = memo(function DebateCard({ debate: d, compact }: { debate: ArenaDebate; compact?: boolean }) {
  const winner = debateWinner(d);
  const pct = votePercents(d.votes_a, d.votes_b);
  const live = d.status === 'active' || d.status === 'voting';
  const status =
    d.status === 'voting' && d.voting_ends_at ? `Voting · ${timeLeft(d.voting_ends_at)}`
    : d.status === 'active' ? `Live · Round ${Math.min(d.round_count + 1, totalRounds(d))} of ${totalRounds(d)}`
    : STATUS_LABEL[d.status];

  return (
    <Pressable
      testID="debate-card"
      onPress={() => router.push(`/arena/debate/${d.id}`)}
      style={({ pressed }) => [styles.card, compact && styles.compact, pressed && { backgroundColor: colors.surfaceAlt }]}
      accessibilityRole="button"
      accessibilityLabel={`Debate: ${d.topic}. ${d.side_a.display_name ?? d.side_a.username} versus ${d.side_b.display_name ?? d.side_b.username}. ${status}`}
    >
      <View style={styles.top}>
        <View style={styles.statusRow}>
          {live ? <View style={styles.liveDot} /> : null}
          <Text variant="micro" tone={live ? 'accent' : 'tertiary'} numberOfLines={1}>
            {status.toUpperCase()}
          </Text>
        </View>
        <View style={[styles.catDot, { backgroundColor: d.category_color ?? colors.borderStrong }]} />
        <Text variant="micro" tone="tertiary" numberOfLines={1} style={{ flexShrink: 1 }}>
          {(d.subcategory_name ?? d.category_name).toUpperCase()}
        </Text>
      </View>

      <Text variant={compact ? 'bodyStrong' : 'heading'} numberOfLines={compact ? 2 : 3}>
        {d.topic}
      </Text>

      <View style={styles.faceoff}>
        <Host side="a" debate={d} winner={winner === 'a'} />
        <Text variant="micro" tone="accent" style={styles.vs}>VS</Text>
        <Host side="b" debate={d} winner={winner === 'b'} />
      </View>

      {d.votes_visible && pct.total > 0 ? (
        <View style={styles.bar}>
          <View style={{ flex: pct.a, backgroundColor: colors.text }} />
          <View style={{ flex: pct.b, backgroundColor: colors.accent }} />
        </View>
      ) : null}

      <View style={styles.footer}>
        <Text variant="caption" tone="tertiary" numberOfLines={1}>
          {d.total_votes > 0 ? `${compactNumber(d.total_votes)} votes · ` : ''}
          {compactNumber(d.follower_count)} following
        </Text>
        {d.is_featured && !compact ? <Badge label="Featured" tone="accent" /> : null}
        {d.my_role && d.status === 'invited' ? <Badge label="Your response needed" tone="warning" /> : null}
      </View>
    </Pressable>
  );
});

function Host({ debate: d, side, winner }: { debate: ArenaDebate; side: BattleSide; winner: boolean }) {
  const h = side === 'a' ? d.side_a : d.side_b;
  return (
    <View style={[styles.host, side === 'b' && { alignItems: 'flex-end' }]}>
      <View style={[styles.avatarRing, winner && { borderColor: colors.accent }]}>
        <Avatar path={h.avatar_path} name={h.display_name ?? h.username} size={36} />
      </View>
      <View style={[styles.hostName, side === 'b' && { flexDirection: 'row-reverse' }]}>
        <Text variant="caption" style={{ fontWeight: '800', flexShrink: 1 }} numberOfLines={1}>
          {h.display_name ?? h.username}
        </Text>
        <PersonalityBadge size={11} />
      </View>
      {winner ? <Text variant="micro" tone="accent">WINNER</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: spacing.lg,
    marginBottom: spacing.md,
    padding: spacing.lg,
    gap: spacing.md,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  compact: { width: 290, marginHorizontal: 0, marginBottom: 0 },
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flexShrink: 0 },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent },
  catDot: { width: 6, height: 6, borderRadius: 3, marginLeft: 'auto' },
  faceoff: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  host: { flex: 1, gap: spacing.xs },
  hostName: { flexDirection: 'row', alignItems: 'center', gap: 3, maxWidth: '100%' },
  avatarRing: { borderRadius: 22, borderWidth: 2, borderColor: 'transparent', padding: 1, alignSelf: 'auto' },
  vs: { fontSize: 13, fontWeight: '900' },
  bar: { flexDirection: 'row', height: 4, borderRadius: 2, overflow: 'hidden', gap: 2 },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
});
