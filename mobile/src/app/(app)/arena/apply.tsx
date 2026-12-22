import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { Stack } from 'expo-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller } from 'react-hook-form';
import { useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { Button, ErrorState, LoadingView, Text, TextField } from '@/components/ui';
import { colors, radii, spacing } from '@/theme/tokens';
import { api } from '@/lib/api';
import { qk } from '@/lib/queryClient';
import { errorMessage } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { track } from '@/lib/analytics';
import { timeAgo } from '@/lib/format';
import { personalityApplicationSchema, type PersonalityApplicationForm } from '@/features/auth/schemas';
import { PersonalityFields, toLinks } from '@/features/arena/PersonalityFields';
import { useMyPersonalityStatus } from '@/features/arena/hooks';
import { PersonalityBadge } from '@/features/arena/PersonalityBadge';

/**
 * Apply for the Verified Personality designation. Staff review every
 * application by hand; it is never granted automatically.
 */
export default function Apply() {
  const status = useMyPersonalityStatus();
  if (status.isPending) return <LoadingView />;
  if (status.isError) return <ErrorState message={errorMessage(status.error)} onRetry={() => status.refetch()} />;
  const s = status.data;

  if (s?.is_personality) {
    return (
      <Info icon="mic-circle" title="You’re a Verified Personality">
        <PersonalityBadge label />
        <Text tone="secondary">Your takes appear in the Arena, you can start debates, and you can see your analytics.</Text>
      </Info>
    );
  }
  if (s?.application_status === 'pending') return <Pending submittedAt={s.submitted_at} />;
  return <ApplyForm rejectedNote={s?.application_status === 'rejected' ? s.review_note : null} />;
}

function ApplyForm({ rejectedNote }: { rejectedNote: string | null }) {
  const qc = useQueryClient();
  const { control, handleSubmit, formState } = useForm<PersonalityApplicationForm>({
    resolver: zodResolver(personalityApplicationSchema),
    defaultValues: { publicRole: '', affiliation: '', links: [], categoryIds: [], evidence: '' },
  });
  const onSubmit = handleSubmit(async (raw) => {
    const v = personalityApplicationSchema.parse(raw);
    try {
      await api.submitPersonalityApplication({
        publicRole: v.publicRole,
        affiliation: v.affiliation || null,
        links: toLinks(v.links),
        categoryIds: v.categoryIds,
        evidence: v.evidence,
      });
      haptics.success();
      track('personality_applied');
      await qc.invalidateQueries({ queryKey: qk.myPersonalityStatus });
    } catch (e) {
      haptics.error();
      Alert.alert("Couldn't submit", errorMessage(e));
    }
  });

  return (
    <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
      <Stack.Screen options={{ title: 'Become a Verified Personality' }} />
      <PersonalityBadge label />
      <Text tone="secondary">
        For hosts, analysts, journalists, athletes, creators and other public voices. The badge confirms the account
        belongs to the person it names. It doesn’t mean Hot Take endorses your opinions.
      </Text>
      {rejectedNote ? (
        <View style={styles.note}>
          <Text variant="micro" tone="accent">PREVIOUS APPLICATION NOT APPROVED</Text>
          <Text tone="secondary">{rejectedNote}</Text>
        </View>
      ) : null}
      <PersonalityFields control={control} />
      <Controller
        control={control}
        name="evidence"
        render={({ field, fieldState }) => (
          <TextField
            testID="personality-evidence"
            label="How can we confirm it’s you?"
            placeholder="E.g. post a code we send to your verified X account, or email us from your work address."
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={fieldState.error?.message}
            multiline
            maxLength={1000}
            hint="Only staff see this. We may contact you before deciding."
          />
        )}
      />
      <Button testID="personality-submit" label="Submit application" loading={formState.isSubmitting} onPress={() => void onSubmit()} />
      <Text variant="caption" tone="tertiary">
        Impersonating someone is against our rules and gets accounts removed. You can report impersonation from any profile.
      </Text>
    </ScrollView>
  );
}

function Pending({ submittedAt }: { submittedAt: string | null }) {
  const qc = useQueryClient();
  return (
    <Info icon="hourglass-outline" title="Application under review">
      <Text tone="secondary">
        Submitted {submittedAt ? timeAgo(submittedAt) : 'recently'}. We’ll notify you when there’s a decision.
      </Text>
      <Button
        label="Withdraw application"
        variant="secondary"
        size="md"
        fullWidth={false}
        onPress={() =>
          Alert.alert('Withdraw your application?', 'You can apply again later.', [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Withdraw',
              style: 'destructive',
              onPress: () =>
                api
                  .withdrawPersonalityApplication()
                  .then(() => qc.invalidateQueries({ queryKey: qk.myPersonalityStatus }))
                  .catch((e) => Alert.alert("Couldn't withdraw", errorMessage(e))),
            },
          ])
        }
      />
    </Info>
  );
}

function Info({ icon, title, children }: { icon: keyof typeof Ionicons.glyphMap; title: string; children: React.ReactNode }) {
  return (
    <ScrollView contentContainerStyle={[styles.wrap, { alignItems: 'flex-start' }]}>
      <Stack.Screen options={{ title: 'Verified Personality' }} />
      <Ionicons name={icon} size={40} color={colors.text} />
      <Text variant="title">{title}</Text>
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: spacing.lg, gap: spacing.lg },
  note: { padding: spacing.md, gap: spacing.xs, borderRadius: radii.md, backgroundColor: colors.accentMuted },
});
