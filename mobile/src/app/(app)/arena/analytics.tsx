import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Chip, ErrorState, LoadingView, Text } from '@/components/ui';
import { colors, radii, spacing } from '@/theme/tokens';
import { api } from '@/lib/api';
import { qk } from '@/lib/queryClient';
import { errorMessage } from '@/lib/errors';
import { compactNumber, formatRating } from '@/lib/format';
import { agreementSplit } from '@/features/arena/agreementMath';
import type { PersonalityAnalytics } from '@/lib/api/types';

const PERIODS = [7, 30, 90] as const;

/**
 * Private analytics for a Verified Personality. Only numbers the backend
 * actually records — there are no view/impression counts, so none are shown.
 */
export default function Analytics() {
  const [days, setDays] = useState<(typeof PERIODS)[number]>(30);
  const q = useQuery({ queryKey: qk.personalityAnalytics(days), queryFn: () => api.getPersonalityAnalytics(days) });

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen options={{ title: 'Your analytics' }} />
      <View style={styles.periods}>
        {PERIODS.map((p) => (
          <Chip key={p} label={`${p} days`} selected={days === p} onPress={() => setDays(p)} />
        ))}
      </View>
      {q.isPending ? (
        <LoadingView />
      ) : q.isError ? (
        <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
      ) : (
        <ScrollView
          contentContainerStyle={styles.wrap}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={colors.accent} />}
        >
          <Body a={q.data} />
        </ScrollView>
      )}
    </View>
  );
}

function Body({ a }: { a: PersonalityAnalytics }) {
  const split = agreementSplit({ agree_count: a.agree, disagree_count: a.disagree, undecided_count: a.undecided });
  const daily = a.daily ?? [];
  const series = daily.map((d) => d.ratings + d.agreement_votes + d.comments);
  const max = Math.max(1, ...series);
  return (
    <>
      <View style={styles.grid}>
        <Stat label="Followers" value={compactNumber(a.followers_total)} sub={`+${compactNumber(a.followers_gained)} in ${a.days}d`} />
        <Stat label="Take Quality" value={formatRating(a.avg_quality)} sub={`${compactNumber(a.ratings_total)} ratings`} />
        <Stat label="Takes posted" value={compactNumber(a.posts_in_period)} sub={`last ${a.days} days`} />
        <Stat label="Engagement / take" value={a.engagement_per_post == null ? '—' : String(a.engagement_per_post)} sub="ratings, votes, comments, shares" />
        <Stat label="Comments" value={compactNumber(a.comments_total)} sub={`${compactNumber(a.challenges_total)} challenges`} />
        <Stat label="Shares" value={compactNumber(a.shares_total)} sub="all time" />
        <Stat label="Debates" value={compactNumber(a.debates_participated)} sub={`${compactNumber(a.debates_won)} won`} />
        <Stat label="Invitations" value={compactNumber(a.debate_invites)} sub={`last ${a.days} days`} />
      </View>

      <Card title="Agreement on your takes">
        {split.total === 0 ? (
          <Text variant="caption" tone="tertiary">No agreement votes yet.</Text>
        ) : (
          <>
            <View style={styles.bar}>
              {split.agree > 0 ? <View style={{ flex: split.agree, backgroundColor: colors.text }} /> : null}
              {split.undecided > 0 ? <View style={{ flex: split.undecided, backgroundColor: colors.borderStrong }} /> : null}
              {split.disagree > 0 ? <View style={{ flex: split.disagree, backgroundColor: colors.accent }} /> : null}
            </View>
            <View style={styles.between}>
              <Text variant="caption" style={{ fontWeight: '800' }}>{split.agree}% agree</Text>
              <Text variant="caption" tone="tertiary">{split.undecided}% undecided</Text>
              <Text variant="caption" tone="accent" style={{ fontWeight: '800' }}>{split.disagree}% disagree</Text>
            </View>
            <Text variant="caption" tone="tertiary">{compactNumber(split.total)} votes in total. Individual votes are private.</Text>
          </>
        )}
      </Card>

      <Card title={`Daily engagement · last ${a.days} days`}>
        <View style={styles.chart} accessibilityLabel={`Daily engagement, peak ${max} per day`}>
          {series.map((v, i) => (
            <View key={daily[i].day} style={styles.col}>
              <View style={[styles.colFill, { height: `${Math.max(2, (v / max) * 100)}%`, backgroundColor: v === 0 ? colors.surfaceAlt : colors.accent }]} />
            </View>
          ))}
        </View>
        <View style={styles.between}>
          <Text variant="micro" tone="tertiary">{daily[0]?.day ?? ''}</Text>
          <Text variant="micro" tone="tertiary">peak {max}/day</Text>
          <Text variant="micro" tone="tertiary">{daily[daily.length - 1]?.day ?? ''}</Text>
        </View>
        <Text variant="caption" tone="tertiary">Ratings + agreement votes + comments on your takes, per day.</Text>
      </Card>

      <Card title="Top takes this period">
        {a.top_posts.length === 0 ? (
          <Text variant="caption" tone="tertiary">Post a take to see how it performs.</Text>
        ) : (
          a.top_posts.map((p) => (
            <Pressable key={p.id} onPress={() => router.push(`/post/${p.id}`)} style={styles.top} accessibilityRole="button">
              <Text numberOfLines={2}>{p.body}</Text>
              <Text variant="caption" tone="tertiary">
                {formatRating(p.avg_rating)} quality · {compactNumber(p.rating_count)} ratings · {compactNumber(p.agree_count + p.disagree_count + p.undecided_count)} agreement votes · {compactNumber(p.comment_count)} comments
              </Text>
            </Pressable>
          ))
        )}
      </Card>

      <Text variant="caption" tone="tertiary">
        Hot Take doesn’t track views or impressions, so they aren’t shown. Every number here comes from real activity on your takes.
      </Text>
    </>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <View style={styles.stat}>
      <Text variant="micro" tone="tertiary">{label.toUpperCase()}</Text>
      <Text variant="title">{value}</Text>
      <Text variant="caption" tone="tertiary" numberOfLines={2}>{sub}</Text>
    </View>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.card}>
      <Text variant="micro" tone="secondary">{title.toUpperCase()}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  periods: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  wrap: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.huge },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  stat: { width: '48.8%', padding: spacing.md, gap: 2, borderRadius: radii.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  card: { padding: spacing.lg, gap: spacing.md, borderRadius: radii.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  bar: { flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', gap: 2 },
  between: { flexDirection: 'row', justifyContent: 'space-between' },
  chart: { flexDirection: 'row', alignItems: 'flex-end', height: 100, gap: 2 },
  col: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  colFill: { borderTopLeftRadius: 2, borderTopRightRadius: 2 },
  top: { gap: 2, paddingVertical: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
