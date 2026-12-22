import { useCallback, useMemo } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, EmptyState, ErrorState, LoadingView, Screen, Text } from '@/components/ui';
import { colors, spacing } from '@/theme/tokens';
import { api } from '@/lib/api';
import type { NotificationItem } from '@/lib/api/types';
import { qk } from '@/lib/queryClient';
import { errorMessage } from '@/lib/errors';
import { timeAgo } from '@/lib/format';

export function describe(n: NotificationItem): { text: string; icon: keyof typeof Ionicons.glyphMap } {
  // actor is null when the action was anonymous — copy must never imply who.
  const who = n.actor_username ? `@${n.actor_username}` : 'Someone';
  switch (n.type) {
    case 'comment': return { text: `${who} commented on your take`, icon: 'chatbubble' };
    case 'reply': return { text: `${who} replied to your comment`, icon: 'return-down-forward' };
    case 'challenge': return { text: `${who} challenged your take`, icon: 'flash' };
    case 'follow': return { text: `${who} followed you`, icon: 'person-add' };
    case 'rating_milestone': return { text: `Your take hit ${n.data.count} ratings (avg ${n.data.avg})`, icon: 'trophy' };
    case 'battle_won': return { text: 'You won a Hot Take Battle!', icon: 'trophy' };
    case 'battle_engagement':
      if (n.data.event === 'invited') return { text: `${who} challenged you to a battle: "${n.data.topic}"`, icon: 'flash' };
      if (n.data.event === 'opponent_joined') return { text: `${who} took the other side of your battle — voting is open`, icon: 'flash' };
      return { text: `Your battle passed ${n.data.votes} votes`, icon: 'flame' };
    case 'moderation': return { text: `Your ${n.data.target_type ?? 'content'} was removed: ${n.data.reason ?? 'Community Guidelines'}`, icon: 'shield' };
    case 'daily_debate': return { text: "Today's Daily Debate is live", icon: 'megaphone' };
    case 'debate_invite':
      if (n.data.declined) return { text: `${who} declined your Arena debate: "${n.data.topic}"`, icon: 'mic-off' };
      return { text: n.actor_username ? `${who} invited you to an Arena debate: "${n.data.topic}"` : `You've been invited to an Arena debate: "${n.data.topic}"`, icon: 'mic' };
    case 'debate_round':
      if (n.data.started) return { text: `Debate is live: "${n.data.topic}"`, icon: 'mic' };
      if (n.data.last) return { text: `Voting is open: "${n.data.topic}"`, icon: 'checkbox' };
      return { text: `${who} posted a ${n.data.round_type ?? 'new'} round: "${n.data.topic}"`, icon: 'mic' };
    case 'debate_result': return { text: `The People's Verdict is in: "${n.data.topic}"`, icon: 'trophy' };
    case 'personality_status':
      if (n.data.revoked) return { text: 'Your Verified Personality designation was removed', icon: 'shield' };
      return n.data.approved
        ? { text: "You're now a Verified Personality. Welcome to the Arena.", icon: 'mic-circle' }
        : { text: 'Your Verified Personality application was not approved', icon: 'mic-off-circle' };
    default: return { text: 'New activity', icon: 'notifications' };
  }
}

export default function Notifications() {
  const qc = useQueryClient();
  const q = useInfiniteQuery({
    queryKey: qk.notifications,
    queryFn: ({ pageParam }) => api.getNotifications(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => (last.length < 30 ? null : last[last.length - 1].created_at),
  });
  const items = useMemo(() => (q.data?.pages ?? []).flat(), [q.data]);

  // Opening the tab marks everything read.
  useFocusEffect(
    useCallback(() => {
      api.markNotificationsRead().then(() => qc.setQueryData(qk.unread, 0)).catch(() => {});
    }, [qc]),
  );

  const open = (n: NotificationItem) => {
    if (n.debate_id) router.push(`/arena/debate/${n.debate_id}`);
    else if (n.type === 'personality_status') router.push('/arena/apply');
    else if (n.type === 'follow' && n.actor_username) router.push(`/user/${n.actor_username}`);
    else if (n.post_id) router.push(`/post/${n.post_id}`);
    else if (n.battle_id) router.push(`/battle/${n.battle_id}`);
    else if (n.type === 'daily_debate') router.push('/debate');
  };

  return (
    <Screen padded={false}>
      <Text variant="title" style={styles.title}>
        Notifications
      </Text>
      {q.isPending ? (
        <LoadingView />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(n) => n.id}
          renderItem={({ item }) => {
            const d = describe(item);
            return (
              <Pressable onPress={() => open(item)} style={[styles.row, !item.read_at && styles.unread]} accessibilityRole="button">
                {item.actor_id ? (
                  <Avatar path={item.actor_avatar_path} name={item.actor_display_name ?? item.actor_username} size={40} />
                ) : (
                  <View style={styles.icon}>
                    <Ionicons name={d.icon} size={18} color={colors.accent} />
                  </View>
                )}
                <View style={{ flex: 1, gap: 2 }}>
                  <Text>
                    {d.text} <Text tone="tertiary">· {timeAgo(item.created_at)}</Text>
                  </Text>
                  {item.post_preview ? (
                    <Text variant="caption" tone="secondary" numberOfLines={2}>
                      {item.post_preview}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            );
          }}
          ListEmptyComponent={
            q.isError ? (
              <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
            ) : (
              <EmptyState icon="notifications-outline" title="No notifications yet" message="Post a take — ratings, comments and challenges show up here." />
            )
          }
          contentContainerStyle={items.length === 0 ? { flexGrow: 1 } : undefined}
          onEndReached={() => q.hasNextPage && !q.isFetchingNextPage && q.fetchNextPage()}
          ListFooterComponent={q.isFetchingNextPage ? <ActivityIndicator color={colors.accent} style={{ padding: spacing.lg }} /> : undefined}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={colors.accent} />}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  row: { flexDirection: 'row', gap: spacing.md, padding: spacing.lg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  unread: { backgroundColor: colors.surface },
  icon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.accentMuted, alignItems: 'center', justifyContent: 'center' },
});
