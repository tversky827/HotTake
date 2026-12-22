import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import { Button, Text } from '@/components/ui';
import { colors, radii, spacing } from '@/theme/tokens';
import { api } from '@/lib/api';
import { qk } from '@/lib/queryClient';
import { compactNumber, formatRating } from '@/lib/format';
import type { ProfileCard } from '@/lib/api/types';
import { agreementSplit } from './agreementMath';
import { PersonalityBadge } from './PersonalityBadge';
import { useMyPersonalityStatus } from './hooks';

export function usePersonalityDetail(p: ProfileCard) {
  return useQuery({ queryKey: qk.personality(p.id), queryFn: () => api.getPersonality(p.id), enabled: p.is_personality });
}

const host = (url: string) => url.replace(/^https:\/\//, '').replace(/\/.*$/, '');

/** Arena block on a Verified Personality's profile. */
export function PersonalityHeader({ profile: p }: { profile: ProfileCard }) {
  const detail = usePersonalityDetail(p);
  const viewer = useMyPersonalityStatus();
  const d = detail.data;
  if (!p.is_personality) return null;
  const split = d ? agreementSplit({ agree_count: d.agree_total, disagree_count: d.disagree_total, undecided_count: d.undecided_total }) : null;

  return (
    <View style={{ gap: spacing.md }}>
      <View style={{ gap: spacing.xs }}>
        <PersonalityBadge label />
        {d && (d.public_role || d.affiliation) ? (
          <Text variant="bodyStrong" tone="secondary">
            {[d.public_role, d.affiliation].filter(Boolean).join(' · ')}
          </Text>
        ) : null}
      </View>

      {d && d.categories.length > 0 ? (
        <View style={styles.row}>
          {d.categories.map((c) => (
            <View key={c.id} style={styles.cat}>
              <View style={[styles.dot, { backgroundColor: c.color ?? colors.borderStrong }]} />
              <Text variant="caption" style={{ fontWeight: '700' }}>{c.name}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {d && d.links.length > 0 ? (
        <View style={styles.row}>
          {d.links.map((l) => (
            <Pressable
              key={l.url}
              onPress={() => WebBrowser.openBrowserAsync(l.url).catch(() => {})}
              style={styles.link}
              accessibilityRole="link"
              accessibilityLabel={`Open ${l.label ?? host(l.url)}`}
            >
              <Ionicons name="link" size={13} color={colors.accent} />
              <Text variant="caption" tone="accent" numberOfLines={1}>{l.label ?? host(l.url)}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {d ? (
        <View style={styles.verdict}>
          <Text variant="micro" tone="tertiary">PEOPLE’S VERDICT</Text>
          <View style={styles.verdictRow}>
            <View style={{ gap: 2 }}>
              <Text variant="title">{formatRating(d.avg_quality)}</Text>
              <Text variant="caption" tone="tertiary">Take Quality · {compactNumber(d.ratings_received)}</Text>
            </View>
            <View style={{ flex: 1, gap: spacing.xs }}>
              {split && split.total > 0 ? (
                <>
                  <View style={styles.bar}>
                    {split.agree > 0 ? <View style={{ flex: split.agree, backgroundColor: colors.text }} /> : null}
                    {split.undecided > 0 ? <View style={{ flex: split.undecided, backgroundColor: colors.borderStrong }} /> : null}
                    {split.disagree > 0 ? <View style={{ flex: split.disagree, backgroundColor: colors.accent }} /> : null}
                  </View>
                  <Text variant="caption" tone="tertiary">
                    {split.agree}% agree · {split.disagree}% disagree · {compactNumber(split.total)} votes
                  </Text>
                </>
              ) : (
                <Text variant="caption" tone="tertiary">No agreement votes yet</Text>
              )}
            </View>
          </View>
          <View style={styles.verdictRow}>
            <Text variant="caption" tone="secondary">{compactNumber(d.debate_count)} debates</Text>
            <Text variant="caption" tone="secondary">{compactNumber(d.battle_count)} battles</Text>
            <Text variant="caption" tone="secondary">{compactNumber(d.take_count)} takes</Text>
          </View>
        </View>
      ) : null}

      {p.is_me ? (
        <View style={styles.row}>
          <Button label="Arena profile" icon={<Ionicons name="create-outline" size={16} color={colors.text} />} variant="outline" size="sm" fullWidth={false} onPress={() => router.push('/arena/edit')} />
          <Button label="Analytics" icon={<Ionicons name="stats-chart" size={16} color={colors.text} />} variant="outline" size="sm" fullWidth={false} onPress={() => router.push('/arena/analytics')} />
          <Button label="Start a debate" size="sm" fullWidth={false} onPress={() => router.push('/arena/debate/new')} />
        </View>
      ) : viewer.data?.is_personality && !p.i_blocked ? (
        <Button
          label="Challenge to a debate"
          variant="outline"
          size="sm"
          fullWidth={false}
          onPress={() => router.push({ pathname: '/arena/debate/new', params: { opponent: p.id } })}
        />
      ) : null}
      <Text variant="micro" tone="tertiary">
        The badge confirms identity. It isn’t an endorsement by Hot Take.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  cat: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.sm, height: 26, borderRadius: radii.sm, borderWidth: 1, borderColor: colors.border },
  dot: { width: 7, height: 7, borderRadius: 4 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 3, maxWidth: 200 },
  verdict: { padding: spacing.md, gap: spacing.sm, borderRadius: radii.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  verdictRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, justifyContent: 'space-between' },
  bar: { flexDirection: 'row', height: 6, borderRadius: 3, overflow: 'hidden', gap: 2 },
});
