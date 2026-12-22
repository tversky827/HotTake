import { useEffect, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { Chip, Skeleton, Text } from '@/components/ui';
import { colors, radii, spacing } from '@/theme/tokens';
import { api } from '@/lib/api';
import { qk } from '@/lib/queryClient';
import type { ArenaSort } from '@/lib/api/types';
import { track } from '@/lib/analytics';
import { PostList } from '@/features/posts/PostList';
import { BattleCardView } from '@/features/battles/BattleCardView';
import { DebateCard } from '@/features/arena/DebateCard';
import { PersonalityTile } from '@/features/arena/PersonalityTile';
import { SectionHeader } from '@/features/arena/Section';
import { useArenaCategories, useMyPersonalityStatus } from '@/features/arena/hooks';

const SORTS: Array<{ key: ArenaSort; label: string; empty: string }> = [
  { key: 'trending', label: 'Trending', empty: 'Personality takes getting attention show up here.' },
  { key: 'discussed', label: 'Most Discussed', empty: 'Takes with the most comments and challenges.' },
  { key: 'controversial', label: 'Most Controversial', empty: 'Takes that split the room on agreement.' },
  { key: 'top', label: 'Highest Rated', empty: 'Takes need at least 3 ratings to qualify.' },
  { key: 'latest', label: 'Latest', empty: 'No personality takes yet.' },
];

/**
 * THE ARENA — where Verified Personalities post takes and debate head to head.
 * Reached from Home and Discover (no extra bottom tab).
 */
export default function Arena() {
  const [category, setCategory] = useState<number | null>(null);
  const [sub, setSub] = useState<number | null>(null);
  const [sort, setSort] = useState<ArenaSort>('trending');
  const cats = useArenaCategories();
  const status = useMyPersonalityStatus();
  const isPersonality = !!status.data?.is_personality;

  useEffect(() => track('arena_viewed'), []);

  const debates = useQuery({
    queryKey: qk.debates('active', category),
    queryFn: () => api.getDebates('active', { categoryId: category, limit: 10 }),
  });
  const people = useQuery({
    queryKey: qk.personalities('trending', category),
    queryFn: () => api.getPersonalities({ categoryId: category, sort: 'trending', limit: 12 }),
  });
  const battles = useQuery({
    queryKey: qk.personalityBattles(category),
    queryFn: () => api.getPersonalityBattles(category),
  });
  const popular = useQuery({
    queryKey: qk.debates('closed', category),
    queryFn: () => api.getDebates('closed', { categoryId: category, limit: 5 }),
  });

  const selected = cats.data?.find((c) => c.id === category) ?? null;
  const current = SORTS.find((s) => s.key === sort)!;

  const header = (
    <View>
      <View style={styles.hero}>
        <Text variant="micro" tone="accent" style={{ letterSpacing: 2 }}>
          HOT TAKE
        </Text>
        <Text variant="display">The Arena</Text>
        <Text tone="secondary">
          Verified personalities. Real takes. Head-to-head debates. You decide who’s right.
        </Text>
        {isPersonality ? (
          <View style={styles.heroActions}>
            <HeroButton icon="add" label="Start a debate" onPress={() => router.push('/arena/debate/new')} primary />
            <HeroButton icon="stats-chart" label="Analytics" onPress={() => router.push('/arena/analytics')} />
          </View>
        ) : null}
      </View>

      {/* Categories */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        <Chip label="All" selected={category == null} onPress={() => { setCategory(null); setSub(null); }} />
        {(cats.data ?? []).map((c) => (
          <CategoryChip key={c.id} label={c.name} color={c.color} selected={category === c.id} onPress={() => { setCategory(c.id); setSub(null); }} />
        ))}
      </ScrollView>
      {selected && selected.subcategories.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.chips, { paddingTop: 0 }]}>
          <SubChip label={`All ${selected.name}`} selected={sub == null} onPress={() => setSub(null)} />
          {selected.subcategories.map((s) => (
            <SubChip key={s.id} label={s.name} selected={sub === s.id} onPress={() => setSub(s.id)} />
          ))}
        </ScrollView>
      ) : null}
      {selected?.description ? (
        <Text variant="caption" tone="tertiary" style={{ paddingHorizontal: spacing.lg }}>
          {selected.description}
        </Text>
      ) : null}

      {/* Live debates */}
      <SectionHeader title="Live debates" action="All debates" onAction={() => router.push('/arena/debates')} />
      {debates.isPending ? (
        <RailSkeleton height={200} width={290} />
      ) : (debates.data ?? []).length === 0 ? (
        <EmptyRail text="No debates are live right now. Check back soon." />
      ) : (
        <FlatList
          horizontal
          data={debates.data}
          keyExtractor={(d) => d.id}
          renderItem={({ item }) => <DebateCard debate={item} compact />}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.rail}
        />
      )}

      {/* Trending personalities */}
      <SectionHeader title="Trending personalities" action="See all" onAction={() => router.push({ pathname: '/arena/personalities', params: category ? { category: String(category) } : {} })} />
      {people.isPending ? (
        <RailSkeleton height={150} width={168} />
      ) : (people.data ?? []).length === 0 ? (
        <EmptyRail text="No Verified Personalities here yet." />
      ) : (
        <FlatList
          horizontal
          data={people.data}
          keyExtractor={(p) => p.id}
          renderItem={({ item, index }) => <PersonalityTile p={item} rank={index + 1} />}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.rail}
        />
      )}

      {/* Personality battles */}
      {(battles.data ?? []).length > 0 ? (
        <>
          <SectionHeader title="Personality battles" action="All battles" onAction={() => router.push('/battles')} />
          {battles.data!.slice(0, 3).map((b) => (
            <BattleCardView key={b.id} battle={b} />
          ))}
        </>
      ) : null}

      {/* Popular finished debates */}
      {(popular.data ?? []).length > 0 ? (
        <>
          <SectionHeader title="Recent verdicts" />
          {popular.data!.slice(0, 3).map((d) => (
            <DebateCard key={d.id} debate={d} />
          ))}
        </>
      ) : null}

      {!isPersonality && status.data !== undefined ? (
        <Pressable style={styles.apply} onPress={() => router.push('/arena/apply')} accessibilityRole="button">
          <Ionicons name="mic-circle-outline" size={28} color={colors.text} />
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">Are you a public voice?</Text>
            <Text variant="caption" tone="secondary">
              {status.data?.application_status === 'pending' ? 'Your application is being reviewed.' : 'Apply to become a Verified Personality.'}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
        </Pressable>
      ) : null}

      {/* Takes */}
      <SectionHeader title="Arena takes" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.chips, { paddingTop: 0 }]}>
        {SORTS.map((s) => (
          <Chip key={s.key} label={s.label} selected={sort === s.key} onPress={() => setSort(s.key)} />
        ))}
      </ScrollView>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen options={{ title: '' }} />
      <PostList
        key={`${sort}-${category}-${sub}`}
        queryKey={qk.arenaFeed(sort, category, sub)}
        fetchPage={(c) => api.getArenaFeed(sort, c, { categoryId: category, subcategoryId: sub })}
        header={header}
        source={`arena_${sort}`}
        empty={{ title: 'Nothing here yet', message: current.empty }}
      />
    </View>
  );
}

function HeroButton({ icon, label, onPress, primary }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; primary?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.heroBtn, primary && { backgroundColor: colors.accent, borderColor: colors.accent }, pressed && { opacity: 0.8 }]}
      accessibilityRole="button"
    >
      <Ionicons name={icon} size={16} color={colors.text} />
      <Text variant="caption" style={{ fontWeight: '800' }}>
        {label}
      </Text>
    </Pressable>
  );
}

function CategoryChip({ label, color, selected, onPress }: { label: string; color: string | null; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={[styles.catChip, selected && { backgroundColor: colors.text, borderColor: colors.text }]}
    >
      <View style={[styles.dot, { backgroundColor: color ?? colors.borderStrong }]} />
      <Text variant="caption" style={{ fontWeight: '800', color: selected ? colors.bg : colors.text }}>
        {label}
      </Text>
    </Pressable>
  );
}

function SubChip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected }} style={[styles.subChip, selected && { borderColor: colors.accent }]}>
      <Text variant="caption" tone={selected ? 'accent' : 'secondary'} style={{ fontWeight: '700' }}>
        {label}
      </Text>
    </Pressable>
  );
}

function RailSkeleton({ height, width }: { height: number; width: number }) {
  return (
    <View style={[styles.rail, { flexDirection: 'row' }]}>
      {[0, 1].map((i) => (
        <Skeleton key={i} width={width} height={height} radius={radii.lg} />
      ))}
    </View>
  );
}

function EmptyRail({ text }: { text: string }) {
  return (
    <View style={styles.emptyRail}>
      <Text variant="caption" tone="tertiary">
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.lg, gap: spacing.xs },
  heroActions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  heroBtn: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.xs, height: 36, paddingHorizontal: spacing.lg,
    borderRadius: radii.md, borderWidth: 1, borderColor: colors.border,
  },
  chips: { gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  catChip: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.xs, height: 34, paddingHorizontal: spacing.md,
    borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  subChip: { height: 30, paddingHorizontal: spacing.md, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, justifyContent: 'center' },
  rail: { gap: spacing.md, paddingHorizontal: spacing.lg },
  emptyRail: {
    marginHorizontal: spacing.lg, padding: spacing.lg, borderRadius: radii.lg, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border,
  },
  apply: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md, margin: spacing.lg, marginBottom: 0, padding: spacing.lg,
    borderRadius: radii.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
  },
});
