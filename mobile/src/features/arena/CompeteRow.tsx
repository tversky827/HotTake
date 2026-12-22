import { Pressable, StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '@/components/ui';
import { colors, radii, spacing } from '@/theme/tokens';

const TILES: Array<{ label: string; icon: keyof typeof Ionicons.glyphMap; href: Href }> = [
  { label: 'Daily Debate', icon: 'megaphone', href: '/debate' },
  { label: 'Battles', icon: 'flash', href: '/battles' },
  { label: 'Leaderboards', icon: 'trophy', href: '/leaderboards' },
];

/** Entry points to the community competitive features (Daily Debate, Battles, Leaderboards), shown on Discover. */
export function CompeteRow() {
  return (
    <View style={styles.row}>
      {TILES.map((t) => (
        <Pressable
          key={t.label}
          onPress={() => router.push(t.href)}
          style={({ pressed }) => [styles.tile, pressed && { backgroundColor: colors.surfaceAlt }]}
          accessibilityRole="button"
          accessibilityLabel={t.label}
        >
          <Ionicons name={t.icon} size={20} color={colors.accent} />
          <Text variant="caption" style={{ fontWeight: '700' }} numberOfLines={1}>
            {t.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  tile: { flex: 1, alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.md, borderRadius: radii.lg, backgroundColor: colors.surface },
});
