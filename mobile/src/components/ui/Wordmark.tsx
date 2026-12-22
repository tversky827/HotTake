import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { colors } from '@/theme/tokens';
import logo from '../../../assets/brand/logo-geometry.json';
import { Text } from './Text';

/**
 * Hot Take logo mark: two speech bubbles arguing. H (grey, red trim) gets
 * talked over by T (red, white trim). Geometry lives in
 * assets/brand/logo-geometry.json, shared with scripts/generate-icons.mjs.
 *
 * `gapColor` must match whatever is behind the mark. It's the knockout ring
 * that separates the two bubbles.
 */
export function LogoMark({ size = 28, gapColor = colors.bg }: { size?: number; gapColor?: string }) {
  const c = logo.colors;
  return (
    <Svg width={size} height={size} viewBox={logo.viewBox} accessibilityLabel="Hot Take">
      <Path d={logo.hBubble} fill="none" stroke={c.hOutline} strokeWidth={logo.hOutlineWidth} strokeLinejoin="round" />
      <Path d={logo.hBubble} fill={c.hBubble} />
      <Path d={logo.hLetter} fill={c.hLetter} />
      <Path d={logo.tBubble} fill="none" stroke={gapColor} strokeWidth={logo.tGapWidth} strokeLinejoin="round" />
      <Path d={logo.tBubble} fill="none" stroke={c.tOutline} strokeWidth={logo.tOutlineWidth} strokeLinejoin="round" />
      <Path d={logo.tBubble} fill={c.tBubble} />
      <Path d={logo.tLetter} fill={c.tLetter} />
    </Svg>
  );
}

export function Wordmark({ size = 28 }: { size?: number }) {
  return (
    <View style={styles.row} accessibilityRole="header" accessibilityLabel="Hot Take">
      <LogoMark size={size * 1.25} />
      <Text style={[styles.word, { fontSize: size, lineHeight: size * 1.05, marginLeft: size * 0.25 }]}>HOT</Text>
      <Text style={[styles.word, { fontSize: size, lineHeight: size * 1.05, marginLeft: size * 0.22, color: colors.accent }]}>TAKE</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  word: { fontWeight: '900', letterSpacing: -1, color: colors.text, fontStyle: 'italic' },
});
