import { useState } from 'react';
import { Alert, Linking, View } from 'react-native';
import { Button, Screen, Text, TextField } from '@/components/ui';
import { spacing } from '@/theme/tokens';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/errors';
import { SUPPORT_EMAIL } from '@/lib/links';
import { signOut } from './authApi';

/** Shown to banned accounts: explains the ban and offers an appeal + support. */
export function AccountBlockedScreen({ status }: { status: 'banned' | 'deleted' }) {
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  return (
    <Screen scroll keyboard>
      <View style={{ gap: spacing.lg, paddingTop: spacing.huge }}>
        <Text variant="title">{status === 'banned' ? 'This account has been banned' : 'This account was deleted'}</Text>
        <Text tone="secondary">
          Accounts are banned for serious or repeated violations of our Community Guidelines. If you think this was a mistake, you can
          appeal below and a moderator will review it.
        </Text>
        {status === 'banned' && !sent ? (
          <>
            <TextField
              label="Your appeal"
              value={message}
              onChangeText={setMessage}
              multiline
              numberOfLines={5}
              style={{ minHeight: 110 }}
              placeholder="Explain why the ban should be reviewed…"
              maxLength={2000}
            />
            <Button
              label="Send appeal"
              loading={sending}
              disabled={message.trim().length < 10}
              onPress={async () => {
                setSending(true);
                try {
                  await api.submitAppeal(message.trim());
                  setSent(true);
                } catch (e) {
                  Alert.alert('Could not send appeal', errorMessage(e));
                } finally {
                  setSending(false);
                }
              }}
            />
          </>
        ) : null}
        {sent ? <Text tone="success">Appeal sent. We'll review it as soon as possible.</Text> : null}
        <Button label="Contact support" variant="secondary" onPress={() => Linking.openURL(`mailto:${SUPPORT_EMAIL}`)} />
        <Button label="Sign out" variant="ghost" onPress={signOut} />
      </View>
    </Screen>
  );
}
