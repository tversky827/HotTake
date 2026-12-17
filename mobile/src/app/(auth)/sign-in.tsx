import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Screen, Text, TextField } from '@/components/ui';
import { spacing } from '@/theme/tokens';
import { signInSchema, type SignInValues } from '@/features/auth/schemas';
import { signInWithEmail } from '@/features/auth/authApi';
import { errorMessage } from '@/lib/errors';

export default function SignIn() {
  const [formError, setFormError] = useState<string | null>(null);
  const { control, handleSubmit, formState } = useForm<SignInValues>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = handleSubmit(async (v) => {
    setFormError(null);
    try {
      await signInWithEmail(v.email, v.password);
      // AuthGate routes onward once the session lands.
    } catch (e) {
      setFormError(/invalid login/i.test(errorMessage(e)) ? 'Wrong email or password.' : errorMessage(e));
    }
  });

  return (
    <Screen scroll keyboard edges={['top', 'bottom']}>
      <View style={{ gap: spacing.lg, paddingTop: spacing.huge * 1.5 }}>
        <Text variant="title">Welcome back</Text>
        <Controller
          control={control}
          name="email"
          render={({ field, fieldState }) => (
            <TextField
              label="Email"
              testID="signin-email"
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
              testID="signin-password"
              secureTextEntry
              autoComplete="current-password"
              textContentType="password"
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              onSubmitEditing={() => void onSubmit()}
              returnKeyType="go"
              error={fieldState.error?.message}
            />
          )}
        />
        {formError ? <Text tone="danger">{formError}</Text> : null}
        <Button testID="signin-submit" label="Sign in" loading={formState.isSubmitting} onPress={() => void onSubmit()} />
        <Button label="Forgot password?" variant="ghost" onPress={() => router.push('/(auth)/forgot-password')} />
      </View>
    </Screen>
  );
}
