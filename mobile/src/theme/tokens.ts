/**
 * Hot Take design tokens. Dark-first, high-contrast, one hot accent.
 * Keep this file the single source of truth for visual constants.
 */
export const colors = {
  bg: '#0B0B0C',            // app background (near-black)
  surface: '#151517',       // raised rows, sheets
  surfaceAlt: '#1E1E21',    // inputs, pressed states
  border: '#2A2A2E',
  borderStrong: '#3A3A40',
  text: '#FFFFFF',
  textSecondary: '#A1A1A8',
  textTertiary: '#6B6B73',
  accent: '#FF4D1A',        // HOT orange-red
  accentPressed: '#E03E0F',
  accentMuted: 'rgba(255, 77, 26, 0.14)',
  onAccent: '#FFFFFF',
  danger: '#FF3B4E',
  success: '#2BD67B',
  warning: '#FFB020',
  overlay: 'rgba(0, 0, 0, 0.6)',
  // Rating scale: cold → hot. Restrained, not rainbow.
  rating: {
    1: '#5B6B8C',
    2: '#8A7F95',
    3: '#C9A15A',
    4: '#FF7A33',
    5: '#FF4D1A',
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
