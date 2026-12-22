import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { Chip, EmptyState, ErrorState, LoadingView } from '@/components/ui';
import { colors, spacing } from '@/theme/tokens';
import { api, PAGE_SIZE } from '@/lib/api';
import type { ArenaDebate, DebateFilter } from '@/lib/api/types';
import { qk } from '@/lib/queryClient';
import { errorMessage } from '@/lib/errors';
import { DebateCard } from '@/features/arena/DebateCard';
import { useMyPersonalityStatus } from '@/features/arena/hooks';

const FILTERS: Array<{ key: DebateFilter; label: string; empty: string; personalityOnly?: boolean }> = [
  { key: 'active', label: 'Live', empty: 'No debates are live right now.' },
  { key: 'closed', label: 'Verdicts', empty: 'Finished debates and their verdicts show up here.' },
  { key: 'invites', label: 'Invitations', empty: 'No pending invitations.', personalityOnly: true },
  { key: 'mine', label: 'Mine', empty: "You haven't debated yet.", personalityOnly: true },
];

export default function Debates() {
  const status = useMyPersonalityStatus();
  const isPersonality = !!status.data?.is_personality;
  const [filter, setFilter] = useState<DebateFilter>('active');
  const q = useInfiniteQuery({
    queryKey: qk.debates(filter, null),
    queryFn: ({ pageParam }) => api.getDebates(filter, { before: pageParam }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => (last.length < PAGE_SIZE ? null : last[last.length - 1].updated_at),
  });
  const items = useMemo(() => {
    const seen = new Set<string>();
    return (q.data?.pages ?? []).flat().filter((d) => (seen.has(d.id) ? false : (seen.add(d.id), true)));
  }, [q.data]);
  const current = FILTERS.find((f) => f.key === filter)!;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen
        options={{
          title: 'Debates',
          headerRight: isPersonality
            ? () => (
                <Pressable onPress={() => router.push('/arena/debate/new')} hitSlop={10} accessibilityLabel="Start a debate">
                  <Ionicons name="add-circle" size={28} color={colors.accent} />
                </Pressable>
              )
            : undefined,
        }}
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={styles.filters}>
        {FILTERS.filter((f) => !f.personalityOnly || isPersonality).map((f) => (
          <Chip key={f.key} label={f.label} selected={filter === f.key} onPress={() => setFilter(f.key)} />
        ))}
      </ScrollView>
      {q.isPending ? (
        <LoadingView />
      ) : q.isError ? (
        <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
      ) : (
        <FlatList<ArenaDebate>
          data={items}
          keyExtractor={(d) => d.id}
          renderItem={({ item }) => <DebateCard debate={item} />}
          ListEmptyComponent={<EmptyState icon="mic-outline" title="Nothing here" message={current.empty} />}
          ListFooterComponent={q.isFetchingNextPage ? <ActivityIndicator color={colors.accent} style={{ padding: spacing.lg }} /> : undefined}
          onEndReached={() => q.hasNextPage && !q.isFetchingNextPage && q.fetchNextPage()}
          onEndReachedThreshold={0.5}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={colors.accent} />}
          contentContainerStyle={{ paddingTop: spacing.sm, flexGrow: 1 }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  filters: { gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
});
