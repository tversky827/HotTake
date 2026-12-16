import { Alert, ScrollView, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Avatar, Button, LoadingView, Text } from '@/components/ui';
import { colors, spacing } from '@/theme/tokens';
import { Section } from '@/features/settings/Rows';
import { api } from '@/lib/api';
import type { UserListItem } from '@/lib/api/types';
import { qk } from '@/lib/queryClient';
import { errorMessage } from '@/lib/errors';

export default function BlockedAndMuted() {
  const qc = useQueryClient();
  const blocked = useQuery({ queryKey: qk.blocked, queryFn: api.getBlocked });
  const muted = useQuery({ queryKey: qk.muted, queryFn: api.getMuted });

  const undo = async (fn: () => Promise<void>) => {
    try {
      await fn();
      await Promise.all([qc.invalidateQueries({ queryKey: qk.blocked }), qc.invalidateQueries({ queryKey: qk.muted }), qc.invalidateQueries({ queryKey: ['feed'] })]);
    } catch (e) {
      Alert.alert('Something went wrong', errorMessage(e));
    }
  };

  if (blocked.isPending || muted.isPending) return <LoadingView />;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ padding: spacing.lg }}>
      <Section title="Blocked">
        <List items={blocked.data ?? []} empty="You haven't blocked anyone." action="Unblock" onAction={(u) => undo(() => api.unblock(u.id))} />
      </Section>
      <Section title="Muted">
        <List items={muted.data ?? []} empty="You haven't muted anyone." action="Unmute" onAction={(u) => undo(() => api.unmute(u.id))} />
      </Section>
    </ScrollView>
  );
}

function List({ items, empty, action, onAction }: { items: UserListItem[]; empty: string; action: string; onAction: (u: UserListItem) => void }) {
  if (items.length === 0) {
    return (
      <Text tone="tertiary" style={{ padding: spacing.lg }}>
        {empty}
      </Text>
    );
  }
  return (
    <>
      {items.map((u) => (
        <View key={u.id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md }}>
          <Avatar path={u.avatar_path} name={u.display_name ?? u.username} size={36} />
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">{u.display_name ?? u.username}</Text>
            <Text variant="caption" tone="tertiary">
              @{u.username}
            </Text>
          </View>
          <Button label={action} variant="outline" size="sm" fullWidth={false} onPress={() => onAction(u)} />
        </View>
      ))}
    </>
  );
}
