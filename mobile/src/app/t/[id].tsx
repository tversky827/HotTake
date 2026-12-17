import { useEffect } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Button, EmptyState, ErrorState, LoadingView, Screen, Text, Wordmark } from '@/components/ui';
import { colors, hitSlop, radii, spacing } from '@/theme/tokens';
import { api } from '@/lib/api';
import { qk } from '@/lib/queryClient';
import { errorMessage } from '@/lib/errors';
import { compactNumber, formatRating } from '@/lib/format';
import { useAuthStore } from '@/features/auth/authStore';
import { useMe } from '@/features/auth/useMe';
import { PostCard } from '@/features/posts/PostCard';
import { CommentItem } from '@/features/comments/CommentItem';
import { GUEST_REASONS, SignInPrompt, goToAuth } from '@/features/guest/SignInPrompt';
import { useGuestStore } from '@/features/guest/guestStore';

/**
 * Landing screen for a shared take link (https://<domain>/t/<id>).
 * Signed-in users are forwarded to the normal post screen. Signed-out
 * visitors get a read-only view; anything beyond reading asks them to sign in.
 */
export default function SharedTake() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const signedIn = useAuthStore((s) => !!s.session);
  const onboarded = !!useMe().data?.username;
  const setReturnTo = useGuestStore((s) => s.setReturnTo);

  useEffect(() => {
    // If they sign up (or finish onboarding) first, bring them back to this take afterwards.
    if (id && !(signedIn && onboarded)) setReturnTo(`/post/${id}`);
  }, [signedIn, onboarded, id, setReturnTo]);

  if (signedIn && onboarded) return <Redirect href={{ pathname: '/post/[id]', params: { id } }} />;
  if (signedIn) return <Redirect href="/" />;
  return <GuestTake id={id} />;
}

function GuestTake({ id }: { id: string }) {
  const insets = useSafeAreaInsets();
  const showPrompt = useGuestStore((s) => s.showPrompt);
  const post = useQuery({ queryKey: qk.post(id), queryFn: () => api.getPost(id) });
  const challenges = useQuery({ queryKey: qk.challenges(id), queryFn: () => api.getChallenges(id, null), enabled: !!post.data });
  // One page of top comments is the preview; the rest is behind sign-in.
  const comments = useQuery({ queryKey: [...qk.comments(id, 'top'), 'guest'], queryFn: () => api.getComments(id, 'top', null), enabled: !!post.data });

  const leave = () => router.replace('/');

  let content: React.ReactNode;
  if (post.isPending) content = <LoadingView />;
  else if (post.isError) content = <ErrorState message={errorMessage(post.error)} onRetry={() => post.refetch()} />;
  else if (!post.data) {
    content = <EmptyState icon="eye-off-outline" title="This take isn't available" message="It may have been deleted or removed for breaking the rules." actionLabel="Explore Hot Take" onAction={leave} />;
  } else {
    const p = post.data;
    const list = comments.data ?? [];
    content = (
      <FlatList
        data={list}
        keyExtractor={(c) => c.id}
        renderItem={({ item }) => (
          <View style={{ paddingHorizontal: spacing.lg }}>
            <CommentItem comment={item} onReply={() => showPrompt(GUEST_REASONS.comment)} />
          </View>
        )}
        ListHeaderComponent={
          <View>
            <PostCard post={p} expanded />
            {(challenges.data ?? []).length > 0 ? (
              <View style={styles.section}>
                <Text variant="heading" style={{ paddingHorizontal: spacing.lg }}>
                  Challenges · {challenges.data!.length}
                </Text>
                {challenges.data!.slice(0, 3).map((c) => (
                  <Pressable key={c.id} style={styles.challenge} onPress={() => showPrompt(GUEST_REASONS.navigate)} accessibilityRole="button">
                    <Text variant="bodyStrong" numberOfLines={3}>
                      {c.body}
                    </Text>
                    <Text variant="caption" tone="accent" style={{ fontWeight: '800' }}>
                      {c.rating_count ? formatRating(c.avg_rating) : 'New'}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            <View style={styles.section}>
              <Text variant="heading" style={{ paddingHorizontal: spacing.lg }}>
                Debate {p.comment_count > 0 ? `· ${compactNumber(p.comment_count)}` : ''}
              </Text>
            </View>
          </View>
        }
        ListEmptyComponent={
          comments.isPending ? (
            <ActivityIndicator color={colors.accent} style={{ padding: spacing.xl }} />
          ) : comments.isError ? (
            <ErrorState message={errorMessage(comments.error)} onRetry={() => comments.refetch()} />
          ) : (
            <Text tone="tertiary" style={{ padding: spacing.lg }}>
              No comments yet. Sign up to start the argument.
            </Text>
          )
        }
        ListFooterComponent={
          p.comment_count > list.length ? (
            <Pressable onPress={() => showPrompt(GUEST_REASONS.comment)} style={{ padding: spacing.lg }}>
              <Text tone="accent" style={{ fontWeight: '700' }}>
                Sign up to see the whole debate
              </Text>
            </Pressable>
          ) : (
            <View style={{ height: spacing.xl }} />
          )
        }
      />
    );
  }

  return (
    <Screen edges={['top']} padded={false}>
      <View style={styles.header}>
        <Wordmark size={24} />
        <Pressable onPress={leave} hitSlop={hitSlop} accessibilityLabel="Close">
          <Ionicons name="close" size={24} color={colors.text} />
        </Pressable>
      </View>
      <View style={{ flex: 1 }}>{content}</View>
      <View style={[styles.cta, { paddingBottom: insets.bottom + spacing.md }]}>
        <Text variant="caption" tone="secondary" style={{ textAlign: 'center' }}>
          Rate it, argue about it, or post your own.
        </Text>
        <Button label="Sign up — it's free" onPress={() => goToAuth('/sign-up')} />
        <Button label="Log in" variant="ghost" size="md" onPress={() => goToAuth('/sign-in')} />
      </View>
      <SignInPrompt />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  section: { paddingTop: spacing.lg, paddingBottom: spacing.sm, gap: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  challenge: { marginHorizontal: spacing.lg, padding: spacing.md, borderRadius: radii.lg, backgroundColor: colors.surface, gap: spacing.sm, borderLeftWidth: 3, borderLeftColor: colors.accent },
  cta: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, backgroundColor: colors.bg },
});
