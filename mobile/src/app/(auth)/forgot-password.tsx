import { useState } from 'react';
import { View } from 'react-native';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button, Screen, Text, TextField } from '@/components/ui';
import { spacing } from '@/theme/tokens';
import { forgotSchema } from '@/features/auth/schemas';
import { sendPasswordReset } from '@/features/auth/authApi';
import { errorMessage } from '@/lib/errors';

export default function ForgotPassword() {
  const [sent, setSent] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const { control, handleSubmit, formState } = useForm<z.infer<typeof forgotSchema>>({
    resolver: zodResolver(forgotSchema),
    defaultValues: { email: '' },
  });

  const onSubmit = handleSubmit(async (v) => {
    setFormError(null);
    try {
      await sendPasswordReset(v.email);
      setSent(true);
    } catch (e) {
      setFormError(errorMessage(e));
    }
  });

  return (
    <Screen scroll keyboard edges={['top', 'bottom']}>
      <View style={{ gap: spacing.lg, paddingTop: spacing.huge * 1.5 }}>
        <Text variant="title">Reset your password</Text>
        {sent ? (
          // Same message whether or not the email exists (no account enumeration).
          <Text tone="secondary">If an account exists for that email, a reset link is on its way. Open it on this phone.</Text>
        ) : (
          <>
            <Controller
              control={control}
              name="email"
              render={({ field, fieldState }) => (
                <TextField
                  label="Email"
                  autoCapitalize="none"
                  keyboardType="email-address"
                  textContentType="emailAddress"
                  value={field.value}
                  onChangeText={field.onChange}
                  onBlur={field.onBlur}
                  error={fieldState.error?.message}
                />
              )}
            />
            {formError ? <Text tone="danger">{formError}</Text> : null}
            <Button label="Send reset link" loading={formState.isSubmitting} onPress={() => void onSubmit()} />
          </>
        )}
      </View>
    </Screen>
  );
}
