import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Badge, Text, VerifiedBadge } from '@/components/ui';
import { colors, radii, spacing } from '@/theme/tokens';
import type { BattleCard, BattleSide } from '@/lib/api/types';
import { compactNumber } from '@/lib/format';
import { canVote, splitPercents, statusLine } from './battleMath';
import { useVoteBattle } from './useVoteBattle';

type Props = { battle: BattleCard; expanded?: boolean };

/** Two takes, head to head. In the list it's a summary; expanded it's the voting UI. */
export const BattleCardView = memo(function BattleCardView({ battle: b, expanded }: Props) {
  const vote = useVoteBattle();
  const [pa, pb] = splitPercents(b.votes_a, b.votes_b);
  const votable = canVote(b);
  const onVote = (side: BattleSide) => votable && b.my_vote !== side && vote.mutate({ battle: b, side });

  return (
    <Pressable
      style={[styles.card, expanded && styles.cardExpanded]}
      onPress={expanded ? undefined : () => router.push(`/battle/${b.id}`)}
      disabled={expanded}
      accessibilityRole={expanded ? undefined : 'button'}
    >
      <View style={styles.top}>
        <Text variant="micro" tone={b.status === 'voting' ? 'accent' : 'tertiary'}>
          {statusLine(b).toUpperCase()}
        </Text>
        <View style={{ flexDirection: 'row', gap: spacing.xs }}>
          {b.is_sponsored ? <Badge label={`Sponsored · ${b.sponsor_name}`} tone="warning" /> : null}
          {b.category_name ? <Badge label={b.category_name} /> : null}
        </View>
      </View>
      <Text variant={expanded ? 'title' : 'heading'}>{b.topic}</Text>

      <Side battle={b} side="a" pct={pa} expanded={expanded} votable={votable} onVote={onVote} />
      <View style={styles.vs}>
        <View style={styles.vsLine} />
        <Text variant="micro" tone="tertiary">VS</Text>
        <View style={styles.vsLine} />
      </View>
      <Side battle={b} side="b" pct={pb} expanded={expanded} votable={votable} onVote={onVote} />

      <View style={styles.footer}>
        <Text variant="caption" tone="tertiary">
          {compactNumber(b.total_votes)} vote{b.total_votes === 1 ? '' : 's'} · {compactNumber(b.comment_count)} comment{b.comment_count === 1 ? '' : 's'}
        </Text>
        {expanded && votable && !b.votes_visible ? (
          <Text variant="caption" tone="tertiary">Vote to see the split</Text>
        ) : null}
        {b.my_side ? <Badge label={`You're side ${b.my_side.toUpperCase()}`} tone="accent" /> : null}
      </View>
    </Pressable>
  );
});

function Side({
  battle: b, side, pct, expanded, votable, onVote,
}: { battle: BattleCard; side: BattleSide; pct: number; expanded?: boolean; votable: boolean; onVote: (s: BattleSide) => void }) {
  const username = side === 'a' ? b.a_username : b.b_username;
  const name = side === 'a' ? b.a_display_name ?? b.a_username : b.b_display_name ?? b.b_username;
  const avatar = side === 'a' ? b.a_avatar_path : b.b_avatar_path;
  const verified = side === 'a' ? b.a_is_verified : b.b_is_verified;
  const body = side === 'a' ? b.a_body : b.b_body;
  const mine = b.my_vote === side;
  const winner = b.status === 'closed' && b.winner_side === side;
  const showBar = b.votes_visible && b.total_votes > 0;

  if (!username) {
    return (
      <View style={[styles.side, styles.sideEmpty]}>
        <Ionicons name="person-add-outline" size={18} color={colors.textTertiary} />
        <Text tone="tertiary">{b.can_join ? 'Open seat — take the other side' : 'Waiting for an opponent'}</Text>
      </View>
    );
  }

  return (
    <Pressable
      onPress={expanded && votable ? () => onVote(side) : undefined}
      disabled={!(expanded && votable)}
      accessibilityRole={expanded && votable ? 'button' : undefined}
      accessibilityLabel={expanded && votable ? `Vote for ${name}` : undefined}
      accessibilityState={{ selected: mine }}
      style={[styles.side, mine && styles.sideMine, winner && styles.sideWinner]}
    >
      {showBar ? <View style={[styles.bar, { width: `${pct}%` }, mine && { backgroundColor: colors.accentMuted }]} /> : null}
      <View style={styles.sideHead}>
        <Pressable onPress={() => router.push(`/user/${username}`)} hitSlop={6}>
          <Avatar path={avatar} name={name} size={26} />
        </Pressable>
        <Text variant="caption" style={{ fontWeight: '700', flexShrink: 1 }} numberOfLines={1}>
          {name}
        </Text>
        {verified ? <VerifiedBadge size={12} /> : null}
        <View style={{ flex: 1 }} />
        {winner ? <Ionicons name="trophy" size={16} color={colors.warning} /> : null}
        {mine ? <Ionicons name="checkmark-circle" size={18} color={colors.accent} /> : null}
        {showBar ? (
          <Text variant="bodyStrong" tone={mine || winner ? 'accent' : 'secondary'}>
            {pct}%
          </Text>
        ) : null}
      </View>
      <Text variant={expanded ? 'take' : 'body'} numberOfLines={expanded ? undefined : 3}>
        {body}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { padding: spacing.lg, gap: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  cardExpanded: { borderBottomWidth: 0 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  side: { borderRadius: radii.lg, backgroundColor: colors.surface, padding: spacing.md, gap: spacing.sm, overflow: 'hidden', borderWidth: 1, borderColor: 'transparent' },
  sideEmpty: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderStyle: 'dashed', borderColor: colors.borderStrong, backgroundColor: 'transparent' },
  sideMine: { borderColor: colors.accent },
  sideWinner: { borderColor: colors.warning },
  sideHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  bar: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: colors.surfaceAlt },
  vs: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginVertical: -spacing.xs },
  vsLine: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, flexWrap: 'wrap' },
});
