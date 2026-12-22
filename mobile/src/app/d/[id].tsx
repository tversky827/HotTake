import { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Button, EmptyState, ErrorState, LoadingView, Screen, Text, Wordmark } from '@/components/ui';
import { colors, hitSlop, spacing } from '@/theme/tokens';
import { api } from '@/lib/api';
import { qk } from '@/lib/queryClient';
import { errorMessage } from '@/lib/errors';
import { useAuthStore } from '@/features/auth/authStore';
import { useMe } from '@/features/auth/useMe';
import { PostCard } from '@/features/posts/PostCard';
import { DebateCard } from '@/features/arena/DebateCard';
import { SignInPrompt, goToAuth } from '@/features/guest/SignInPrompt';
import { useGuestStore } from '@/features/guest/guestStore';

/**
 * Shared debate link (https://<domain>/d/<id>). Signed-in users go to the
 * debate screen; visitors get a read-only view and a sign-up prompt.
 */
export default function SharedDebate() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const signedIn = useAuthStore((s) => !!s.session);
  const onboarded = !!useMe().data?.username;
  const setReturnTo = useGuestStore((s) => s.setReturnTo);

  useEffect(() => {
    if (id && !(signedIn && onboarded)) setReturnTo(`/arena/debate/${id}`);
  }, [signedIn, onboarded, id, setReturnTo]);

  if (signedIn && onboarded) return <Redirect href={{ pathname: '/arena/debate/[id]', params: { id } }} />;
  if (signedIn) return <Redirect href="/" />;
  return <GuestDebate id={id} />;
}

function GuestDebate({ id }: { id: string }) {
  const insets = useSafeAreaInsets();
  const debate = useQuery({ queryKey: qk.debate(id), queryFn: () => api.getDebate(id) });
  const rounds = useQuery({ queryKey: qk.debateRounds(id), queryFn: () => api.getDebateRounds(id), enabled: !!debate.data });
  const leave = () => router.replace('/');

  let content: React.ReactNode;
  if (debate.isPending) content = <LoadingView />;
  else if (debate.isError) content = <ErrorState message={errorMessage(debate.error)} onRetry={() => debate.refetch()} />;
  else if (!debate.data) content = <EmptyState icon="eye-off-outline" title="This debate isn't available" actionLabel="Explore Hot Take" onAction={leave} />;
  else {
    content = (
      <ScrollView contentContainerStyle={{ paddingTop: spacing.sm }}>
        <View pointerEvents="none">
          <DebateCard debate={debate.data} />
        </View>
        {(rounds.data ?? []).map((r) => (
          <PostCard key={r.id} post={r} />
        ))}
      </ScrollView>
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
          Vote on who won, rate every round, join the argument.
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
  cta: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, backgroundColor: colors.bg },
});
