import { useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, TextInput, type TextInputInstance, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { SafeAreaView } from 'react-native-safe-area-context';
import { KeyboardAvoidingView, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Avatar, Button, Chip, Text, TextField } from '@/components/ui';
import type { Stance } from '@/lib/api/types';
import { pickImage, uploadAnonImage, uploadUserImage, type PickedImage } from '@/lib/upload';
import { normalizeLink } from '@/lib/url';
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

const STANCES: Array<{ key: Stance; label: string }> = [
  { key: 'agree', label: 'Agree' },
  { key: 'disagree', label: 'Disagree' },
  { key: 'nuanced', label: "It's complicated" },
];

/** Post a take (or a challenge to one) in seconds. */
export default function Compose() {
  const { challenge, debate: debateParam } = useLocalSearchParams<{ challenge?: string; debate?: string }>();
  const qc = useQueryClient();
  const me = useMe();
  const settings = useSettings();
  const categories = useCategories();
  const original = useQuery({ queryKey: qk.post(challenge ?? ''), queryFn: () => api.getPost(challenge!), enabled: !!challenge });
  const debate = useQuery({ queryKey: qk.dailyDebate, queryFn: api.getDailyDebate, enabled: !!debateParam && !challenge });
  const debateMode = !!debateParam && !challenge && debate.data?.id === debateParam;

  const [body, setBody] = useState('');
  // null = not chosen yet, so the defaults below apply (derived, not synced via effects).
  const [pickedCategoryId, setCategoryId] = useState<number | null>(null);
  const [subcategoryId, setSubcategoryId] = useState<number | null>(null);
  const [pickedAnonymous, setAnonymous] = useState<boolean | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [stance, setStance] = useState<Stance | null>(null);
  const [image, setImage] = useState<PickedImage | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkText, setLinkText] = useState('');
  const inputRef = useRef<TextInputInstance>(null);

  // Posting identity defaults to the user's setting until they pick one.
  const anonymous = pickedAnonymous ?? settings.data?.default_post_visibility === 'anonymous';
  // A challenge defaults to the original's category; a debate answer to the debate's.
  const categoryId = pickedCategoryId ?? original.data?.category_id ?? (debateMode ? debate.data?.category_id : null) ?? null;

  const subcategories = useQuery({
    queryKey: qk.subcategories(categoryId ?? 0),
    queryFn: () => api.getSubcategories(categoryId!),
    enabled: categoryId != null,
    staleTime: 10 * 60_000,
  });

  const trimmed = body.trim();
  const remaining = MAX_LENGTH - body.length;
  const link = linkText.trim() ? normalizeLink(linkText) : null;
  const linkInvalid = linkText.trim().length > 0 && !link;
  const canPost = trimmed.length > 0 && remaining >= 0 && categoryId != null && !submitting && !linkInvalid && (!debateMode || !!stance);

  const addImage = async () => {
    try {
      const img = await pickImage();
      if (img) setImage(img);
    } catch (e) {
      Alert.alert('Photo access', errorMessage(e));
    }
  };

  const close = () => {
    if (trimmed.length > 0 || image) {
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
      let imagePath: string | null = null;
      if (image) {
        // Anonymous images go through the Edge Function so the URL can't reveal who uploaded them.
        imagePath = anonymous ? await uploadAnonImage(image) : await uploadUserImage('post-images', me.data!.id, image);
      }
      const id = await api.createPost({
        body: trimmed,
        categoryId: categoryId!,
        isAnonymous: anonymous,
        parentPostId: challenge ?? null,
        imagePath,
        linkUrl: link,
        dailyDebateId: debateMode ? debateParam : null,
        stance: debateMode ? stance : null,
        subcategoryId,
      });
      haptics.success();
      track(challenge ? 'challenge_created' : 'post_created', { anonymous, category_id: categoryId, length: trimmed.length, image: !!image, link: !!link });
      if (debateMode) track('daily_debate_submitted', { stance });
      // New content: refresh latest/for-you and the challenged post.
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['feed'] }),
        qc.invalidateQueries({ queryKey: ['userPosts'] }),
        qc.invalidateQueries({ queryKey: ['arenaFeed'] }),
        challenge ? qc.invalidateQueries({ queryKey: qk.post(challenge) }) : Promise.resolve(),
        challenge ? qc.invalidateQueries({ queryKey: qk.challenges(challenge) }) : Promise.resolve(),
        debateMode ? qc.invalidateQueries({ queryKey: qk.dailyDebate }) : Promise.resolve(),
        debateMode ? qc.invalidateQueries({ queryKey: ['dailyDebatePosts'] }) : Promise.resolve(),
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
          <Text variant="bodyStrong">{challenge ? 'Challenge this take' : debateMode ? 'Daily Debate' : 'New take'}</Text>
          <Button testID="compose-submit" label={challenge ? 'Challenge' : 'Post'} size="sm" fullWidth={false} disabled={!canPost} loading={submitting} onPress={submit} />
        </View>

        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          {challenge && original.data ? (
            <View style={styles.quote}>
              <Text variant="micro" tone="tertiary">
                YOU’RE CHALLENGING
              </Text>
              <Text tone="secondary" numberOfLines={4}>
                {original.data.body}
              </Text>
            </View>
          ) : null}

          {debateMode && debate.data ? (
            <View style={styles.quote}>
              <Text variant="micro" tone="tertiary">
                TODAY’S DEBATE
              </Text>
              <Text variant="bodyStrong">{debate.data.question}</Text>
              <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm }}>
                {STANCES.map((s) => (
                  <Chip key={s.key} label={s.label} selected={stance === s.key} onPress={() => setStance(s.key)} />
                ))}
              </View>
            </View>
          ) : null}

          <View style={styles.authorRow}>
            <Avatar anonymous={anonymous} path={me.data?.avatar_path} name={me.data?.display_name} size={36} />
            <Text variant="bodyStrong">{anonymous ? 'Posting anonymously' : me.data?.display_name ?? me.data?.username}</Text>
          </View>

          <TextInput
            testID="compose-body"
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

          {image ? (
            <View style={styles.imageWrap}>
              <Image source={{ uri: image.uri }} style={[styles.image, { aspectRatio: Math.max(0.75, Math.min(2, image.width / image.height || 1)) }]} contentFit="cover" />
              <Pressable onPress={() => setImage(null)} style={styles.imageRemove} accessibilityLabel="Remove image" hitSlop={8}>
                <Ionicons name="close" size={16} color={colors.text} />
              </Pressable>
            </View>
          ) : null}
          {linkOpen ? (
            <TextField
              placeholder="https://"
              value={linkText}
              onChangeText={setLinkText}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              error={linkInvalid ? 'Enter a valid web address.' : null}
              right={
                <Pressable onPress={() => { setLinkText(''); setLinkOpen(false); }} accessibilityLabel="Remove link" hitSlop={8}>
                  <Ionicons name="close" size={16} color={colors.textSecondary} />
                </Pressable>
              }
            />
          ) : null}

          <View style={styles.counterRow}>
            <View style={{ flexDirection: 'row', gap: spacing.lg }}>
              <Pressable onPress={addImage} accessibilityLabel={image ? 'Change image' : 'Add image'} hitSlop={8}>
                <Ionicons name="image-outline" size={22} color={colors.textSecondary} />
              </Pressable>
              <Pressable onPress={() => setLinkOpen(true)} accessibilityLabel="Add link" hitSlop={8} disabled={linkOpen}>
                <Ionicons name="link-outline" size={22} color={linkOpen ? colors.accent : colors.textSecondary} />
              </Pressable>
            </View>
            <Text variant="caption" tone={remaining < 0 ? 'danger' : remaining < 50 ? 'accent' : 'tertiary'} accessibilityLiveRegion="polite">
              {remaining < 0 ? `${-remaining} over the limit` : `${remaining}`}
            </Text>
          </View>

          <Text variant="micro" tone="tertiary" style={styles.sectionLabel}>
            CATEGORY
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }} keyboardShouldPersistTaps="handled">
            {(categories.data ?? []).map((c) => (
              <Chip key={c.id} label={c.name} selected={categoryId === c.id} onPress={() => { setCategoryId(c.id); setSubcategoryId(null); }} />
            ))}
          </ScrollView>
          {(subcategories.data ?? []).length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm, paddingTop: spacing.sm }} keyboardShouldPersistTaps="handled">
              {subcategories.data!.map((s) => (
                <Chip
                  key={s.id}
                  label={s.name}
                  selected={subcategoryId === s.id}
                  onPress={() => setSubcategoryId(subcategoryId === s.id ? null : s.id)}
                  style={{ height: 28, paddingHorizontal: spacing.md }}
                />
              ))}
            </ScrollView>
          ) : null}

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
                setAnonymous(false);
              }}
            />
            <IdentityOption
              selected={anonymous}
              icon="eye-off"
              title="Anonymous"
              subtitle="Hides your identity from everyone. Same rules apply."
              onPress={() => {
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
  counterRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.sm, marginBottom: spacing.lg },
  imageWrap: { marginTop: spacing.sm, marginBottom: spacing.sm },
  image: { width: '100%', borderRadius: radii.lg, backgroundColor: colors.surface },
  imageRemove: { position: 'absolute', top: spacing.sm, right: spacing.sm, width: 28, height: 28, borderRadius: 14, backgroundColor: colors.overlay, alignItems: 'center', justifyContent: 'center' },
  sectionLabel: { marginTop: spacing.lg, marginBottom: spacing.sm },
  identity: { gap: spacing.sm },
  option: { flexDirection: 'row', gap: spacing.md, alignItems: 'center', padding: spacing.md, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border },
  optionSelected: { borderColor: colors.accent, backgroundColor: colors.accentMuted },
});
