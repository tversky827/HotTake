import { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Button, Chip, ErrorState, LoadingView, Text, TextField } from '@/components/ui';
import { colors, radii, spacing } from '@/theme/tokens';
import { api } from '@/lib/api';
import { qk } from '@/lib/queryClient';
import { errorMessage } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { track } from '@/lib/analytics';
import { useMe } from '@/features/auth/useMe';
import { debateSchema, type DebateForm } from '@/features/auth/schemas';
import { useArenaCategories, useMyPersonalityStatus } from '@/features/arena/hooks';
import { PersonalityBadge } from '@/features/arena/PersonalityBadge';

const WINDOWS = [
  { hours: 24, label: '1 day' },
  { hours: 48, label: '2 days' },
  { hours: 72, label: '3 days' },
] as const;

/** A Verified Personality invites another to a Host vs Host debate. */
export default function NewDebate() {
  const status = useMyPersonalityStatus();
  if (status.isPending) return <LoadingView />;
  if (!status.data?.is_personality) {
    return <ErrorState message="Only Verified Personalities can start Arena debates." />;
  }
  return <Form />;
}

function Form() {
  const params = useLocalSearchParams<{ opponent?: string }>();
  const qc = useQueryClient();
  const me = useMe();
  const cats = useArenaCategories();
  const [search, setSearch] = useState('');
  const people = useQuery({
    queryKey: qk.personalities('followers', null),
    queryFn: () => api.getPersonalities({ sort: 'followers', limit: 50 }),
  });
  const { control, handleSubmit, formState, setValue } = useForm<DebateForm>({
    resolver: zodResolver(debateSchema),
    defaultValues: {
      topic: '', position: '', opponentId: params.opponent ?? '', categoryId: undefined as unknown as number,
      subcategoryId: null, includeFinals: true, votingHours: 48,
    },
  });
  const categoryId = useWatch({ control, name: 'categoryId' });
  const opponentId = useWatch({ control, name: 'opponentId' });
  const subs = cats.data?.find((c) => c.id === categoryId)?.subcategories ?? [];
  const candidates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (people.data ?? [])
      .filter((p) => p.id !== me.data?.id)
      .filter((p) => !q || p.username.includes(q) || (p.display_name ?? '').toLowerCase().includes(q) || (p.public_role ?? '').toLowerCase().includes(q));
  }, [people.data, search, me.data?.id]);
  const opponent = people.data?.find((p) => p.id === opponentId);

  const onSubmit = handleSubmit(async (raw) => {
    const v = debateSchema.parse(raw);
    try {
      const id = await api.createDebate({
        opponentId: v.opponentId, topic: v.topic, position: v.position, categoryId: v.categoryId,
        subcategoryId: v.subcategoryId, includeFinals: v.includeFinals, votingHours: v.votingHours,
      });
      haptics.success();
      track('debate_created', { finals: v.includeFinals, voting_hours: v.votingHours });
      await qc.invalidateQueries({ queryKey: ['debates'] });
      router.replace(`/arena/debate/${id}`);
    } catch (e) {
      haptics.error();
      Alert.alert("Couldn't send the invitation", errorMessage(e));
    }
  });

  return (
    <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
      <Stack.Screen options={{ title: 'Start a debate' }} />
      <Text tone="secondary">
        Invite another Verified Personality. Nothing is public until they accept. Rounds alternate — opening, rebuttal and
        an optional closing — then the community votes.
      </Text>

      <Controller
        control={control}
        name="topic"
        render={({ field, fieldState }) => (
          <TextField testID="debate-topic" label="Topic" placeholder="Is the 3-point era ruining basketball?" value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} maxLength={140} />
        )}
      />
      <Controller
        control={control}
        name="position"
        render={({ field, fieldState }) => (
          <TextField testID="debate-my-position" label="Your position" placeholder="Yes — it’s made the game predictable." value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} maxLength={200} />
        )}
      />

      {/* Category */}
      <Controller
        control={control}
        name="categoryId"
        render={({ field, fieldState }) => (
          <View style={{ gap: spacing.sm }}>
            <Text variant="caption" tone="secondary">Category</Text>
            <View style={styles.wrapRow}>
              {(cats.data ?? []).map((c) => (
                <Chip key={c.id} label={c.name} selected={field.value === c.id} onPress={() => { field.onChange(c.id); setValue('subcategoryId', null); }} />
              ))}
            </View>
            {fieldState.error ? <Text variant="caption" tone="danger">Pick a category.</Text> : null}
          </View>
        )}
      />
      {subs.length > 0 ? (
        <Controller
          control={control}
          name="subcategoryId"
          render={({ field }) => (
            <View style={styles.wrapRow}>
              {subs.map((s) => (
                <Chip key={s.id} label={s.name} selected={field.value === s.id} onPress={() => field.onChange(field.value === s.id ? null : s.id)} />
              ))}
            </View>
          )}
        />
      ) : null}

      {/* Opponent */}
      <Controller
        control={control}
        name="opponentId"
        render={({ field, fieldState }) => (
          <View style={{ gap: spacing.sm }}>
            <Text variant="caption" tone="secondary">Opponent</Text>
            {opponent ? (
              <View style={styles.picked}>
                <Avatar path={opponent.avatar_path} name={opponent.display_name ?? opponent.username} size={36} />
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong">{opponent.display_name ?? opponent.username}</Text>
                  <Text variant="caption" tone="tertiary">{opponent.public_role ?? `@${opponent.username}`}</Text>
                </View>
                <Pressable onPress={() => field.onChange('')} hitSlop={10} accessibilityLabel="Change opponent">
                  <Ionicons name="close-circle" size={22} color={colors.textTertiary} />
                </Pressable>
              </View>
            ) : (
              <>
                <TextField placeholder="Search Verified Personalities" value={search} onChangeText={setSearch} autoCapitalize="none" autoCorrect={false} />
                {people.isPending ? (
                  <Text variant="caption" tone="tertiary">Loading…</Text>
                ) : candidates.length === 0 ? (
                  <Text variant="caption" tone="tertiary">No other Verified Personalities match.</Text>
                ) : (
                  candidates.slice(0, 8).map((p) => (
                    <Pressable key={p.id} style={styles.candidate} onPress={() => field.onChange(p.id)} accessibilityRole="button">
                      <Avatar path={p.avatar_path} name={p.display_name ?? p.username} size={32} />
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                          <Text variant="bodyStrong" numberOfLines={1}>{p.display_name ?? p.username}</Text>
                          <PersonalityBadge size={11} />
                        </View>
                        <Text variant="caption" tone="tertiary" numberOfLines={1}>{p.public_role ?? `@${p.username}`}</Text>
                      </View>
                    </Pressable>
                  ))
                )}
              </>
            )}
            {fieldState.error ? <Text variant="caption" tone="danger">{fieldState.error.message}</Text> : null}
          </View>
        )}
      />

      {/* Format */}
      <Controller
        control={control}
        name="includeFinals"
        render={({ field }) => (
          <View style={{ gap: spacing.sm }}>
            <Text variant="caption" tone="secondary">Format</Text>
            <View style={styles.wrapRow}>
              <Chip label="Opening + rebuttal + closing" selected={field.value} onPress={() => field.onChange(true)} />
              <Chip label="Opening + rebuttal" selected={!field.value} onPress={() => field.onChange(false)} />
            </View>
          </View>
        )}
      />
      <Controller
        control={control}
        name="votingHours"
        render={({ field }) => (
          <View style={{ gap: spacing.sm }}>
            <Text variant="caption" tone="secondary">Voting stays open for</Text>
            <View style={styles.wrapRow}>
              {WINDOWS.map((w) => (
                <Chip key={w.hours} label={w.label} selected={field.value === w.hours} onPress={() => field.onChange(w.hours)} />
              ))}
            </View>
          </View>
        )}
      />
      <Button testID="debate-create" label="Send invitation" loading={formState.isSubmitting} onPress={() => void onSubmit()} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: spacing.lg, gap: spacing.lg },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  picked: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.accent },
  candidate: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
});
