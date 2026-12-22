import { useEffect } from 'react';
import { router, Stack } from 'expo-router';
import { useGuestStore } from '@/features/guest/guestStore';
import { colors } from '@/theme/tokens';
import { usePushRegistration } from '@/features/notifications/usePush';
import { useNotificationsRealtime } from '@/features/notifications/useRealtime';

export default function AppLayout() {
  usePushRegistration();
  useNotificationsRealtime();

  // Came in through a shared link before signing in? Take them there now.
  const takeReturnTo = useGuestStore((s) => s.takeReturnTo);
  useEffect(() => {
    const href = takeReturnTo();
    if (href) setTimeout(() => router.push(href as never), 0);
  }, [takeReturnTo]);
  return (
    <Stack
      screenOptions={{
        headerTintColor: colors.text,
        headerStyle: { backgroundColor: colors.bg },
        headerShadowVisible: false,
        headerBackButtonDisplayMode: 'minimal',
        headerTitleStyle: { fontWeight: '800' },
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="compose" options={{ presentation: 'modal', headerShown: false }} />
      <Stack.Screen name="post/[id]" options={{ title: '' }} />
      <Stack.Screen name="user/[username]" options={{ title: '' }} />
      <Stack.Screen name="battles/index" options={{ title: 'Battles' }} />
      <Stack.Screen name="battles/new" options={{ title: 'Start a battle', presentation: 'modal' }} />
      <Stack.Screen name="battle/[id]" options={{ title: 'Battle' }} />
      <Stack.Screen name="debate" options={{ title: 'Daily Debate' }} />
      <Stack.Screen name="leaderboards" options={{ title: 'Leaderboards' }} />
      <Stack.Screen name="arena/index" options={{ title: '' }} />
      <Stack.Screen name="arena/debates" options={{ title: 'Debates' }} />
      <Stack.Screen name="arena/personalities" options={{ title: 'Personalities' }} />
      <Stack.Screen name="arena/debate/[id]" options={{ title: 'Debate' }} />
      <Stack.Screen name="arena/debate/new" options={{ title: 'Start a debate', presentation: 'modal' }} />
      <Stack.Screen name="arena/apply" options={{ title: 'Verified Personality' }} />
      <Stack.Screen name="arena/edit" options={{ title: 'Arena profile' }} />
      <Stack.Screen name="arena/analytics" options={{ title: 'Your analytics' }} />
      <Stack.Screen name="settings/index" options={{ title: 'Settings' }} />
      <Stack.Screen name="settings/edit-profile" options={{ title: 'Edit profile' }} />
      <Stack.Screen name="settings/notifications" options={{ title: 'Notifications' }} />
      <Stack.Screen name="settings/people" options={{ title: 'Blocked & muted' }} />
      <Stack.Screen name="settings/anonymous" options={{ title: 'Your anonymous takes' }} />
    </Stack>
  );
}
