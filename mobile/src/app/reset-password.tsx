import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button, Screen, Text, TextField } from '@/components/ui';
import { spacing } from '@/theme/tokens';
import { resetSchema } from '@/features/auth/schemas';
import { updatePassword } from '@/features/auth/authApi';
import { useAuthStore } from '@/features/auth/authStore';
import { errorMessage } from '@/lib/errors';

export default function ResetPassword() {
  const setRecovering = useAuthStore((s) => s.setRecovering);
  const [formError, setFormError] = useState<string | null>(null);
  const { control, handleSubmit, formState } = useForm<z.infer<typeof resetSchema>>({
    resolver: zodResolver(resetSchema),
    defaultValues: { password: '', confirm: '' },
  });

  const onSubmit = handleSubmit(async (v) => {
    setFormError(null);
    try {
      await updatePassword(v.password);
      setRecovering(false);
      router.replace('/');
    } catch (e) {
      setFormError(errorMessage(e));
    }
  });

  return (
    <Screen scroll keyboard edges={['top', 'bottom']}>
      <View style={{ gap: spacing.lg, paddingTop: spacing.huge }}>
        <Text variant="title">Choose a new password</Text>
        <Controller
          control={control}
          name="password"
          render={({ field, fieldState }) => (
            <TextField label="New password" secureTextEntry textContentType="newPassword" value={field.value} onChangeText={field.onChange} error={fieldState.error?.message} />
          )}
        />
        <Controller
          control={control}
          name="confirm"
          render={({ field, fieldState }) => (
            <TextField label="Confirm password" secureTextEntry textContentType="newPassword" value={field.value} onChangeText={field.onChange} error={fieldState.error?.message} />
          )}
        />
        {formError ? <Text tone="danger">{formError}</Text> : null}
        <Button label="Save password" loading={formState.isSubmitting} onPress={() => void onSubmit()} />
      </View>
    </Screen>
  );
}
