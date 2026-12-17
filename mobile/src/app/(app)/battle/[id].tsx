import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Platform, Pressable, RefreshControl, StyleSheet, type TextInputInstance, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Ionicons } from '@expo/vector-icons';
import { Button, Chip, EmptyState, ErrorState, LoadingView, Text, TextField } from '@/components/ui';
import { colors, radii, spacing } from '@/theme/tokens';
import { api, nextCursor } from '@/lib/api';
import type { BattleCard, CommentCard, Cursor } from '@/lib/api/types';
import { qk } from '@/lib/queryClient';
import { errorMessage } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { track } from '@/lib/analytics';
import { compactNumber } from '@/lib/format';
import { BattleCardView } from '@/features/battles/BattleCardView';
import { CommentItem } from '@/features/comments/CommentItem';
import { CommentComposer } from '@/features/comments/CommentComposer';
import { ReportSheet } from '@/features/safety/ReportSheet';
import { joinBattleSchema } from '@/features/auth/schemas';

type Sort = 'top' | 'newest';

export default function BattleDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [sort, setSort] = useState<Sort>('top');
  const [replyTo, setReplyTo] = useState<CommentCard | null>(null);
  const [reporting, setReporting] = useState(false);
  const inputRef = useRef<TextInputInstance>(null);

  const battle = useQuery({ queryKey: qk.battle(id), queryFn: () => api.getBattle(id) });
  const comments = useInfiniteQuery({
    queryKey: qk.battleComments(id, sort),
    queryFn: ({ pageParam }) => api.getBattleComments(id, sort, pageParam),
    initialPageParam: null as Cursor,
    getNextPageParam: (last) => nextCursor(last),
    enabled: !!battle.data,
  });
  const items = useMemo(() => {
    const seen = new Set<string>();
    return (comments.data?.pages ?? []).flat().filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true)));
  }, [comments.data]);

  const onReply = useCallback((c: CommentCard) => {
    setReplyTo(c);
    inputRef.current?.focus();
  }, []);

  if (battle.isPending) return <LoadingView />;
  if (battle.isError) return <ErrorState message={errorMessage(battle.error)} onRetry={() => battle.refetch()} />;
  if (!battle.data) {
    return <EmptyState icon="eye-off-outline" title="This battle isn't available" message="It may have been removed." actionLabel="Go back" onAction={() => router.back()} />;
  }
  const b = battle.data;

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 100 : 0}>
      <Stack.Screen
        options={{
          title: 'Battle',
          headerRight: b.my_side
            ? undefined
            : () => (
                <Pressable onPress={() => setReporting(true)} hitSlop={10} accessibilityLabel="Report battle">
                  <Ionicons name="flag-outline" size={20} color={colors.textSecondary} />
                </Pressable>
              ),
        }}
      />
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
            <BattleCardView battle={b} expanded />
            {b.can_join ? <JoinForm battle={b} /> : null}
            <View style={styles.commentsHeader}>
              <Text variant="heading">Comments {b.comment_count > 0 ? `· ${compactNumber(b.comment_count)}` : ''}</Text>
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
            <EmptyState icon="chatbubbles-outline" title="No comments yet" message="Pick a side and say why." />
          )
        }
        ListFooterComponent={comments.isFetchingNextPage ? <ActivityIndicator color={colors.accent} style={{ padding: spacing.lg }} /> : <View style={{ height: spacing.xl }} />}
        onEndReached={() => comments.hasNextPage && !comments.isFetchingNextPage && comments.fetchNextPage()}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl
            refreshing={battle.isRefetching}
            onRefresh={() => {
              void battle.refetch();
              void comments.refetch();
            }}
            tintColor={colors.accent}
          />
        }
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      />
      {b.status !== 'open' ? (
        <CommentComposer ref={inputRef} battleId={b.id} replyTo={replyTo} onClearReply={() => setReplyTo(null)} />
      ) : null}
      <ReportSheet visible={reporting} onClose={() => setReporting(false)} target="battle" targetId={b.id} />
    </KeyboardAvoidingView>
  );
}

function JoinForm({ battle }: { battle: BattleCard }) {
  const qc = useQueryClient();
  const { control, handleSubmit, formState } = useForm<{ body: string }>({ resolver: zodResolver(joinBattleSchema), defaultValues: { body: '' } });
  const onSubmit = handleSubmit(async ({ body }) => {
    try {
      await api.joinBattle(battle.id, body.trim());
      haptics.success();
      track('battle_joined', {});
      await Promise.all([qc.invalidateQueries({ queryKey: qk.battle(battle.id) }), qc.invalidateQueries({ queryKey: ['battles'] })]);
    } catch (e) {
      haptics.error();
      Alert.alert("Couldn't join", errorMessage(e));
    }
  });
  return (
    <View style={styles.join}>
      <Text variant="heading">Take the other side</Text>
      <Text tone="secondary">
        Voting opens for {battle.voting_hours >= 48 ? `${Math.round(battle.voting_hours / 24)} days` : `${battle.voting_hours} hours`} as soon as you join.
      </Text>
      <Controller
        control={control}
        name="body"
        render={({ field, fieldState }) => (
          <TextField placeholder="Your counterargument" value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} multiline maxLength={500} />
        )}
      />
      <Button label="Join battle" loading={formState.isSubmitting} onPress={() => void onSubmit()} />
    </View>
  );
}

const styles = StyleSheet.create({
  join: { marginHorizontal: spacing.lg, marginBottom: spacing.lg, padding: spacing.lg, gap: spacing.md, borderRadius: radii.lg, backgroundColor: colors.surface },
  commentsHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: spacing.lg, paddingVertical: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border,
  },
});
