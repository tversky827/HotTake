import { View } from 'react-native';
import { router } from 'expo-router';
import { Button, Sheet, Text } from '@/components/ui';
import { spacing } from '@/theme/tokens';
import { useGuestStore } from './guestStore';

/** Bottom sheet shown when a signed-out visitor tries to act or navigate. */
export function SignInPrompt() {
  const reason = useGuestStore((s) => s.promptReason);
  const hide = useGuestStore((s) => s.hidePrompt);
  const go = (href: '/sign-up' | '/sign-in') => {
    hide();
    goToAuth(href);
  };
  return (
    <Sheet visible={!!reason} onClose={hide} title="Join Hot Take">
      <View style={{ paddingHorizontal: spacing.lg, gap: spacing.md }}>
        <Text tone="secondary">{reason ?? ''}</Text>
        <Button label="Create account" onPress={() => go('/sign-up')} />
        <Button label="I already have an account" variant="secondary" onPress={() => go('/sign-in')} />
      </View>
    </Sheet>
  );
}

/**
 * Leave the guest screen for the normal auth flow. The guest screen is
 * replaced (not stacked under) so the auth guards switch cleanly once the
 * user signs in; `returnTo` brings them back to what they were viewing.
 */
export function goToAuth(href: '/sign-up' | '/sign-in') {
  router.replace('/');
  router.push(href);
}

export const GUEST_REASONS = {
  rate: 'Sign up to rate takes and see how your opinion compares.',
  comment: 'Sign up to join the debate.',
  challenge: 'Sign up to challenge this take.',
  navigate: 'Sign up to keep exploring takes, profiles and debates.',
  report: 'Sign in to report, mute or block.',
  like: 'Sign up to like comments.',
} as const;
