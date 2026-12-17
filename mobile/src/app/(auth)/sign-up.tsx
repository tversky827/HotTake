import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Screen, Text, TextField } from '@/components/ui';
import { spacing } from '@/theme/tokens';
import { signUpSchema, type SignUpValues } from '@/features/auth/schemas';
import { signUpWithEmail } from '@/features/auth/authApi';
import { errorMessage } from '@/lib/errors';
import { track } from '@/lib/analytics';

export default function SignUp() {
  const [formError, setFormError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const { control, handleSubmit, formState } = useForm<SignUpValues>({
    resolver: zodResolver(signUpSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = handleSubmit(async (v) => {
    setFormError(null);
    try {
      const { needsConfirmation } = await signUpWithEmail(v.email, v.password);
      track('account_created', { method: 'email' });
      if (needsConfirmation) setSentTo(v.email);
    } catch (e) {
      setFormError(errorMessage(e));
    }
  });

  if (sentTo) {
    return (
      <Screen edges={['top', 'bottom']}>
        <View style={{ gap: spacing.lg, paddingTop: spacing.huge * 1.5 }}>
          <Text variant="title">Check your email</Text>
          <Text tone="secondary">
            We sent a confirmation link to {sentTo}. Open it on this phone to finish creating your account.
          </Text>
          <Button label="Back to sign in" variant="secondary" onPress={() => router.replace('/(auth)/sign-in')} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen scroll keyboard edges={['top', 'bottom']}>
      <View style={{ gap: spacing.lg, paddingTop: spacing.huge * 1.5 }}>
        <Text variant="title">Create your account</Text>
        <Controller
          control={control}
          name="email"
          render={({ field, fieldState }) => (
            <TextField
              label="Email"
              testID="signup-email"
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              textContentType="emailAddress"
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              error={fieldState.error?.message}
            />
          )}
        />
        <Controller
          control={control}
          name="password"
          render={({ field, fieldState }) => (
            <TextField
              label="Password"
              testID="signup-password"
              secureTextEntry
              autoComplete="new-password"
              textContentType="newPassword"
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              onSubmitEditing={() => void onSubmit()}
              hint="At least 8 characters, with a letter and a number."
              error={fieldState.error?.message}
            />
          )}
        />
        {formError ? <Text tone="danger">{formError}</Text> : null}
        <Button testID="signup-submit" label="Create account" loading={formState.isSubmitting} onPress={() => void onSubmit()} />
      </View>
    </Screen>
  );
}
