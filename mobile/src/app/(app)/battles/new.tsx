import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { Button, Chip, Text, TextField } from '@/components/ui';
import { spacing } from '@/theme/tokens';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { track } from '@/lib/analytics';
import { battleSchema, type BattleForm } from '@/features/auth/schemas';

const WINDOWS = [
  { hours: 6, label: '6 hours' },
  { hours: 24, label: '1 day' },
  { hours: 72, label: '3 days' },
] as const;

/** Start a battle: pick a topic, argue side A, optionally call someone out. */
export default function NewBattle() {
  const qc = useQueryClient();
  const { control, handleSubmit, formState } = useForm<BattleForm>({
    resolver: zodResolver(battleSchema),
    defaultValues: { topic: '', body: '', opponent: '', votingHours: 24 },
  });

  const onSubmit = handleSubmit(async (raw) => {
    const v = battleSchema.parse(raw);
    try {
      let invitedUserId: string | null = null;
      if (v.opponent) {
        const profile = await api.getProfile(v.opponent);
        if (!profile) {
          Alert.alert('User not found', `There's no account called @${v.opponent}.`);
          return;
        }
        invitedUserId = profile.id;
      }
      const id = await api.createBattle({ topic: v.topic, body: v.body, invitedUserId, votingHours: v.votingHours });
      haptics.success();
      track('battle_created', { invited: !!invitedUserId, voting_hours: v.votingHours });
      await qc.invalidateQueries({ queryKey: ['battles'] });
      router.replace(`/battle/${id}`);
    } catch (e) {
      haptics.error();
      Alert.alert("Couldn't start the battle", errorMessage(e));
    }
  });

  return (
    <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
      <Stack.Screen options={{ title: 'Start a battle' }} />
      <Text tone="secondary">
        You argue one side. When someone takes the other side, voting opens. The split stays hidden until people vote.
      </Text>
      <Controller
        control={control}
        name="topic"
        render={({ field, fieldState }) => (
          <TextField label="Topic" placeholder="Is a hot dog a sandwich?" value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} maxLength={140} />
        )}
      />
      <Controller
        control={control}
        name="body"
        render={({ field, fieldState }) => (
          <TextField label="Your side" placeholder="Make your case in one take." value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} multiline maxLength={500} />
        )}
      />
      <Controller
        control={control}
        name="opponent"
        render={({ field, fieldState }) => (
          <TextField
            label="Challenge someone (optional)"
            placeholder="@username"
            autoCapitalize="none"
            autoCorrect={false}
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={fieldState.error?.message}
            hint="Leave blank to let anyone take the other side."
          />
        )}
      />
      <View style={{ gap: spacing.sm }}>
        <Text variant="caption" tone="secondary">Voting lasts</Text>
        <Controller
          control={control}
          name="votingHours"
          render={({ field }) => (
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              {WINDOWS.map((w) => (
                <Chip key={w.hours} label={w.label} selected={field.value === w.hours} onPress={() => field.onChange(w.hours)} />
              ))}
            </View>
          )}
        />
      </View>
      <Button label="Start battle" loading={formState.isSubmitting} onPress={() => void onSubmit()} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: spacing.lg, gap: spacing.lg },
});
