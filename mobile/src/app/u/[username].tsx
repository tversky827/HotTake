import { useEffect } from 'react';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useAuthStore } from '@/features/auth/authStore';
import { useMe } from '@/features/auth/useMe';
import { useGuestStore } from '@/features/guest/guestStore';

/**
 * Landing route for a shared profile link (https://<domain>/u/<username>).
 * Only shared takes are viewable signed out, so visitors are sent to sign in
 * and then returned to the profile.
 */
export default function SharedProfile() {
  const { username } = useLocalSearchParams<{ username: string }>();
  const signedIn = useAuthStore((s) => !!s.session);
  const onboarded = !!useMe().data?.username;
  const setReturnTo = useGuestStore((s) => s.setReturnTo);
  useEffect(() => {
    if (username && !(signedIn && onboarded)) setReturnTo(`/user/${username}`);
  }, [signedIn, onboarded, username, setReturnTo]);
  if (signedIn && onboarded) return <Redirect href={{ pathname: '/user/[username]', params: { username } }} />;
  return <Redirect href="/" />;
}
