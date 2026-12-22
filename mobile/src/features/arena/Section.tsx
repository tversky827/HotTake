import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '@/components/ui';
import { colors, spacing } from '@/theme/tokens';

export function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.row}>
      <Text variant="micro" tone="secondary" style={{ letterSpacing: 1.2 }}>
        {title.toUpperCase()}
      </Text>
      {action && onAction ? (
        <Pressable onPress={onAction} hitSlop={10} style={styles.action} accessibilityRole="button" accessibilityLabel={`${action}: ${title}`}>
          <Text variant="caption" tone="accent" style={{ fontWeight: '700' }}>
            {action}
          </Text>
          <Ionicons name="chevron-forward" size={14} color={colors.accent} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, marginTop: spacing.xl, marginBottom: spacing.md },
  action: { flexDirection: 'row', alignItems: 'center', gap: 2 },
});
