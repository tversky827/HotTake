import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '@/components/ui';
import { colors, radii, spacing } from '@/theme/tokens';

export function Section({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: spacing.xs, marginBottom: spacing.xl }}>
      {title ? (
        <Text variant="micro" tone="tertiary" style={{ marginLeft: spacing.sm }}>
          {title.toUpperCase()}
        </Text>
      ) : null}
      <View style={styles.group}>{children}</View>
    </View>
  );
}

export function Row({
  label, value, onPress, destructive, icon, testID,
}: { label: string; value?: string; onPress?: () => void; destructive?: boolean; icon?: keyof typeof Ionicons.glyphMap; testID?: string }) {
  return (
    <Pressable testID={testID} onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfaceAlt }]}>
      {icon ? <Ionicons name={icon} size={19} color={destructive ? colors.danger : colors.textSecondary} /> : null}
      <Text tone={destructive ? 'danger' : 'primary'} style={{ flex: 1 }}>
        {label}
      </Text>
      {value ? <Text tone="tertiary">{value}</Text> : null}
      {onPress && !destructive ? <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} /> : null}
    </Pressable>
  );
}

export function ToggleRow({ label, description, value, onChange }: { label: string; description?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={styles.row}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text>{label}</Text>
        {description ? (
          <Text variant="caption" tone="tertiary">
            {description}
          </Text>
        ) : null}
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: colors.accent, false: colors.surfaceAlt }} accessibilityLabel={label} />
    </View>
  );
}

const styles = StyleSheet.create({
  group: { backgroundColor: colors.surface, borderRadius: radii.lg, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, minHeight: 52, paddingVertical: spacing.sm },
});
