import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { Button, ErrorState, LoadingView, Text } from '@/components/ui';
import { colors, radii, spacing } from '@/theme/tokens';
import { api } from '@/lib/api';
import { qk } from '@/lib/queryClient';
import { errorMessage } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { storageUrl } from '@/lib/supabase';
import { pickImage, uploadUserImage, type PickedImage } from '@/lib/upload';
import { useMe } from '@/features/auth/useMe';
import { personalityProfileSchema, type PersonalityProfileForm } from '@/features/auth/schemas';
import { PersonalityFields, toLinks } from '@/features/arena/PersonalityFields';
import type { PersonalityDetail } from '@/lib/api/types';

/** Verified Personalities edit their public Arena details (role, links, cover, categories). */
export default function EditPersonality() {
  const me = useMe();
  const detail = useQuery({
    queryKey: qk.personality(me.data?.id ?? ''),
    queryFn: () => api.getPersonality(me.data!.id),
    enabled: !!me.data?.id,
  });
  if (me.isPending || detail.isPending) return <LoadingView />;
  if (detail.isError) return <ErrorState message={errorMessage(detail.error)} onRetry={() => detail.refetch()} />;
  if (!detail.data || !me.data) return <ErrorState message="Only Verified Personalities can edit an Arena profile." />;
  return <Form userId={me.data.id} d={detail.data} />;
}

function Form({ userId, d }: { userId: string; d: PersonalityDetail }) {
  const qc = useQueryClient();
  const [cover, setCover] = useState<{ path: string | null; picked: PickedImage | null }>({ path: d.cover_path, picked: null });
  const { control, handleSubmit, formState } = useForm<PersonalityProfileForm>({
    resolver: zodResolver(personalityProfileSchema),
    defaultValues: {
      publicRole: d.public_role ?? '',
      affiliation: d.affiliation ?? '',
      links: d.links.map((l) => l.url),
      categoryIds: d.categories.map((c) => c.id),
    },
  });

  const onSubmit = handleSubmit(async (raw) => {
    const v = personalityProfileSchema.parse(raw);
    try {
      const coverPath = cover.picked ? await uploadUserImage('post-images', userId, cover.picked) : cover.path;
      await api.updatePersonalityProfile({
        publicRole: v.publicRole,
        affiliation: v.affiliation || null,
        links: toLinks(v.links),
        coverPath,
        categoryIds: v.categoryIds,
      });
      haptics.success();
      await Promise.all([
        qc.invalidateQueries({ queryKey: qk.personality(userId) }),
        qc.invalidateQueries({ queryKey: ['personalities'] }),
        qc.invalidateQueries({ queryKey: ['profile'] }),
      ]);
      router.back();
    } catch (e) {
      haptics.error();
      Alert.alert("Couldn't save", errorMessage(e));
    }
  });

  const coverUri = cover.picked?.uri ?? storageUrl('post-images', cover.path);
  return (
    <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
      <Stack.Screen options={{ title: 'Arena profile' }} />
      <Pressable
        style={styles.cover}
        onPress={() => pickImage().then((img) => img && setCover({ path: cover.path, picked: img }), (e) => Alert.alert('Photos', errorMessage(e)))}
        accessibilityRole="button"
        accessibilityLabel="Change cover image"
      >
        {coverUri ? <Image source={{ uri: coverUri }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
        <View style={styles.coverLabel}>
          <Ionicons name="image-outline" size={16} color={colors.text} />
          <Text variant="caption" style={{ fontWeight: '700' }}>
            {coverUri ? 'Change cover' : 'Add a cover image'}
          </Text>
        </View>
      </Pressable>
      {coverUri ? (
        <Pressable onPress={() => setCover({ path: null, picked: null })} style={{ alignSelf: 'flex-start' }}>
          <Text variant="caption" tone="tertiary">Remove cover</Text>
        </Pressable>
      ) : null}
      <PersonalityFields control={control} />
      <Text variant="caption" tone="tertiary">
        Your name, photo and bio are edited in Settings → Edit profile.
      </Text>
      <Button label="Save" loading={formState.isSubmitting} onPress={() => void onSubmit()} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: spacing.lg, gap: spacing.lg },
  cover: { height: 120, borderRadius: radii.lg, backgroundColor: colors.surfaceAlt, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  coverLabel: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, backgroundColor: colors.overlay, paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: radii.md },
});
