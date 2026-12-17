import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { Chip, EmptyState, ErrorState, LoadingView } from '@/components/ui';
import { colors, spacing } from '@/theme/tokens';
import { api, PAGE_SIZE } from '@/lib/api';
import type { BattleCard, BattleFilter } from '@/lib/api/types';
import { qk } from '@/lib/queryClient';
import { errorMessage } from '@/lib/errors';
import { BattleCardView } from '@/features/battles/BattleCardView';

const FILTERS: Array<{ key: BattleFilter; label: string; empty: string }> = [
  { key: 'voting', label: 'Live', empty: 'No battles are being voted on right now.' },
  { key: 'open', label: 'Need an opponent', empty: 'No open seats. Start a battle and someone will take you on.' },
  { key: 'closed', label: 'Results', empty: 'Finished battles show up here.' },
  { key: 'mine', label: 'Mine', empty: "You haven't been in a battle yet." },
];

export default function Battles() {
  const [filter, setFilter] = useState<BattleFilter>('voting');
  const q = useInfiniteQuery({
    queryKey: qk.battles(filter),
    queryFn: ({ pageParam }) => api.getBattles(filter, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => (last.length < PAGE_SIZE ? null : last[last.length - 1].created_at),
  });
  const items = useMemo(() => {
    const seen = new Set<string>();
    return (q.data?.pages ?? []).flat().filter((b) => (seen.has(b.id) ? false : (seen.add(b.id), true)));
  }, [q.data]);
  const current = FILTERS.find((f) => f.key === filter)!;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen
        options={{
          title: 'Battles',
          headerRight: () => (
            <Pressable onPress={() => router.push('/battles/new')} hitSlop={10} accessibilityLabel="Start a battle">
              <Ionicons name="add-circle" size={28} color={colors.accent} />
            </Pressable>
          ),
        }}
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={styles.filters}>
        {FILTERS.map((f) => (
          <Chip key={f.key} label={f.label} selected={filter === f.key} onPress={() => setFilter(f.key)} />
        ))}
      </ScrollView>
      {q.isPending ? (
        <LoadingView />
      ) : q.isError ? (
        <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
      ) : (
        <FlatList<BattleCard>
          data={items}
          keyExtractor={(b) => b.id}
          renderItem={({ item }) => <BattleCardView battle={item} />}
          ListEmptyComponent={
            <EmptyState icon="flash-outline" title="Nothing here" message={current.empty} actionLabel="Start a battle" onAction={() => router.push('/battles/new')} />
          }
          ListFooterComponent={q.isFetchingNextPage ? <ActivityIndicator color={colors.accent} style={{ padding: spacing.lg }} /> : undefined}
          onEndReached={() => q.hasNextPage && !q.isFetchingNextPage && q.fetchNextPage()}
          onEndReachedThreshold={0.5}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={colors.accent} />}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  filters: { gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
});
