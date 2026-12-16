import { useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/features/auth/authStore';
import { ErrorState, LoadingView, Screen } from '@/components/ui';
import { errorMessage } from '@/lib/errors';

/**
 * Landing route for links in auth emails (sign-up confirmation, password
 * recovery). PKCE flow: exchange the one-time ?code for a session.
 */
export default function AuthCallback() {
  const params = useLocalSearchParams<{ code?: string; type?: string; error_description?: string }>();
  const setRecovering = useAuthStore((s) => s.setRecovering);
  const [error, setError] = useState<string | null>(params.error_description ?? null);

  useEffect(() => {
    if (!params.code) {
      if (!params.error_description) router.replace('/');
      return;
    }
    (async () => {
      if (params.type === 'recovery') setRecovering(true);
      const { error: err } = await supabase.auth.exchangeCodeForSession(params.code!);
      if (err) {
        setRecovering(false);
        setError(errorMessage(err));
        return;
      }
      router.replace(params.type === 'recovery' ? '/reset-password' : '/');
    })();
  }, [params.code, params.type, params.error_description, setRecovering]);

  return (
    <Screen>
      {error ? <ErrorState message={`This link is invalid or expired. ${error}`} onRetry={() => router.replace('/')} /> : <LoadingView />}
    </Screen>
  );
}
