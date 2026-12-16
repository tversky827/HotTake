import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, type TextInputInstance, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { Chip, EmptyState, ErrorState, LoadingView, Text } from '@/components/ui';
import { colors, radii, spacing } from '@/theme/tokens';
import { api, nextCursor } from '@/lib/api';
import type { CommentCard, Cursor, PostCard as Post } from '@/lib/api/types';
import { qk } from '@/lib/queryClient';
import { errorMessage } from '@/lib/errors';
import { formatRating, compactNumber } from '@/lib/format';
import { PostCard } from '@/features/posts/PostCard';
import { CommentItem } from '@/features/comments/CommentItem';
import { CommentComposer } from '@/features/comments/CommentComposer';

type Sort = 'top' | 'newest';

/** A take, its challenges, and the debate underneath. */
export default function PostDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [sort, setSort] = useState<Sort>('top');
  const [replyTo, setReplyTo] = useState<CommentCard | null>(null);
  const inputRef = useRef<TextInputInstance>(null);

  const post = useQuery({ queryKey: qk.post(id), queryFn: () => api.getPost(id) });
  const challenges = useQuery({ queryKey: qk.challenges(id), queryFn: () => api.getChallenges(id, null), enabled: !!post.data });
  const comments = useInfiniteQuery({
    queryKey: qk.comments(id, sort),
    queryFn: ({ pageParam }) => api.getComments(id, sort, pageParam),
    initialPageParam: null as Cursor,
    getNextPageParam: (last) => nextCursor(last),
    enabled: !!post.data,
  });

  const items = useMemo(() => {
    const seen = new Set<string>();
    return (comments.data?.pages ?? []).flat().filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true)));
  }, [comments.data]);

  const onReply = useCallback((c: CommentCard) => {
    setReplyTo(c);
    inputRef.current?.focus();
  }, []);

  if (post.isPending) return <LoadingView />;
  if (post.isError) return <ErrorState message={errorMessage(post.error)} onRetry={() => post.refetch()} />;
  if (!post.data) {
    return <EmptyState icon="eye-off-outline" title="This take isn't available" message="It may have been deleted or removed for breaking the rules." actionLabel="Go back" onAction={() => router.back()} />;
  }
  const p = post.data;

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 100 : 0}>
      <Stack.Screen options={{ title: p.kind === 'challenge' ? 'Challenge' : 'Take' }} />
      <FlatList
        data={items}
        keyExtractor={(c) => c.id}
        renderItem={({ item }) => (
          <View style={{ paddingHorizontal: spacing.lg }}>
            <CommentItem comment={item} onReply={onReply} />
          </View>
        )}
        ListHeaderComponent={
          <View>
            <PostCard post={p} expanded />
            <ChallengesStrip post={p} items={challenges.data ?? []} />
            <View style={styles.commentsHeader}>
              <Text variant="heading">Debate {p.comment_count > 0 ? `· ${compactNumber(p.comment_count)}` : ''}</Text>
              <View style={{ flexDirection: 'row', gap: spacing.xs }}>
                <Chip label="Top" selected={sort === 'top'} onPress={() => setSort('top')} />
                <Chip label="Newest" selected={sort === 'newest'} onPress={() => setSort('newest')} />
              </View>
            </View>
          </View>
        }
        ListEmptyComponent={
          comments.isPending ? (
            <ActivityIndicator color={colors.accent} style={{ padding: spacing.xl }} />
          ) : comments.isError ? (
            <ErrorState message={errorMessage(comments.error)} onRetry={() => comments.refetch()} />
          ) : (
            <EmptyState icon="chatbubbles-outline" title="No debate yet" message="Agree? Disagree? Start the argument." />
          )
        }
        ListFooterComponent={comments.isFetchingNextPage ? <ActivityIndicator color={colors.accent} style={{ padding: spacing.lg }} /> : <View style={{ height: spacing.xl }} />}
        onEndReached={() => comments.hasNextPage && !comments.isFetchingNextPage && comments.fetchNextPage()}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl
            refreshing={post.isRefetching}
            onRefresh={() => {
              void post.refetch();
              void comments.refetch();
              void challenges.refetch();
            }}
            tintColor={colors.accent}
          />
        }
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      />
      <CommentComposer ref={inputRef} postId={p.id} replyTo={replyTo} onClearReply={() => setReplyTo(null)} anonymousOp={p.is_anonymous && p.is_mine} />
    </KeyboardAvoidingView>
  );
}

/** Horizontal strip of the strongest counterarguments, plus a CTA to add one. */
function ChallengesStrip({ post, items }: { post: Post; items: Post[] }) {
  if (post.kind === 'challenge' && items.length === 0) return null;
  return (
    <View style={styles.challenges}>
      <View style={styles.challengesHeader}>
        <Text variant="heading">Challenges {items.length ? `· ${items.length}` : ''}</Text>
        {!post.is_mine ? (
          <Pressable onPress={() => router.push({ pathname: '/compose', params: { challenge: post.id } })} style={styles.challengeCta} accessibilityRole="button">
            <Ionicons name="flash" size={14} color={colors.onAccent} />
            <Text variant="caption" tone="onAccent" style={{ fontWeight: '800' }}>
              Challenge
            </Text>
          </Pressable>
        ) : null}
      </View>
      {items.length === 0 ? (
        <Text tone="tertiary" style={{ paddingHorizontal: spacing.lg }}>
          {post.is_mine ? 'Nobody has challenged your take yet.' : 'Think this is wrong? Make the counterargument.'}
        </Text>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm, paddingHorizontal: spacing.lg }}>
          {items.map((c) => (
            <Pressable key={c.id} style={styles.challengeCard} onPress={() => router.push(`/post/${c.id}`)} accessibilityRole="button">
              <Text variant="bodyStrong" numberOfLines={4}>
                {c.body}
              </Text>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 'auto' }}>
                <Text variant="caption" tone="tertiary" numberOfLines={1}>
                  {c.is_anonymous ? 'Anonymous' : `@${c.author_username}`}
                </Text>
                <Text variant="caption" tone="accent" style={{ fontWeight: '800' }}>
                  {c.rating_count ? formatRating(c.avg_rating) : 'New'}
                </Text>
              </View>
            </Pressable>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  challenges: { paddingVertical: spacing.lg, gap: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  challengesHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg },
  challengeCta: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.accent, paddingHorizontal: spacing.md, height: 30, borderRadius: radii.pill },
  challengeCard: { width: 230, minHeight: 130, padding: spacing.md, borderRadius: radii.lg, backgroundColor: colors.surface, gap: spacing.sm, borderLeftWidth: 3, borderLeftColor: colors.accent },
  commentsHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: spacing.lg, paddingVertical: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border,
  },
});
