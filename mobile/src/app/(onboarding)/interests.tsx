import { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { Button, Chip, ErrorState, LoadingView, Screen, Text } from '@/components/ui';
import { colors, spacing } from '@/theme/tokens';
import { useCategories } from '@/features/posts/useCategories';
import { useOnboardingDraft } from '@/features/onboarding/draftStore';
import { api } from '@/lib/api';
import { qk } from '@/lib/queryClient';
import { errorMessage } from '@/lib/errors';
import { legalUrls } from '@/lib/links';
import { track } from '@/lib/analytics';
import { haptics } from '@/lib/haptics';

/** Onboarding step 2: interests (optional) + guidelines acceptance, then into the feed. */
export default function OnboardingInterests() {
  const categories = useCategories();
  const draft = useOnboardingDraft();
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<number[]>([]);
  const [accepted, setAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = (id: number) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const finish = async () => {
    setSubmitting(true);
    setError(null);
    try {
      await api.completeOnboarding({
        username: draft.username,
        displayName: draft.displayName,
        bio: draft.bio || null,
        avatarPath: draft.avatarPath,
        interests: selected,
      });
      track('onboarding_completed', { interests: selected.length, has_avatar: !!draft.avatarPath });
      haptics.success();
      draft.reset();
      // Refreshing "me" flips the AuthGate into the main app.
      await queryClient.invalidateQueries({ queryKey: qk.me });
    } catch (e) {
      setError(errorMessage(e));
      setSubmitting(false);
    }
  };

  return (
    <Screen scroll edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Text variant="micro" tone="accent">
          STEP 2 OF 2
        </Text>
        <Text variant="title">What do you have takes on?</Text>
        <Text tone="secondary">Pick a few to tune your feed. You can skip this.</Text>
      </View>

      {categories.isPending ? (
        <LoadingView />
      ) : categories.isError ? (
        <ErrorState message={errorMessage(categories.error)} onRetry={() => categories.refetch()} />
      ) : (
        <View style={styles.chips}>
          {categories.data.map((c) => (
            <Chip key={c.id} label={c.name} selected={selected.includes(c.id)} onPress={() => toggle(c.id)} />
          ))}
        </View>
      )}

      <View style={{ flex: 1 }} />

      <Pressable
        style={styles.accept}
        testID="onboarding-accept"
        accessibilityRole="checkbox"
        accessibilityState={{ checked: accepted }}
        onPress={() => {
          haptics.tap();
          setAccepted((a) => !a);
        }}
      >
        <Ionicons name={accepted ? 'checkbox' : 'square-outline'} size={24} color={accepted ? colors.accent : colors.textSecondary} />
        <Text tone="secondary" style={{ flex: 1 }}>
          I’m 13 or older and agree to the{' '}
          <Text tone="primary" onPress={() => Linking.openURL(legalUrls.guidelines)}>
            Community Guidelines
          </Text>{' '}
          and{' '}
          <Text tone="primary" onPress={() => Linking.openURL(legalUrls.terms)}>
            Terms
          </Text>
          . No harassment, hate or threats — anonymous or not.
        </Text>
      </Pressable>

      {error ? (
        <Text tone="danger" style={{ marginBottom: spacing.md }}>
          {error}
        </Text>
      ) : null}
      <Button testID="onboarding-finish" label={selected.length ? `Start rating takes` : 'Skip and start'} loading={submitting} disabled={!accepted} onPress={finish} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.sm, paddingTop: spacing.huge * 1.5, marginBottom: spacing.xl },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  accept: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start', marginVertical: spacing.xl },
});
