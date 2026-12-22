// Native module mocks for the Jest (Node) environment.
// Reanimated/Worklets are handled by `jest.resolver` (react-native-reanimated/jest/resolver).
jest.mock('expo-haptics', () => ({
  selectionAsync: jest.fn(() => Promise.resolve()),
  impactAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: {},
  NotificationFeedbackType: {},
}));

// Minimal Reanimated stand-in: animations resolve instantly in tests.
jest.mock('react-native-reanimated', () => {
  const RN = require('react-native');
  const layout: Record<string, unknown> = {};
  const chain = () => layout;
  Object.assign(layout, { duration: chain, delay: chain, springify: chain });
  const Animated = { View: RN.View, Text: RN.Text, ScrollView: RN.ScrollView, createAnimatedComponent: (c: unknown) => c };
  return {
    __esModule: true,
    default: Animated,
    ...Animated,
    FadeIn: layout,
    FadeInDown: layout,
    useSharedValue: (v: unknown) => ({ value: v }),
    useAnimatedStyle: () => ({}),
    withSpring: (v: unknown) => v,
    withTiming: (v: unknown) => v,
    withRepeat: (v: unknown) => v,
    Easing: { out: () => () => 0, cubic: () => 0 },
  };
});

// Icon fonts need expo-asset/native modules; tests only care about labels.
jest.mock('@expo/vector-icons', () => {
  const React = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  const Icon = ({ accessibilityLabel }: { accessibilityLabel?: string }) => React.createElement(View, { accessibilityLabel });
  Icon.glyphMap = {};
  return { Ionicons: Icon };
});
