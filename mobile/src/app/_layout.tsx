import { useEffect } from 'react';
import { AppState, View } from 'react-native';
import { Stack, SplashScreen, ThemeProvider, DarkTheme } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClientProvider } from '@tanstack/react-query';
import { colors } from '@/theme/tokens';
import { queryClient } from '@/lib/queryClient';
import { supabase } from '@/lib/supabase';
import { isConfigured, configError } from '@/lib/env';
import { useAuthStore } from '@/features/auth/authStore';
import { useMe } from '@/features/auth/useMe';
import { endSession, startSession, flush } from '@/lib/analytics';
import { registerDeviceOnce } from '@/features/auth/device';
import { AccountBlockedScreen } from '@/features/auth/AccountBlockedScreen';
import { EmptyState, ErrorState, Screen } from '@/components/ui';
import { errorMessage } from '@/lib/errors';

SplashScreen.preventAutoHideAsync().catch(() => {});

const navTheme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: colors.bg, card: colors.bg, text: colors.text, border: colors.border, primary: colors.accent },
};

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider value={navTheme}>
            <StatusBar style="light" />
            {isConfigured ? <AuthGate /> : <NotConfigured />}
          </ThemeProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function useAuthBootstrap() {
  const setSession = useAuthStore((s) => s.setSession);
  const setInitialized = useAuthStore((s) => s.setInitialized);
  const setRecovering = useAuthStore((s) => s.setRecovering);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setInitialized();
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      setSession(session);
      if (event === 'PASSWORD_RECOVERY') setRecovering(true);
      if (event === 'SIGNED_OUT') queryClient.clear();
    });
    return () => sub.subscription.unsubscribe();
  }, [setSession, setInitialized, setRecovering]);

  // Analytics sessions follow app foreground/background.
  useEffect(() => {
    startSession();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') startSession();
      else if (s === 'background') endSession();
    });
    return () => {
      sub.remove();
      void flush();
    };
  }, []);
}

function AuthGate() {
  useAuthBootstrap();
  const session = useAuthStore((s) => s.session);
  const initialized = useAuthStore((s) => s.initialized);
  const recovering = useAuthStore((s) => s.recovering);
  const me = useMe();

  const loadingMe = !!session && me.isPending;
  const ready = initialized && !loadingMe;

  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);

  useEffect(() => {
    if (session) registerDeviceOnce();
  }, [session]);

  if (!ready) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;

  if (session && me.isError) {
    return (
      <Screen>
        <ErrorState message={errorMessage(me.error)} onRetry={() => me.refetch()} />
      </Screen>
    );
  }

  const account = me.data;
  if (session && account && (account.status === 'banned' || account.status === 'deleted')) {
    return <AccountBlockedScreen status={account.status} />;
  }

  const signedIn = !!session;
  const onboarded = !!account?.username;

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'fade' }}>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && !onboarded && !recovering}>
        <Stack.Screen name="(onboarding)" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && onboarded && !recovering}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && recovering}>
        <Stack.Screen name="reset-password" />
      </Stack.Protected>
      <Stack.Screen name="auth/callback" />
      {/* Shared-link landing routes; they handle signed-in and signed-out themselves. */}
      <Stack.Screen name="t/[id]" />
      <Stack.Screen name="u/[username]" />
    </Stack>
  );
}

function NotConfigured() {
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);
  return (
    <Screen>
      <EmptyState
        icon="construct-outline"
        title="Backend not configured"
        message={`Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY in mobile/.env.local, then restart the dev server.\n\nMissing/invalid: ${configError}`}
      />
    </Screen>
  );
}
