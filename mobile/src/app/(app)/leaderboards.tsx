import { useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Avatar, Chip, EmptyState, ErrorState, LoadingView, Text, VerifiedBadge } from '@/components/ui';
import { colors, radii, spacing } from '@/theme/tokens';
import { api } from '@/lib/api';
import type { LeaderboardBoard, LeaderboardPeriod, LeaderboardRow } from '@/lib/api/types';
import { qk } from '@/lib/queryClient';
import { errorMessage } from '@/lib/errors';
import { compactNumber, formatRating } from '@/lib/format';
import { track } from '@/lib/analytics';

const BOARDS: Array<{ key: LeaderboardBoard; label: string; blurb: string; unit: (v: number) => string }> = [
  { key: 'takes', label: 'Top Takes', blurb: 'Highest-rated takes with at least 10 ratings.', unit: (v) => formatRating(v) },
  { key: 'debaters', label: 'Debaters', blurb: 'Best-received comments (3+ comments, public only).', unit: (v) => `${v.toFixed(1)} pts` },
  { key: 'battles', label: 'Battle Wins', blurb: 'Most battles won.', unit: (v) => `${v} win${v === 1 ? '' : 's'}` },
  { key: 'active', label: 'Most Active', blurb: 'Most public takes and comments.', unit: (v) => compactNumber(v) },
  { key: 'creators', label: 'Creators', blurb: 'Verified creators by reputation.', unit: (v) => compactNumber(Math.round(v)) },
];

const PERIODS: Array<{ key: LeaderboardPeriod; label: string }> = [
  { key: 'daily', label: 'Today' },
  { key: 'weekly', label: 'This week' },
  { key: 'all', label: 'All time' },
];

export default function Leaderboards() {
  const [board, setBoard] = useState<LeaderboardBoard>('takes');
  const [period, setPeriod] = useState<LeaderboardPeriod>('weekly');
  const q = useQuery({ queryKey: qk.leaderboard(board, period), queryFn: () => api.getLeaderboard(board, period), staleTime: 60_000 });
  const meta = BOARDS.find((b) => b.key === board)!;

  useEffect(() => {
    track('leaderboard_viewed', { board, period });
  }, [board, period]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={styles.chips}>
        {BOARDS.map((b) => (
          <Chip key={b.key} label={b.label} selected={board === b.key} onPress={() => setBoard(b.key)} />
        ))}
      </ScrollView>
      {board !== 'creators' ? (
        <View style={styles.periods}>
          {PERIODS.map((p) => (
            <Pressable key={p.key} onPress={() => setPeriod(p.key)} style={[styles.period, period === p.key && styles.periodOn]} accessibilityRole="button" accessibilityState={{ selected: period === p.key }}>
              <Text variant="caption" tone={period === p.key ? 'primary' : 'tertiary'} style={{ fontWeight: '700' }}>
                {p.label}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <Text variant="caption" tone="tertiary" style={styles.blurb}>
        {meta.blurb}
      </Text>
      {q.isPending ? (
        <LoadingView />
      ) : q.isError ? (
        <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
      ) : (
        <FlatList
          data={q.data}
          keyExtractor={(r) => `${r.rank}-${r.post_id ?? r.user_id}`}
          renderItem={({ item }) => <Row row={item} board={board} unit={meta.unit} />}
          ListEmptyComponent={<EmptyState icon="trophy-outline" title="No one here yet" message="Nobody qualifies for this board in this period." />}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={colors.accent} />}
        />
      )}
    </View>
  );
}

function Row({ row, board, unit }: { row: LeaderboardRow; board: LeaderboardBoard; unit: (v: number) => string }) {
  const rank = Number(row.rank);
  const anonymous = board === 'takes' && !row.username;
  const onPress = () => {
    if (board === 'takes' && row.post_id) router.push(`/post/${row.post_id}`);
    else if (row.username) router.push(`/user/${row.username}`);
  };
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surface }]} accessibilityRole="button">
      <Text variant="heading" tone={rank <= 3 ? 'accent' : 'tertiary'} style={styles.rank}>
        {rank}
      </Text>
      <Avatar anonymous={anonymous} path={row.avatar_path} name={row.display_name ?? row.username} size={36} />
      <View style={{ flex: 1, gap: 2 }}>
        {board === 'takes' && row.label ? (
          <Text variant="bodyStrong" numberOfLines={2}>
            {row.label}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Text variant={board === 'takes' ? 'caption' : 'bodyStrong'} tone={board === 'takes' ? 'tertiary' : 'primary'} numberOfLines={1} style={{ flexShrink: 1 }}>
            {anonymous ? 'Anonymous' : `@${row.username}`}
          </Text>
          {row.is_verified ? <VerifiedBadge size={12} /> : null}
        </View>
      </View>
      <Text variant="bodyStrong" tone="accent">
        {unit(Number(row.value))}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chips: { gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  periods: { flexDirection: 'row', marginHorizontal: spacing.lg, padding: 3, borderRadius: radii.pill, backgroundColor: colors.surface },
  period: { flex: 1, alignItems: 'center', paddingVertical: 6, borderRadius: radii.pill },
  periodOn: { backgroundColor: colors.surfaceAlt },
  blurb: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  rank: { width: 28, textAlign: 'center' },
});
