import { forwardRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, TextInput, View, type TextInputInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '@/components/ui';
import { colors, radii, spacing } from '@/theme/tokens';
import type { CommentCard } from '@/lib/api/types';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { track } from '@/lib/analytics';
import { updatePostEverywhere } from '@/features/posts/postCache';

/** Exactly one of postId / battleId. */
type Props = { postId?: string; battleId?: string; replyTo: CommentCard | null; onClearReply: () => void; anonymousOp?: boolean };

export const CommentComposer = forwardRef<TextInputInstance, Props>(function CommentComposer({ postId, battleId, replyTo, onClearReply, anonymousOp = false }, ref) {
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      await api.createComment({ body, postId: postId ?? null, battleId: battleId ?? null, parentId: replyTo?.id ?? null });
      haptics.success();
      track('comment_created', { reply: !!replyTo });
      setText('');
      onClearReply();
      if (postId) {
        updatePostEverywhere(qc, postId, (p) => ({ ...p, comment_count: p.comment_count + 1 }));
        await qc.invalidateQueries({ queryKey: ['comments', postId] });
      } else if (battleId) {
        await qc.invalidateQueries({ queryKey: ['battleComments', battleId] });
        await qc.invalidateQueries({ queryKey: ['battle', battleId] });
      }
      if (replyTo) await qc.invalidateQueries({ queryKey: ['replies', replyTo.parent_id ?? replyTo.id] });
    } catch (e) {
      haptics.error();
      Alert.alert("Couldn't post comment", errorMessage(e));
    } finally {
      setSending(false);
    }
  };

  const replyName = replyTo ? (replyTo.is_anonymous ? 'Anonymous' : `@${replyTo.author_username}`) : null;

  return (
    <View style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]}>
      {replyTo ? (
        <View style={styles.replyBar}>
          <Text variant="caption" tone="secondary">
            Replying to {replyName}
          </Text>
          <Pressable onPress={onClearReply} accessibilityLabel="Cancel reply">
            <Ionicons name="close" size={16} color={colors.textSecondary} />
          </Pressable>
        </View>
      ) : anonymousOp ? (
        <Text variant="caption" tone="tertiary" style={{ marginBottom: spacing.xs }}>
          Your comments here appear as “Anonymous (OP)”.
        </Text>
      ) : null}
      <View style={styles.row}>
        <TextInput
          ref={ref}
          value={text}
          onChangeText={setText}
          placeholder={replyTo ? 'Write a reply…' : 'Add to the debate…'}
          placeholderTextColor={colors.textTertiary}
          selectionColor={colors.accent}
          keyboardAppearance="dark"
          multiline
          maxLength={1000}
          style={styles.input}
          accessibilityLabel="Comment"
          testID="comment-input"
        />
        <Pressable testID="comment-send" onPress={send} disabled={!text.trim() || sending} accessibilityLabel="Send comment" style={[styles.send, (!text.trim() || sending) && { opacity: 0.4 }]}>
          <Ionicons name="arrow-up" size={20} color={colors.onAccent} />
        </Pressable>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, paddingHorizontal: spacing.md, paddingTop: spacing.sm, backgroundColor: colors.bg },
  replyBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  input: {
    flex: 1, color: colors.text, fontSize: 15, maxHeight: 120, minHeight: 40,
    backgroundColor: colors.surfaceAlt, borderRadius: radii.lg, paddingHorizontal: spacing.md, paddingTop: 10, paddingBottom: 10,
  },
  send: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
});
