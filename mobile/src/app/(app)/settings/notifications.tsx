import { ScrollView } from 'react-native';
import { LoadingView } from '@/components/ui';
import { colors, spacing } from '@/theme/tokens';
import { Section, ToggleRow } from '@/features/settings/Rows';
import { useSettings, useUpdateSettings } from '@/features/settings/useSettings';
import type { UserSettings } from '@/lib/api/types';

const ITEMS: Array<{ key: keyof UserSettings; label: string; description?: string }> = [
  { key: 'notify_comments', label: 'Comments on your takes' },
  { key: 'notify_replies', label: 'Replies to your comments' },
  { key: 'notify_challenges', label: 'Challenges to your takes' },
  { key: 'notify_follows', label: 'New followers' },
  { key: 'notify_milestones', label: 'Rating milestones', description: 'When a take hits 10, 50, 100… ratings' },
  { key: 'notify_battles', label: 'Battles', description: 'Wins and big engagement on your battles' },
  { key: 'notify_daily_debate', label: 'Daily Debate' },
];

export default function NotificationSettings() {
  const settings = useSettings();
  const update = useUpdateSettings();
  if (!settings.data) return <LoadingView />;
  const s = settings.data;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ padding: spacing.lg }}>
      <Section title="Push">
        <ToggleRow label="Push notifications" description="You'll still see everything in the app." value={s.push_enabled} onChange={(v) => update.mutate({ push_enabled: v })} />
      </Section>
      <Section title="Notify me about">
        {ITEMS.map((i) => (
          <ToggleRow key={i.key} label={i.label} description={i.description} value={!!s[i.key]} onChange={(v) => update.mutate({ [i.key]: v })} />
        ))}
      </Section>
    </ScrollView>
  );
}
