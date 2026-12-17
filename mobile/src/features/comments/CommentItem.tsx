import { memo, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Badge, Sheet, SheetAction, Text, VerifiedBadge } from '@/components/ui';
import { colors, hitSlop, spacing } from '@/theme/tokens';
import type { CommentCard } from '@/lib/api/types';
import { api } from '@/lib/api';
import { qk } from '@/lib/queryClient';
import { compactNumber, timeAgo } from '@/lib/format';
import { errorMessage } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { ReportSheet } from '@/features/safety/ReportSheet';
import { useRequireAccount } from '@/features/guest/useRequireAccount';
import { GUEST_REASONS } from '@/features/guest/SignInPrompt';

type Props = { comment: CommentCard; onReply: (c: CommentCard) => void; nested?: boolean };

export const CommentItem = memo(function CommentItem({ comment, onReply, nested }: Props) {
  const qc = useQueryClient();
  const [showReplies, setShowReplies] = useState(false);
  const [menu, setMenu] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [liked, setLiked] = useState(comment.liked_by_me);
  const [likes, setLikes] = useState(comment.like_count);

  const { guard } = useRequireAccount();
  const replies = useQuery({ queryKey: qk.replies(comment.id), queryFn: () => api.getReplies(comment.id), enabled: showReplies });

  const like = useMutation({
    mutationFn: () => api.toggleCommentLike(comment.id),
    onMutate: () => {
      haptics.tap();
      setLiked((l) => !l);
      setLikes((n) => n + (liked ? -1 : 1));
    },
    onSuccess: (isLiked) => setLiked(isLiked),
    onError: (e) => {
      setLiked(comment.liked_by_me);
      setLikes(comment.like_count);
      Alert.alert("Couldn't like", errorMessage(e));
    },
  });

  const name = comment.is_deleted
    ? 'Deleted'
    : comment.is_anonymous
      ? comment.is_op ? 'Anonymous (OP)' : 'Anonymous'
      : comment.author_display_name ?? comment.author_username;
  const openAuthor = guard(GUEST_REASONS.navigate, () => !comment.is_anonymous && comment.author_username && router.push(`/user/${comment.author_username}`));

  return (
    <View style={[styles.row, nested && styles.nested]}>
      <Pressable onPress={openAuthor} disabled={comment.is_anonymous || comment.is_deleted}>
        <Avatar anonymous={comment.is_anonymous} path={comment.author_avatar_path} name={name} size={nested ? 26 : 32} />
      </Pressable>
      <View style={{ flex: 1, gap: 4 }}>
        <View style={styles.meta}>
          <Text variant="caption" style={{ fontWeight: '700', flexShrink: 1 }} numberOfLines={1} onPress={openAuthor}>
            {name}
          </Text>
          {comment.author_is_verified ? <VerifiedBadge size={12} /> : null}
          {comment.is_op && !comment.is_anonymous ? <Badge label="OP" tone="accent" /> : null}
          <Text variant="caption" tone="tertiary">
            · {timeAgo(comment.created_at)}
          </Text>
          <View style={{ flex: 1 }} />
          {!comment.is_deleted ? (
            <Pressable onPress={guard(GUEST_REASONS.report, () => setMenu(true))} hitSlop={hitSlop} accessibilityLabel="Comment options">
              <Ionicons name="ellipsis-horizontal" size={16} color={colors.textTertiary} />
            </Pressable>
          ) : null}
        </View>
        <Text tone={comment.is_deleted ? 'tertiary' : 'primary'} style={comment.is_deleted && { fontStyle: 'italic' }}>
          {comment.is_deleted ? 'This comment was deleted.' : comment.body}
        </Text>
        {!comment.is_deleted ? (
          <View style={styles.actions}>
            <Pressable onPress={guard(GUEST_REASONS.like, () => !comment.is_mine && like.mutate())} hitSlop={hitSlop} style={styles.action} accessibilityLabel={liked ? 'Unlike' : 'Like'} disabled={comment.is_mine}>
              <Ionicons name={liked ? 'heart' : 'heart-outline'} size={15} color={liked ? colors.accent : colors.textTertiary} />
              {likes > 0 ? (
                <Text variant="caption" tone="tertiary">
                  {compactNumber(likes)}
                </Text>
              ) : null}
            </Pressable>
            <Pressable onPress={guard(GUEST_REASONS.comment, () => onReply(comment))} hitSlop={hitSlop} accessibilityLabel="Reply">
              <Text variant="caption" tone="tertiary" style={{ fontWeight: '700' }}>
                Reply
              </Text>
            </Pressable>
          </View>
        ) : null}
        {comment.reply_count > 0 && !nested ? (
          <Pressable onPress={() => setShowReplies((s) => !s)} hitSlop={hitSlop}>
            <Text variant="caption" tone="accent" style={{ fontWeight: '700' }}>
              {showReplies ? 'Hide replies' : `View ${comment.reply_count} ${comment.reply_count === 1 ? 'reply' : 'replies'}`}
            </Text>
          </Pressable>
        ) : null}
        {showReplies
          ? (replies.data ?? []).map((r) => <CommentItem key={r.id} comment={r} onReply={onReply} nested />)
          : null}
      </View>

      <Sheet visible={menu} onClose={() => setMenu(false)}>
        {comment.is_mine ? (
          <SheetAction
            label="Delete comment"
            destructive
            onPress={async () => {
              setMenu(false);
              try {
                await api.deleteComment(comment.id);
                await qc.invalidateQueries({ queryKey: ['comments'] });
                await qc.invalidateQueries({ queryKey: ['replies'] });
              } catch (e) {
                Alert.alert("Couldn't delete", errorMessage(e));
              }
            }}
          />
        ) : (
          <SheetAction label="Report comment" destructive onPress={() => { setMenu(false); setReporting(true); }} />
        )}
      </Sheet>
      <ReportSheet visible={reporting} onClose={() => setReporting(false)} target="comment" targetId={comment.id} />
    </View>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md, paddingVertical: spacing.md },
  nested: { paddingVertical: spacing.sm },
  meta: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xl, marginTop: 2 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
