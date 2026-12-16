import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { colors } from '@/theme/tokens';
import { Text } from './Text';

/**
 * HOT TAKE wordmark: heavy condensed caps, with the "O" replaced by a flame
 * mark. The flame alone is the app icon concept (see assets/brand/).
 */
export function FlameMark({ size = 28, color = colors.accent }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" accessibilityLabel="Hot Take">
      <Path
        d="M33.6 3c2.2 9.3-2.4 14.4-7.1 19.6C21.6 28 16.6 33.5 16.6 42c0 10.6 7.4 19 16.7 19 9.6 0 17.1-7.7 17.1-18.3 0-6.4-2.6-11.4-5.6-15.4-.5 4.3-2.4 7.4-5.3 9.1C41.3 25.6 39.6 12.2 33.6 3Z"
        fill={color}
      />
      <Path d="M32.8 37.5c-4.6 4.3-7 7.4-7 11.4 0 4.3 3.1 7.6 7.2 7.6s7.3-3.3 7.3-7.7c0-4.4-2.9-7.6-7.5-11.3Z" fill={colors.bg} />
    </Svg>
  );
}

export function Wordmark({ size = 28 }: { size?: number }) {
  return (
    <View style={styles.row} accessibilityRole="header" accessibilityLabel="Hot Take">
      <Text style={[styles.word, { fontSize: size, lineHeight: size * 1.05 }]}>H</Text>
      <FlameMark size={size * 0.95} />
      <Text style={[styles.word, { fontSize: size, lineHeight: size * 1.05 }]}>T</Text>
      <Text style={[styles.word, { fontSize: size, lineHeight: size * 1.05, marginLeft: size * 0.28, color: colors.accent }]}>TAKE</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  word: { fontWeight: '900', letterSpacing: -1, color: colors.text, fontStyle: 'italic' },
});
