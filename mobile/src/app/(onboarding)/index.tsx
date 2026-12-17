import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Button, Screen, Text, TextField } from '@/components/ui';
import { colors, spacing } from '@/theme/tokens';
import { profileSchema, USERNAME_RE, type ProfileValues } from '@/features/auth/schemas';
import { useOnboardingDraft } from '@/features/onboarding/draftStore';
import { useAuthStore } from '@/features/auth/authStore';
import { signOut } from '@/features/auth/authApi';
import { api } from '@/lib/api';
import { pickImage, uploadUserImage } from '@/lib/upload';
import { errorMessage } from '@/lib/errors';

type Availability = 'idle' | 'checking' | 'available' | 'taken' | 'reserved' | 'inappropriate' | 'invalid_format' | 'error';

const availabilityCopy: Partial<Record<Availability, string>> = {
  taken: 'That username is taken.',
  reserved: "That username isn't available.",
  inappropriate: "That username isn't allowed.",
  invalid_format: 'Use 3–20 lowercase letters, numbers or underscores.',
};

/** Onboarding step 1: username, display name, optional avatar + bio. */
export default function OnboardingProfile() {
  const userId = useAuthStore((s) => s.session?.user.id)!;
  const draft = useOnboardingDraft();
  const [availability, setAvailability] = useState<Availability>('idle');
  const [uploading, setUploading] = useState(false);
  const [avatar, setAvatar] = useState<{ path: string | null; uri: string | null }>({ path: draft.avatarPath, uri: draft.avatarLocalUri });

  const { control, handleSubmit, watch, setError } = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: { username: draft.username, displayName: draft.displayName || draft.suggestedName || '', bio: draft.bio },
  });
  const username = watch('username')?.trim().toLowerCase() ?? '';

  // Debounced live availability check.
  useEffect(() => {
    if (!USERNAME_RE.test(username)) {
      setAvailability(username.length ? 'invalid_format' : 'idle');
      return;
    }
    setAvailability('checking');
    const t = setTimeout(async () => {
      try {
        setAvailability(await api.checkUsername(username));
      } catch {
        setAvailability('error');
      }
    }, 350);
    return () => clearTimeout(t);
  }, [username]);

  const onPickAvatar = async () => {
    try {
      const img = await pickImage({ square: true });
      if (!img) return;
      setUploading(true);
      const path = await uploadUserImage('avatars', userId, img);
      setAvatar({ path, uri: img.uri });
    } catch (e) {
      Alert.alert('Could not add photo', errorMessage(e));
    } finally {
      setUploading(false);
    }
  };

  const onNext = handleSubmit((v) => {
    if (availability !== 'available') {
      setError('username', { message: availabilityCopy[availability] ?? 'Checking username…' });
      return;
    }
    draft.setProfile({ username: v.username, displayName: v.displayName, bio: v.bio ?? '', avatarPath: avatar.path, avatarLocalUri: avatar.uri });
    router.push('/(onboarding)/interests');
  });

  return (
    <Screen scroll keyboard edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Text variant="micro" tone="accent">
          STEP 1 OF 2
        </Text>
        <Text variant="title">Claim your name</Text>
        <Text tone="secondary">This is how people will find you. You can post anonymously any time.</Text>
      </View>

      <Pressable onPress={onPickAvatar} style={styles.avatarRow} accessibilityRole="button" accessibilityLabel="Add profile photo">
        <View>
          <Avatar uri={avatar.uri} name={watch('displayName')} size={76} />
          <View style={styles.avatarBadge}>
            {uploading ? <ActivityIndicator size="small" color={colors.text} /> : <Ionicons name="camera" size={14} color={colors.text} />}
          </View>
        </View>
        <Text tone="secondary">{avatar.uri ? 'Change photo' : 'Add a photo (optional)'}</Text>
      </Pressable>

      <View style={{ gap: spacing.lg }}>
        <Controller
          control={control}
          name="username"
          render={({ field, fieldState }) => (
            <TextField
              label="Username"
              testID="onboarding-username"
              autoCapitalize="none"
              autoCorrect={false}
              value={field.value}
              onChangeText={(t) => field.onChange(t.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
              maxLength={20}
              right={<Text tone="tertiary">{availability === 'checking' ? '…' : availability === 'available' ? '✓' : ''}</Text>}
              error={fieldState.error?.message ?? (availability !== 'idle' && availability !== 'checking' && availability !== 'available' ? availabilityCopy[availability] : undefined)}
              hint={availability === 'available' ? `@${username} is yours` : undefined}
            />
          )}
        />
        <Controller
          control={control}
          name="displayName"
          render={({ field, fieldState }) => (
            <TextField label="Display name" value={field.value} onChangeText={field.onChange} maxLength={40} error={fieldState.error?.message} />
          )}
        />
        <Controller
          control={control}
          name="bio"
          render={({ field, fieldState }) => (
            <TextField
              label="Bio (optional)"
              value={field.value}
              onChangeText={field.onChange}
              maxLength={160}
              multiline
              style={{ minHeight: 60 }}
              error={fieldState.error?.message}
            />
          )}
        />
        <Button testID="onboarding-next" label="Next" onPress={() => void onNext()} disabled={uploading} />
        <Button label="Sign out" variant="ghost" onPress={signOut} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.sm, paddingTop: spacing.huge, marginBottom: spacing.xl },
  avatarRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, marginBottom: spacing.xl },
  avatarBadge: {
    position: 'absolute', right: -2, bottom: -2, width: 26, height: 26, borderRadius: 13,
    backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.bg,
  },
});
