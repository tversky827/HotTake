import { Pressable, Text } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { Session } from '@supabase/supabase-js';
import { useAuthStore } from '@/features/auth/authStore';
import { useGuestStore } from '@/features/guest/guestStore';
import { useRequireAccount } from '@/features/guest/useRequireAccount';

function Probe({ onAct }: { onAct: () => void }) {
  const { guard } = useRequireAccount();
  return (
    <Pressable onPress={guard('Sign up to rate', onAct)}>
      <Text>act</Text>
    </Pressable>
  );
}

beforeEach(() => {
  useGuestStore.setState({ promptReason: null, returnTo: null });
});

describe('useRequireAccount', () => {
  it('shows the sign-in prompt instead of acting when signed out', async () => {
    useAuthStore.setState({ session: null });
    const onAct = jest.fn();
    await render(<Probe onAct={onAct} />);
    fireEvent.press(screen.getByText('act'));
    expect(onAct).not.toHaveBeenCalled();
    expect(useGuestStore.getState().promptReason).toBe('Sign up to rate');
  });

  it('acts normally when signed in', async () => {
    useAuthStore.setState({ session: { access_token: 'x' } as Session });
    const onAct = jest.fn();
    await render(<Probe onAct={onAct} />);
    fireEvent.press(screen.getByText('act'));
    expect(onAct).toHaveBeenCalledTimes(1);
    expect(useGuestStore.getState().promptReason).toBeNull();
  });
});

describe('guest returnTo', () => {
  it('is read once and then cleared', () => {
    useGuestStore.getState().setReturnTo('/post/abc');
    expect(useGuestStore.getState().takeReturnTo()).toBe('/post/abc');
    expect(useGuestStore.getState().takeReturnTo()).toBeNull();
  });
});
