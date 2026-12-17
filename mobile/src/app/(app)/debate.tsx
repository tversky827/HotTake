import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Badge, Button, Chip, EmptyState, ErrorState, LoadingView, Text } from '@/components/ui';
import { colors, radii, spacing } from '@/theme/tokens';
import { api } from '@/lib/api';
import type { DailyDebate, Stance } from '@/lib/api/types';
import { qk } from '@/lib/queryClient';
import { errorMessage } from '@/lib/errors';
import { compactNumber } from '@/lib/format';
import { PostList } from '@/features/posts/PostList';

const FILTERS: Array<{ key: Stance | null; label: string }> = [
  { key: null, label: 'All' },
  { key: 'agree', label: 'Agree' },
  { key: 'disagree', label: 'Disagree' },
  { key: 'nuanced', label: "It's complicated" },
];

/** Today's question, how people are splitting, and the best answers on each side. */
export default function DailyDebateScreen() {
  const [stance, setStance] = useState<Stance | null>(null);
  const debate = useQuery({ queryKey: qk.dailyDebate, queryFn: api.getDailyDebate });

  if (debate.isPending) return <LoadingView />;
  if (debate.isError) return <ErrorState message={errorMessage(debate.error)} onRetry={() => debate.refetch()} />;
  if (!debate.data) {
    return <EmptyState icon="megaphone-outline" title="No debate today" message="A new question is posted every day. Check back soon." />;
  }
  const d = debate.data;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <PostList
        key={`debate-${d.id}-${stance}`}
        queryKey={qk.dailyDebatePosts(d.id, stance)}
        fetchPage={(c) => api.getDailyDebatePosts(d.id, stance, c)}
        source="daily_debate"
        header={
          <View>
            <DebateHeader debate={d} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
              {FILTERS.map((f) => (
                <Chip key={f.label} label={f.label} selected={stance === f.key} onPress={() => setStance(f.key)} />
              ))}
            </ScrollView>
          </View>
        }
        empty={{ title: 'No answers yet', message: d.my_post_id ? 'Yours is in. Check back as others weigh in.' : 'Be the first to take a side.' }}
      />
    </View>
  );
}

function DebateHeader({ debate: d }: { debate: DailyDebate }) {
  const total = Number(d.agree_count) + Number(d.disagree_count) + Number(d.nuanced_count);
  const pct = (n: number) => (total ? Math.round((Number(n) / total) * 100) : 0);
  const rows: Array<[string, number, string]> = [
    ['Agree', Number(d.agree_count), colors.rating[5]],
    ['Disagree', Number(d.disagree_count), colors.rating[1]],
    ["It's complicated", Number(d.nuanced_count), colors.rating[3]],
  ];
  return (
    <View style={styles.header}>
      <View style={{ flexDirection: 'row', gap: spacing.xs }}>
        <Badge label="TODAY" tone="accent" />
        {d.is_sponsored && d.sponsor_name ? <Badge label={`Sponsored · ${d.sponsor_name}`} tone="warning" /> : null}
      </View>
      <Text variant="title">{d.question}</Text>
      {d.description ? <Text tone="secondary">{d.description}</Text> : null}

      {total > 0 ? (
        <View style={{ gap: spacing.sm }}>
          <View style={styles.split}>
            {rows.map(([label, n, color]) => (n > 0 ? <View key={label} style={{ flex: n, backgroundColor: color }} /> : null))}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
            {rows.map(([label, n, color]) => (
              <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
                <View style={[styles.dot, { backgroundColor: color }]} />
                <Text variant="caption" tone="secondary">
                  {label} {pct(n)}%
                </Text>
              </View>
            ))}
          </View>
          <Text variant="caption" tone="tertiary">
            {compactNumber(total)} {total === 1 ? 'person has' : 'people have'} weighed in
          </Text>
        </View>
      ) : null}

      {d.my_post_id ? (
        <Button label="See your answer" variant="secondary" onPress={() => router.push(`/post/${d.my_post_id}`)} />
      ) : (
        <Button label="Take a side" onPress={() => router.push({ pathname: '/compose', params: { debate: d.id } })} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { padding: spacing.lg, gap: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  split: { flexDirection: 'row', height: 10, borderRadius: radii.pill, overflow: 'hidden', backgroundColor: colors.surface, gap: 2 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  filters: { gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
});
