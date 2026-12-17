import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import * as Linking from 'expo-linking';
import { supabase } from '@/lib/supabase';

/** Deep link the auth emails send users back to (handled by app/auth/callback). */
export const authRedirectUrl = () => Linking.createURL('/auth/callback');

export async function signInWithEmail(email: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw error;
}

export async function signUpWithEmail(email: string, password: string) {
  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: { emailRedirectTo: authRedirectUrl() },
  });
  if (error) throw error;
  // When email confirmation is enabled there is no session until confirmed.
  return { needsConfirmation: !data.session };
}

export async function sendPasswordReset(email: string) {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: `${authRedirectUrl()}?type=recovery`,
  });
  if (error) throw error;
}

export async function updatePassword(password: string) {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw error;
}

/**
 * Native Sign in with Apple → Supabase ID-token sign-in. A random nonce is
 * hashed for Apple and the raw value is sent to Supabase for verification.
 */
export async function signInWithApple() {
  const rawNonce = Crypto.randomUUID();
  const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
  const credential = await AppleAuthentication.signInAsync({
    requestedScopes: [
      AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
      AppleAuthentication.AppleAuthenticationScope.EMAIL,
    ],
    nonce: hashedNonce,
  });
  if (!credential.identityToken) throw new Error('Apple did not return an identity token.');
  const { error } = await supabase.auth.signInWithIdToken({
    provider: 'apple',
    token: credential.identityToken,
    nonce: rawNonce,
  });
  if (error) throw error;
  const given = credential.fullName?.givenName;
  const family = credential.fullName?.familyName;
  return { suggestedName: [given, family].filter(Boolean).join(' ') || null };
}

export function isAppleCancel(err: unknown) {
  return (err as { code?: string })?.code === 'ERR_REQUEST_CANCELED';
}

export async function signOut() {
  await supabase.auth.signOut();
}

/**
 * Calls the delete-account Edge Function, which removes the auth user and all
 * personal data. Sign in with Apple users re-authenticate first so the server
 * can revoke their Apple tokens (App Store guideline 5.1.1(v)); cancelling the
 * Apple sheet cancels the deletion.
 */
export async function deleteAccount({ viaApple = false }: { viaApple?: boolean } = {}) {
  let appleAuthorizationCode: string | undefined;
  if (viaApple) {
    const credential = await AppleAuthentication.signInAsync({ requestedScopes: [] });
    appleAuthorizationCode = credential.authorizationCode ?? undefined;
  }
  const { error } = await supabase.functions.invoke('delete-account', {
    method: 'POST',
    body: appleAuthorizationCode ? { appleAuthorizationCode } : {},
  });
  if (error) throw error;
  await supabase.auth.signOut({ scope: 'local' });
}
