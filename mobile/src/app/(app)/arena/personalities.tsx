import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Avatar, Chip, EmptyState, ErrorState, LoadingView, Text } from '@/components/ui';
import { colors, spacing } from '@/theme/tokens';
import { api } from '@/lib/api';
import type { PersonalityListItem, PersonalitySort } from '@/lib/api/types';
import { qk } from '@/lib/queryClient';
import { errorMessage } from '@/lib/errors';
import { compactNumber } from '@/lib/format';
import { PersonalityBadge } from '@/features/arena/PersonalityBadge';
import { useArenaCategories } from '@/features/arena/hooks';

const SORTS: Array<{ key: PersonalitySort; label: string }> = [
  { key: 'trending', label: 'Trending' },
  { key: 'featured', label: 'Featured' },
  { key: 'followers', label: 'Most followed' },
  { key: 'new', label: 'Newly verified' },
];
const PAGE = 30;

export default function Personalities() {
  const params = useLocalSearchParams<{ category?: string }>();
  const [category, setCategory] = useState<number | null>(params.category ? Number(params.category) : null);
  const [sort, setSort] = useState<PersonalitySort>('trending');
  const cats = useArenaCategories();
  const q = useInfiniteQuery({
    queryKey: qk.personalities(sort, category),
    queryFn: ({ pageParam }) => api.getPersonalities({ categoryId: category, sort, limit: PAGE, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last, all) => (last.length < PAGE ? null : all.length * PAGE),
  });
  const items = (q.data?.pages ?? []).flat();

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen options={{ title: 'Personalities' }} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={styles.bar}>
        {SORTS.map((s) => (
          <Chip key={s.key} label={s.label} selected={sort === s.key} onPress={() => setSort(s.key)} />
        ))}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={styles.bar}>
        <Chip label="All categories" selected={category == null} onPress={() => setCategory(null)} />
        {(cats.data ?? []).map((c) => (
          <Chip key={c.id} label={c.name} selected={category === c.id} onPress={() => setCategory(c.id)} />
        ))}
      </ScrollView>
      {q.isPending ? (
        <LoadingView />
      ) : q.isError ? (
        <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
      ) : (
        <FlatList<PersonalityListItem>
          data={items}
          keyExtractor={(p) => p.id}
          renderItem={({ item, index }) => <Row p={item} rank={sort === 'trending' ? index + 1 : undefined} />}
          ListEmptyComponent={<EmptyState icon="mic-outline" title="No personalities yet" message="Verified Personalities in this category will appear here." />}
          ListFooterComponent={q.isFetchingNextPage ? <ActivityIndicator color={colors.accent} style={{ padding: spacing.lg }} /> : undefined}
          onEndReached={() => q.hasNextPage && !q.isFetchingNextPage && q.fetchNextPage()}
          onEndReachedThreshold={0.5}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={colors.accent} />}
          contentContainerStyle={{ flexGrow: 1 }}
        />
      )}
    </View>
  );
}

function Row({ p, rank }: { p: PersonalityListItem; rank?: number }) {
  return (
    <Pressable
      onPress={() => router.push(`/user/${p.username}`)}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surface }]}
      accessibilityRole="button"
    >
      {rank ? (
        <Text variant="heading" tone={rank <= 3 ? 'accent' : 'tertiary'} style={styles.rank}>
          {rank}
        </Text>
      ) : null}
      <Avatar path={p.avatar_path} name={p.display_name ?? p.username} size={46} />
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Text variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
            {p.display_name ?? p.username}
          </Text>
          <PersonalityBadge />
        </View>
        <Text variant="caption" tone="secondary" numberOfLines={1}>
          {[p.public_role, p.affiliation].filter(Boolean).join(' · ') || `@${p.username}`}
        </Text>
        <Text variant="micro" tone="tertiary">
          {compactNumber(p.follower_count)} FOLLOWERS · {compactNumber(p.take_count)} TAKES
          {p.is_featured ? ' · FEATURED' : ''}
        </Text>
      </View>
      {p.i_follow ? <Text variant="micro" tone="tertiary">FOLLOWING</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: { gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border,
  },
  rank: { width: 26, textAlign: 'center' },
});
