import { useEffect } from 'react';
import { Platform } from 'react-native';
import { router } from 'expo-router';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { api } from '@/lib/api';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: true,
  }),
});

/**
 * Registers an Expo push token for this device (if the user grants
 * permission) and routes notification taps to the relevant screen.
 * Server-side sending is done by the `send-push` Edge Function.
 */
export function usePushRegistration() {
  useEffect(() => {
    void register();
    const sub = Notifications.addNotificationResponseReceivedListener((resp) => {
      const data = resp.notification.request.content.data as
        | { post_id?: string; debate_id?: string; username?: string; type?: string }
        | undefined;
      if (data?.debate_id) router.push(`/arena/debate/${data.debate_id}`);
      else if (data?.type === 'personality_status') router.push('/arena/apply');
      else if (data?.post_id) router.push(`/post/${data.post_id}`);
      else if (data?.username) router.push(`/user/${data.username}`);
    });
    return () => sub.remove();
  }, []);
}

async function register() {
  try {
    if (!Device.isDevice || (Platform.OS !== 'ios' && Platform.OS !== 'android')) return;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
    if (!projectId) return; // EAS project not linked yet (see PROJECT_STATUS.md)
    const existing = await Notifications.getPermissionsAsync();
    let status = existing.status;
    if (status !== 'granted' && existing.canAskAgain) {
      status = (await Notifications.requestPermissionsAsync()).status;
    }
    if (status !== 'granted') return;
    const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    await api.registerPushToken(token, Platform.OS as 'ios' | 'android');
  } catch {
    // Push is best-effort; in-app notifications still work.
  }
}
