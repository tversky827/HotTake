/**
 * Hot Take design tokens. Black base, grey trim, one striking red accent.
 * Keep this file the single source of truth for visual constants.
 */
export const colors = {
  bg: '#000000',            // app background (true black)
  surface: '#0F0F10',       // raised rows, sheets
  surfaceAlt: '#1A1A1C',    // inputs, pressed states
  border: '#3A3A3E',        // grey trim — visible against black
  borderStrong: '#5C5C62',
  text: '#FFFFFF',
  textSecondary: '#A8A8AE',
  textTertiary: '#6E6E75',
  accent: '#FF1F2D',        // striking red
  accentPressed: '#D9101D',
  accentMuted: 'rgba(255, 31, 45, 0.16)',
  onAccent: '#FFFFFF',
  danger: '#FF4D5A',
  success: '#2BD67B',
  warning: '#FFB020',
  overlay: 'rgba(0, 0, 0, 0.7)',
  // Rating scale: grey → red. Cold takes stay grey; only hot takes get the red.
  rating: {
    1: '#6A6A72',
    2: '#8E8E95',
    3: '#B4B4BA',
    4: '#C8141F',
    5: '#FF1F2D',
  } as Record<1 | 2 | 3 | 4 | 5, string>,
} as const;

export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 48,
} as const;

export const radii = {
  sm: 6,
  md: 10,
  lg: 14,
  xl: 20,
  pill: 999,
} as const;

/** Type scale. Uses the system font (SF Pro on iOS) for native feel. */
export const type = {
  display: { fontSize: 34, lineHeight: 38, fontWeight: '900', letterSpacing: -0.8 },
  title: { fontSize: 24, lineHeight: 29, fontWeight: '800', letterSpacing: -0.4 },
  heading: { fontSize: 18, lineHeight: 23, fontWeight: '700', letterSpacing: -0.2 },
  take: { fontSize: 19, lineHeight: 26, fontWeight: '600', letterSpacing: -0.2 },
  body: { fontSize: 15, lineHeight: 21, fontWeight: '400' },
  bodyStrong: { fontSize: 15, lineHeight: 21, fontWeight: '600' },
  caption: { fontSize: 13, lineHeight: 17, fontWeight: '500' },
  micro: { fontSize: 11, lineHeight: 14, fontWeight: '700', letterSpacing: 0.6 },
} as const;

export type TypeVariant = keyof typeof type;

export const RATING_LABELS: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: 'Terrible Take',
  2: 'Weak Take',
  3: 'Fair Point',
  4: 'Strong Take',
  5: 'Brilliant Take',
};

export const hitSlop = { top: 10, bottom: 10, left: 10, right: 10 };
