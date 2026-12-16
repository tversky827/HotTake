import { ActivityIndicator, Pressable, StyleSheet, View, type PressableProps, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { colors, radii, spacing } from '@/theme/tokens';
import { haptics } from '@/lib/haptics';
import { Text } from './Text';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline';
type Size = 'lg' | 'md' | 'sm';

export type ButtonProps = Omit<PressableProps, 'style' | 'children'> & {
  label: string;
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: React.ReactNode;
  fullWidth?: boolean;
  style?: ViewStyle;
};

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

const bg: Record<Variant, string> = {
  primary: colors.accent,
  secondary: colors.surfaceAlt,
  ghost: 'transparent',
  danger: colors.danger,
  outline: 'transparent',
};

const heights: Record<Size, number> = { lg: 54, md: 44, sm: 34 };

export function Button({
  label, variant = 'primary', size = 'lg', loading, disabled, icon, fullWidth = true, style, onPress, ...rest
}: ButtonProps) {
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const isDisabled = disabled || loading;
  const textTone = variant === 'primary' || variant === 'danger' ? 'onAccent' : 'primary';

  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!isDisabled, busy: !!loading }}
      disabled={isDisabled}
      onPressIn={() => (scale.value = withSpring(0.97, { damping: 20, stiffness: 400 }))}
      onPressOut={() => (scale.value = withSpring(1, { damping: 20, stiffness: 400 }))}
      onPress={(e) => {
        haptics.tap();
        onPress?.(e);
      }}
      style={[
        styles.base,
        {
          backgroundColor: bg[variant],
          height: heights[size],
          paddingHorizontal: size === 'sm' ? spacing.md : spacing.xl,
          alignSelf: fullWidth ? 'stretch' : 'flex-start',
          opacity: isDisabled && !loading ? 0.45 : 1,
        },
        variant === 'outline' && styles.outline,
        animated,
        style,
      ]}
      {...rest}
    >
      {loading ? (
        <ActivityIndicator color={textTone === 'onAccent' ? colors.onAccent : colors.text} />
      ) : (
        <View style={styles.row}>
          {icon}
          <Text variant={size === 'sm' ? 'caption' : 'bodyStrong'} tone={textTone} style={{ fontWeight: '700' }}>
            {label}
          </Text>
        </View>
      )}
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  base: { borderRadius: radii.pill, alignItems: 'center', justifyContent: 'center' },
  outline: { borderWidth: StyleSheet.hairlineWidth * 2, borderColor: colors.borderStrong },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
