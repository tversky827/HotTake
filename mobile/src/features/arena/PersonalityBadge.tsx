import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '@/components/ui/Text';
import { colors, radii, spacing } from '@/theme/tokens';

/**
 * Verified Personality mark: the account belongs to the public figure it
 * names. It does not mean Hot Take endorses their opinions. Distinct from the
 * red account-verification check.
 */
export function PersonalityBadge({ size = 14, label }: { size?: number; label?: boolean }) {
  if (!label) {
    return <Ionicons name="mic-circle" size={size + 2} color={colors.text} accessibilityLabel="Verified Personality" />;
  }
  return (
    <View style={styles.pill} accessibilityLabel="Verified Personality">
      <Ionicons name="mic" size={11} color={colors.bg} />
      <Text variant="micro" style={{ color: colors.bg }}>
        VERIFIED PERSONALITY
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radii.sm,
    backgroundColor: colors.text,
    alignSelf: 'flex-start',
  },
});
