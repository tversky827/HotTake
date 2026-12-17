import { useEffect } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { colors, hitSlop, radii, spacing } from '@/theme/tokens';
import { haptics } from '@/lib/haptics';
import { Text } from './Text';
import { Button } from './Button';

/** Small uppercase label chip, e.g. category or "ANONYMOUS". */
export function Badge({ label, tone = 'neutral' }: { label: string; tone?: 'neutral' | 'accent' | 'warning' }) {
  const bg = tone === 'accent' ? colors.accentMuted : tone === 'warning' ? 'rgba(255,176,32,0.14)' : colors.surfaceAlt;
  const fg = tone === 'accent' ? 'accent' : tone === 'warning' ? 'primary' : 'secondary';
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Text variant="micro" tone={fg} uppercase numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/** Selectable pill used for filters and interest selection. */
export function Chip({ label, selected, onPress, style }: { label: string; selected?: boolean; onPress?: () => void; style?: ViewStyle }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      onPress={() => {
        haptics.tap();
        onPress?.();
      }}
      style={[styles.chip, selected && styles.chipSelected, style]}
    >
      <Text variant="caption" tone={selected ? 'onAccent' : 'secondary'} style={{ fontWeight: '700' }}>
        {label}
      </Text>
    </Pressable>
  );
}

export function IconButton({
  name, onPress, label, size = 22, color = colors.textSecondary, style,
}: { name: keyof typeof Ionicons.glyphMap; onPress?: () => void; label: string; size?: number; color?: string; style?: ViewStyle }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={hitSlop} onPress={onPress} style={[styles.iconBtn, style]}>
      <Ionicons name={name} size={size} color={color} />
    </Pressable>
  );
}

export function VerifiedBadge({ size = 14 }: { size?: number }) {
  return <Ionicons name="checkmark-circle" size={size} color={colors.accent} accessibilityLabel="Verified" />;
}

export function Divider({ style }: { style?: ViewStyle }) {
  return <View style={[{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border }, style]} />;
}

/** Shimmer placeholder block. */
export function Skeleton({ width, height, radius = radii.sm, style }: { width: number | `${number}%`; height: number; radius?: number; style?: ViewStyle }) {
  const o = useSharedValue(0.4);
  useEffect(() => {
    o.value = withRepeat(withTiming(0.9, { duration: 800 }), -1, true);
  }, [o]);
  const a = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[{ width, height, borderRadius: radius, backgroundColor: colors.surfaceAlt }, a, style]} />;
}

export function LoadingView() {
  return (
    <View style={styles.center}>
      <ActivityIndicator color={colors.accent} />
    </View>
  );
}

export function EmptyState({
  icon = 'flame-outline', title, message, actionLabel, onAction,
}: { icon?: keyof typeof Ionicons.glyphMap; title: string; message?: string; actionLabel?: string; onAction?: () => void }) {
  return (
    <View style={styles.state}>
      <Ionicons name={icon} size={36} color={colors.textTertiary} />
      <Text variant="heading" align="center">
        {title}
      </Text>
      {message ? (
        <Text tone="secondary" align="center">
          {message}
        </Text>
      ) : null}
      {actionLabel && onAction ? <Button label={actionLabel} onPress={onAction} fullWidth={false} size="md" style={{ marginTop: spacing.sm }} /> : null}
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={styles.state}>
      <Ionicons name="cloud-offline-outline" size={36} color={colors.textTertiary} />
      <Text variant="heading" align="center">
        Couldn’t load this
      </Text>
      <Text tone="secondary" align="center">
        {message}
      </Text>
      {onRetry ? <Button label="Try again" variant="secondary" size="md" fullWidth={false} onPress={onRetry} style={{ marginTop: spacing.sm }} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radii.sm, alignSelf: 'flex-start' },
  chip: {
    paddingHorizontal: spacing.lg,
    height: 34,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipSelected: { backgroundColor: colors.accent },
  iconBtn: { padding: spacing.xs, alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xxl },
  state: { alignItems: 'center', justifyContent: 'center', padding: spacing.xxxl, gap: spacing.sm, flexGrow: 1 },
});
