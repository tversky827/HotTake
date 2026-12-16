import { useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { Avatar, Button, LoadingView, Text, TextField } from '@/components/ui';
import { colors, spacing } from '@/theme/tokens';
import { useMe } from '@/features/auth/useMe';
import { USERNAME_RE } from '@/features/auth/schemas';
import { api } from '@/lib/api';
import { qk } from '@/lib/queryClient';
import { pickImage, uploadUserImage } from '@/lib/upload';
import { errorMessage } from '@/lib/errors';

export default function EditProfile() {
  const me = useMe();
  const qc = useQueryClient();
  const [displayName, setDisplayName] = useState(me.data?.display_name ?? '');
  const [bio, setBio] = useState(me.data?.bio ?? '');
  const [username, setUsername] = useState(me.data?.username ?? '');
  const [avatar, setAvatar] = useState<{ path: string | null; uri: string | null }>({ path: me.data?.avatar_path ?? null, uri: null });
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  if (!me.data) return <LoadingView />;
  const account = me.data;

  const save = async () => {
    setSaving(true);
    try {
      if (username !== account.username) {
        if (!USERNAME_RE.test(username)) throw new Error('Use 3–20 lowercase letters, numbers or underscores.');
        await api.changeUsername(username);
      }
      await api.updateProfile({ displayName: displayName.trim(), bio: bio.trim() || null, avatarPath: avatar.path });
      await qc.invalidateQueries({ queryKey: qk.me });
      await qc.invalidateQueries({ queryKey: ['profile'] });
      router.back();
    } catch (e) {
      Alert.alert("Couldn't save", errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg }} keyboardShouldPersistTaps="handled">
      <Pressable
        style={{ alignItems: 'center', gap: spacing.sm }}
        onPress={async () => {
          try {
            const img = await pickImage({ square: true });
            if (!img) return;
            setUploading(true);
            const path = await uploadUserImage('avatars', account.id, img);
            setAvatar({ path, uri: img.uri });
          } catch (e) {
            Alert.alert('Could not change photo', errorMessage(e));
          } finally {
            setUploading(false);
          }
        }}
      >
        <Avatar path={avatar.path} uri={avatar.uri} name={displayName} size={88} />
        <Text tone="accent">{uploading ? 'Uploading…' : 'Change photo'}</Text>
      </Pressable>
      {avatar.path ? (
        <Button label="Remove photo" variant="ghost" size="sm" onPress={() => setAvatar({ path: null, uri: null })} />
      ) : null}
      <TextField label="Display name" value={displayName} onChangeText={setDisplayName} maxLength={40} />
      <TextField
        label="Username"
        value={username}
        onChangeText={(t) => setUsername(t.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
        autoCapitalize="none"
        maxLength={20}
        hint="You can change your username twice every 30 days."
      />
      <TextField label="Bio" value={bio} onChangeText={setBio} maxLength={160} multiline style={{ minHeight: 70 }} />
      <View style={{ height: spacing.sm }} />
      <Button label="Save" loading={saving} disabled={uploading || !displayName.trim()} onPress={save} />
    </ScrollView>
  );
}
