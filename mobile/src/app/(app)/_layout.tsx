import { Stack } from 'expo-router';
import { colors } from '@/theme/tokens';
import { usePushRegistration } from '@/features/notifications/usePush';
import { useNotificationsRealtime } from '@/features/notifications/useRealtime';

export default function AppLayout() {
  usePushRegistration();
  useNotificationsRealtime();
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
      <Stack.Screen name="settings/index" options={{ title: 'Settings' }} />
      <Stack.Screen name="settings/edit-profile" options={{ title: 'Edit profile' }} />
      <Stack.Screen name="settings/notifications" options={{ title: 'Notifications' }} />
      <Stack.Screen name="settings/people" options={{ title: 'Blocked & muted' }} />
      <Stack.Screen name="settings/anonymous" options={{ title: 'Your anonymous takes' }} />
    </Stack>
  );
}
