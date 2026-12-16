import { Text as RNText, type TextProps, type TextStyle } from 'react-native';
import { colors, type as typeScale, type TypeVariant } from '@/theme/tokens';

type Tone = 'primary' | 'secondary' | 'tertiary' | 'accent' | 'danger' | 'success' | 'onAccent';

const toneColor: Record<Tone, string> = {
  primary: colors.text,
  secondary: colors.textSecondary,
  tertiary: colors.textTertiary,
  accent: colors.accent,
  danger: colors.danger,
  success: colors.success,
  onAccent: colors.onAccent,
};

export type AppTextProps = TextProps & {
  variant?: TypeVariant;
  tone?: Tone;
  align?: TextStyle['textAlign'];
  uppercase?: boolean;
};

export function Text({ variant = 'body', tone = 'primary', align, uppercase, style, ...rest }: AppTextProps) {
  return (
    <RNText
      maxFontSizeMultiplier={1.6}
      {...rest}
      style={[
        typeScale[variant] as TextStyle,
        { color: toneColor[tone], textAlign: align },
        uppercase && { textTransform: 'uppercase' },
        style,
      ]}
    />
  );
}
