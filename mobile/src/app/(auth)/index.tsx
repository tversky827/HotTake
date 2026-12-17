import { useEffect, useState } from 'react';
import { Alert, Linking, Platform, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import * as AppleAuthentication from 'expo-apple-authentication';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Button, Screen, Text, Wordmark } from '@/components/ui';
import { colors, radii, spacing } from '@/theme/tokens';
import { isAppleCancel, signInWithApple } from '@/features/auth/authApi';
import { useOnboardingDraft } from '@/features/onboarding/draftStore';
import { errorMessage } from '@/lib/errors';
import { legalUrls } from '@/lib/links';

const SAMPLE_TAKES = [
  { text: 'Breakfast for dinner is better than dinner.', score: '4.12' },
  { text: 'Group chats should have a 50-message daily limit.', score: '3.47' },
  { text: 'Airports are the most honest place on earth.', score: '2.88' },
];

export default function Welcome() {
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [busy, setBusy] = useState(false);
  const setSuggestedName = useOnboardingDraft((s) => s.setSuggestedName);

  useEffect(() => {
    if (Platform.OS === 'ios') AppleAuthentication.isAvailableAsync().then(setAppleAvailable).catch(() => {});
  }, []);

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={styles.hero}>
        <Animated.View entering={FadeInDown.duration(500)}>
          <Wordmark size={40} />
        </Animated.View>
        <Animated.View entering={FadeInDown.delay(120).duration(500)} style={{ gap: spacing.sm }}>
          <Text variant="display">Everybody has an opinion.</Text>
          <Text variant="display" tone="accent">
            Now everybody can rate it.
          </Text>
        </Animated.View>
        <View style={styles.samples}>
          {SAMPLE_TAKES.map((t, i) => (
            <Animated.View key={t.text} entering={FadeInDown.delay(260 + i * 90).duration(450)} style={styles.sample}>
              <Text variant="bodyStrong" style={{ flex: 1 }}>
                {t.text}
              </Text>
              <Text variant="heading" tone="accent">
                {t.score}
              </Text>
            </Animated.View>
          ))}
        </View>
      </View>

      <View style={styles.actions}>
        {appleAvailable ? (
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
            buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
            cornerRadius={27}
            style={{ height: 54, width: '100%', opacity: busy ? 0.6 : 1 }}
            onPress={async () => {
              if (busy) return;
              setBusy(true);
              try {
                const { suggestedName } = await signInWithApple();
                if (suggestedName) setSuggestedName(suggestedName);
              } catch (e) {
                if (!isAppleCancel(e)) Alert.alert('Sign in failed', errorMessage(e));
              } finally {
                setBusy(false);
              }
            }}
          />
        ) : null}
        <Button testID="auth-email" label="Continue with email" variant={appleAvailable ? 'secondary' : 'primary'} onPress={() => router.push('/(auth)/sign-up')} />
        <Button testID="auth-sign-in" label="I already have an account" variant="ghost" onPress={() => router.push('/(auth)/sign-in')} />
        <Text variant="caption" tone="tertiary" align="center">
          By continuing you agree to our{' '}
          <Text variant="caption" tone="secondary" onPress={() => Linking.openURL(legalUrls.terms)}>
            Terms
          </Text>
          ,{' '}
          <Text variant="caption" tone="secondary" onPress={() => Linking.openURL(legalUrls.privacy)}>
            Privacy Policy
          </Text>{' '}
          and{' '}
          <Text variant="caption" tone="secondary" onPress={() => Linking.openURL(legalUrls.guidelines)}>
            Community Guidelines
          </Text>
          . You must be 13 or older.
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { flex: 1, justifyContent: 'center', gap: spacing.xxl },
  samples: { gap: spacing.sm, marginTop: spacing.md },
  sample: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderLeftWidth: 3,
    borderLeftColor: colors.accent,
  },
  actions: { gap: spacing.md, paddingBottom: spacing.md },
});
