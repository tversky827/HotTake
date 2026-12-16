import { useCallback, useMemo, useRef } from 'react';
import { FlatList, RefreshControl, StyleSheet, View, type ListRenderItem } from 'react-native';
import { useInfiniteQuery, type QueryKey } from '@tanstack/react-query';
import { useScrollToTop } from 'expo-router';
import { ActivityIndicator } from 'react-native';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui';
import { colors, spacing } from '@/theme/tokens';
import type { Cursor, PostCard as Post } from '@/lib/api/types';
import { nextCursor } from '@/lib/api';
import { errorMessage } from '@/lib/errors';
import { track } from '@/lib/analytics';
import { PostCard } from './PostCard';

type Props = {
  queryKey: QueryKey;
  fetchPage: (cursor: Cursor) => Promise<Post[]>;
  empty: { title: string; message?: string; actionLabel?: string; onAction?: () => void };
  header?: React.ReactElement;
  enabled?: boolean;
  /** Analytics label for scroll depth events */
  source?: string;
};

/**
 * Virtualized, infinitely-paginated list of takes with pull-to-refresh,
 * skeletons, empty/error states and id de-duplication across pages.
 */
export function PostList({ queryKey, fetchPage, empty, header, enabled = true, source }: Props) {
  const listRef = useRef<FlatList<Post>>(null);
  useScrollToTop(listRef);
  const maxPage = useRef(0);

  const q = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => fetchPage(pageParam),
    initialPageParam: null as Cursor,
    getNextPageParam: (last) => nextCursor(last),
    enabled,
  });

  // Live engagement can shift a post between pages; never render it twice.
  const items = useMemo(() => {
    const seen = new Set<string>();
    const out: Post[] = [];
    for (const page of q.data?.pages ?? []) for (const p of page) if (!seen.has(p.id)) (seen.add(p.id), out.push(p));
    return out;
  }, [q.data]);

  const renderItem: ListRenderItem<Post> = useCallback(({ item }) => <PostCard post={item} />, []);

  const onEndReached = () => {
    if (q.hasNextPage && !q.isFetchingNextPage) {
      void q.fetchNextPage();
      const pages = (q.data?.pages.length ?? 0) + 1;
      if (source && pages > maxPage.current) {
        maxPage.current = pages;
        track('feed_scrolled', { source, page: pages });
      }
    }
  };

  if (q.isPending && enabled) {
    return (
      <View>
        {header}
        <FeedSkeleton />
      </View>
    );
  }

  return (
    <FlatList
      ref={listRef}
      data={items}
      keyExtractor={(p) => p.id}
      renderItem={renderItem}
      ListHeaderComponent={header}
      ListEmptyComponent={
        q.isError ? <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} /> : <EmptyState {...empty} />
      }
      ListFooterComponent={q.isFetchingNextPage ? <ActivityIndicator style={{ padding: spacing.xl }} color={colors.accent} /> : <View style={{ height: spacing.huge }} />}
      onEndReached={onEndReached}
      onEndReachedThreshold={0.6}
      refreshControl={<RefreshControl refreshing={q.isRefetching && !q.isFetchingNextPage} onRefresh={() => void q.refetch()} tintColor={colors.accent} />}
      contentContainerStyle={items.length === 0 ? styles.emptyContainer : undefined}
      initialNumToRender={6}
      maxToRenderPerBatch={8}
      windowSize={11}
      removeClippedSubviews
      keyboardDismissMode="on-drag"
    />
  );
}

export function FeedSkeleton() {
  return (
    <View>
      {[0, 1, 2].map((i) => (
        <View key={i} style={styles.skel}>
          <View style={{ flexDirection: 'row', gap: spacing.md, alignItems: 'center' }}>
            <Skeleton width={34} height={34} radius={17} />
            <View style={{ gap: 6 }}>
              <Skeleton width={120} height={12} />
              <Skeleton width={80} height={10} />
            </View>
          </View>
          <Skeleton width="95%" height={18} />
          <Skeleton width="70%" height={18} />
          <Skeleton width="100%" height={38} radius={10} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  emptyContainer: { flexGrow: 1 },
  skel: { padding: spacing.lg, gap: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
});
