import { useCallback } from 'react';
import { useAuthStore } from '@/features/auth/authStore';
import { useGuestStore } from './guestStore';

/**
 * Wraps an action so signed-out visitors see the sign-in prompt instead.
 * For signed-in users it is a pass-through. This is a UX gate only: the
 * server independently refuses every write from the anon role.
 */
export function useRequireAccount() {
  const signedIn = useAuthStore((s) => !!s.session);
  const showPrompt = useGuestStore((s) => s.showPrompt);
  const guard = useCallback(
    <A extends unknown[]>(reason: string, fn: (...args: A) => void) =>
      (...args: A) => {
        if (signedIn) fn(...args);
        else showPrompt(reason);
      },
    [signedIn, showPrompt],
  );
  return { signedIn, guard };
}
