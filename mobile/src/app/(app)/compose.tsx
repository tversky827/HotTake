import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, TextInput, type TextInputInstance, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { SafeAreaView } from 'react-native-safe-area-context';
import { KeyboardAvoidingView, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Button, Chip, Text } from '@/components/ui';
import { colors, radii, spacing, type as typeScale } from '@/theme/tokens';
import { api } from '@/lib/api';
import { qk } from '@/lib/queryClient';
import { errorMessage } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { track } from '@/lib/analytics';
import { useMe } from '@/features/auth/useMe';
import { useCategories } from '@/features/posts/useCategories';
import { useSettings } from '@/features/settings/useSettings';

export const MAX_LENGTH = 500;

/** Post a take (or a challenge to one) in seconds. */
export default function Compose() {
  const { challenge } = useLocalSearchParams<{ challenge?: string }>();
  const qc = useQueryClient();
  const me = useMe();
  const settings = useSettings();
  const categories = useCategories();
  const original = useQuery({ queryKey: qk.post(challenge ?? ''), queryFn: () => api.getPost(challenge!), enabled: !!challenge });

  const [body, setBody] = useState('');
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [anonymous, setAnonymous] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const touchedVisibility = useRef(false);
  const inputRef = useRef<TextInputInstance>(null);

  // Apply the user's default posting identity once settings load.
  useEffect(() => {
    if (settings.data && !touchedVisibility.current) setAnonymous(settings.data.default_post_visibility === 'anonymous');
  }, [settings.data]);
  // A challenge defaults to the original's category.
  useEffect(() => {
    if (original.data && categoryId == null) setCategoryId(original.data.category_id);
  }, [original.data, categoryId]);

  const trimmed = body.trim();
  const remaining = MAX_LENGTH - body.length;
  const canPost = trimmed.length > 0 && remaining >= 0 && categoryId != null && !submitting;

  const close = () => {
    if (trimmed.length > 0) {
      Alert.alert('Discard this take?', undefined, [
        { text: 'Keep writing', style: 'cancel' },
        { text: 'Discard', style: 'destructive', onPress: () => router.back() },
      ]);
    } else router.back();
  };

  const submit = async () => {
    if (!canPost) return;
    setSubmitting(true);
    try {
      const id = await api.createPost({ body: trimmed, categoryId: categoryId!, isAnonymous: anonymous, parentPostId: challenge ?? null });
      haptics.success();
      track(challenge ? 'challenge_created' : 'post_created', { anonymous, category_id: categoryId, length: trimmed.length });
      // New content: refresh latest/for-you and the challenged post.
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['feed'] }),
        qc.invalidateQueries({ queryKey: ['userPosts'] }),
        challenge ? qc.invalidateQueries({ queryKey: qk.post(challenge) }) : Promise.resolve(),
        challenge ? qc.invalidateQueries({ queryKey: qk.challenges(challenge) }) : Promise.resolve(),
      ]);
      router.replace(`/post/${id}`);
    } catch (e) {
      haptics.error();
      Alert.alert("Couldn't post", errorMessage(e));
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.topBar}>
          <Button label="Cancel" variant="ghost" size="sm" fullWidth={false} onPress={close} />
          <Text variant="bodyStrong">{challenge ? 'Challenge this take' : 'New take'}</Text>
          <Button label={challenge ? 'Challenge' : 'Post'} size="sm" fullWidth={false} disabled={!canPost} loading={submitting} onPress={submit} />
        </View>

        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          {challenge && original.data ? (
            <View style={styles.quote}>
              <Text variant="micro" tone="tertiary">
                YOU'RE CHALLENGING
              </Text>
              <Text tone="secondary" numberOfLines={4}>
                {original.data.body}
              </Text>
            </View>
          ) : null}

          <View style={styles.authorRow}>
            <Avatar anonymous={anonymous} path={me.data?.avatar_path} name={me.data?.display_name} size={36} />
            <Text variant="bodyStrong">{anonymous ? 'Posting anonymously' : me.data?.display_name ?? me.data?.username}</Text>
          </View>

          <TextInput
            ref={inputRef}
            autoFocus
            multiline
            value={body}
            onChangeText={setBody}
            placeholder={challenge ? 'Make the counterargument…' : "What's your take?"}
            placeholderTextColor={colors.textTertiary}
            selectionColor={colors.accent}
            keyboardAppearance="dark"
            style={styles.input}
            maxLength={MAX_LENGTH + 50}
            accessibilityLabel="Take text"
          />

          <View style={styles.counterRow}>
            <Text variant="caption" tone={remaining < 0 ? 'danger' : remaining < 50 ? 'accent' : 'tertiary'} accessibilityLiveRegion="polite">
              {remaining < 0 ? `${-remaining} over the limit` : `${remaining}`}
            </Text>
          </View>

          <Text variant="micro" tone="tertiary" style={styles.sectionLabel}>
            CATEGORY
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }} keyboardShouldPersistTaps="handled">
            {(categories.data ?? []).map((c) => (
              <Chip key={c.id} label={c.name} selected={categoryId === c.id} onPress={() => setCategoryId(c.id)} />
            ))}
          </ScrollView>

          <Text variant="micro" tone="tertiary" style={styles.sectionLabel}>
            POST AS
          </Text>
          <View style={styles.identity}>
            <IdentityOption
              selected={!anonymous}
              icon="person"
              title="Public"
              subtitle="Shows your name. Appears on your profile."
              onPress={() => {
                touchedVisibility.current = true;
                setAnonymous(false);
              }}
            />
            <IdentityOption
              selected={anonymous}
              icon="eye-off"
              title="Anonymous"
              subtitle="Hides your identity from everyone. Same rules apply."
              onPress={() => {
                touchedVisibility.current = true;
                setAnonymous(true);
              }}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function IdentityOption({ selected, icon, title, subtitle, onPress }: { selected: boolean; icon: keyof typeof Ionicons.glyphMap; title: string; subtitle: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={() => {
        haptics.tap();
        onPress();
      }}
      style={[styles.option, selected && styles.optionSelected]}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
    >
      <Ionicons name={icon} size={18} color={selected ? colors.accent : colors.textSecondary} />
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong">{title}</Text>
        <Text variant="caption" tone="secondary">
          {subtitle}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  content: { padding: spacing.lg, paddingBottom: spacing.huge },
  quote: { borderLeftWidth: 2, borderLeftColor: colors.accent, paddingLeft: spacing.md, gap: 2, marginBottom: spacing.lg },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.md },
  input: { ...(typeScale.take as object), color: colors.text, minHeight: 140, textAlignVertical: 'top' },
  counterRow: { alignItems: 'flex-end', marginBottom: spacing.lg },
  sectionLabel: { marginTop: spacing.lg, marginBottom: spacing.sm },
  identity: { gap: spacing.sm },
  option: { flexDirection: 'row', gap: spacing.md, alignItems: 'center', padding: spacing.md, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border },
  optionSelected: { borderColor: colors.accent, backgroundColor: colors.accentMuted },
});
