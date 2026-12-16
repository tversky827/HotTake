import { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button, Sheet, Text, TextField } from '@/components/ui';
import { colors, radii, spacing } from '@/theme/tokens';
import { api } from '@/lib/api';
import type { ReportReason, ReportTarget } from '@/lib/api/types';
import { errorMessage } from '@/lib/errors';
import { haptics } from '@/lib/haptics';

const REASONS: Array<{ value: ReportReason; label: string }> = [
  { value: 'harassment', label: 'Harassment or bullying' },
  { value: 'hate', label: 'Hate or discriminatory content' },
  { value: 'violence', label: 'Threats or violence' },
  { value: 'spam', label: 'Spam' },
  { value: 'sexual', label: 'Sexual content' },
  { value: 'impersonation', label: 'Impersonation' },
  { value: 'personal_info', label: 'Sharing personal information' },
  { value: 'other', label: 'Something else' },
];

type Props = {
  visible: boolean;
  onClose: () => void;
  target: ReportTarget;
  targetId: string;
  onReported?: () => void;
};

export function ReportSheet({ visible, onClose, target, targetId, onReported }: Props) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [sending, setSending] = useState(false);

  const close = () => {
    setReason(null);
    setDetails('');
    onClose();
  };

  const submit = async () => {
    if (!reason) return;
    setSending(true);
    try {
      await api.report(target, targetId, reason, details.trim() || undefined);
      haptics.success();
      close();
      onReported?.();
      Alert.alert('Thanks for reporting', "Our moderators will review it. We won't tell anyone you reported this.");
    } catch (e) {
      Alert.alert("Couldn't send report", errorMessage(e));
    } finally {
      setSending(false);
    }
  };

  return (
    <Sheet visible={visible} onClose={close} title={`Report ${target === 'post' ? 'take' : target}`}>
      <View style={{ gap: spacing.xs }}>
        {REASONS.map((r) => (
          <Pressable
            key={r.value}
            onPress={() => setReason(r.value)}
            style={[styles.reason, reason === r.value && styles.reasonSelected]}
            accessibilityRole="radio"
            accessibilityState={{ checked: reason === r.value }}
          >
            <Text variant="bodyStrong">{r.label}</Text>
            <Ionicons name={reason === r.value ? 'radio-button-on' : 'radio-button-off'} size={20} color={reason === r.value ? colors.accent : colors.textTertiary} />
          </Pressable>
        ))}
      </View>
      {reason ? (
        <View style={{ gap: spacing.md, marginTop: spacing.md }}>
          <TextField placeholder="Add details (optional)" value={details} onChangeText={setDetails} maxLength={1000} multiline style={{ minHeight: 60 }} />
          <Button label="Submit report" variant="danger" loading={sending} onPress={submit} />
        </View>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  reason: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
  },
  reasonSelected: { backgroundColor: colors.surfaceAlt },
});
