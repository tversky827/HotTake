import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '@/components/ui';
import { colors, radii, spacing } from '@/theme/tokens';
import { useRequireAccount } from '@/features/guest/useRequireAccount';
import { GUEST_REASONS } from '@/features/guest/SignInPrompt';

/** Compact header button on Home. */
export function ArenaButton() {
  const { guard } = useRequireAccount();
  return (
    <Pressable
      testID="open-arena"
      onPress={guard(GUEST_REASONS.navigate, () => router.push('/arena'))}
      style={({ pressed }) => [styles.btn, pressed && { opacity: 0.75 }]}
      accessibilityRole="button"
      accessibilityLabel="Open The Arena"
    >
      <Ionicons name="mic" size={14} color={colors.text} />
      <Text variant="micro" style={{ letterSpacing: 1.2 }}>ARENA</Text>
    </Pressable>
  );
}

/** Hero card on Discover. */
export function ArenaHero() {
  const { guard } = useRequireAccount();
  return (
    <Pressable
      testID="arena-hero"
      onPress={guard(GUEST_REASONS.navigate, () => router.push('/arena'))}
      style={({ pressed }) => [styles.hero, pressed && { backgroundColor: colors.surfaceAlt }]}
      accessibilityRole="button"
      accessibilityLabel="Enter The Arena: personality takes and debates"
    >
      <View style={styles.heroIcon}>
        <Ionicons name="mic" size={22} color={colors.text} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="micro" tone="accent" style={{ letterSpacing: 1.5 }}>THE ARENA</Text>
        <Text variant="heading">Personalities. Debates. Your verdict.</Text>
        <Text variant="caption" tone="secondary">Sports, politics, pop culture, money and tech.</Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.textTertiary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    flexDirection: 'row', alignItems: 'center', gap: 4, height: 30, paddingHorizontal: spacing.md,
    borderRadius: radii.md, borderWidth: 1, borderColor: colors.accent, backgroundColor: colors.accentMuted,
  },
  hero: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginHorizontal: spacing.lg, marginBottom: spacing.md,
    padding: spacing.lg, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.accent, backgroundColor: colors.surface,
  },
  heroIcon: { width: 44, height: 44, borderRadius: radii.md, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
});
