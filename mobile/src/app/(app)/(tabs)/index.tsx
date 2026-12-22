import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Chip, Screen, Wordmark } from '@/components/ui';
import { colors, spacing } from '@/theme/tokens';
import { PostList } from '@/features/posts/PostList';
import { api } from '@/lib/api';
import { qk } from '@/lib/queryClient';
import type { FeedType } from '@/lib/api/types';
import { DailyDebateBanner } from '@/features/debate/DailyDebateBanner';
import { ArenaButton } from '@/features/arena/ArenaEntry';

const FEEDS: Array<{ key: FeedType; label: string }> = [
  { key: 'for_you', label: 'For You' },
  { key: 'trending', label: 'Trending' },
  { key: 'following', label: 'Following' },
  { key: 'latest', label: 'Latest' },
];

const EMPTY: Record<FeedType, { title: string; message: string }> = {
  for_you: { title: 'No takes yet', message: 'Be the first to drop one.' },
  trending: { title: 'Nothing trending yet', message: 'Takes with lots of ratings and debate show up here.' },
  following: { title: 'Your Following feed is empty', message: 'Follow people whose takes you rate highly to see them here.' },
  latest: { title: 'No takes yet', message: 'Be the first to drop one.' },
};

/**
 * Home. Each feed is its own mounted list (lazy on first open) so switching
 * filters keeps each list's scroll position and cache.
 */
export default function Home() {
  const [active, setActive] = useState<FeedType>('for_you');
  const [mounted, setMounted] = useState<Set<FeedType>>(new Set(['for_you']));

  const select = (f: FeedType) => {
    setActive(f);
    setMounted((m) => (m.has(f) ? m : new Set(m).add(f)));
  };

  return (
    <Screen padded={false}>
      <View style={styles.header}>
        <Wordmark size={24} />
        <ArenaButton />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters} style={styles.filterBar}>
        {FEEDS.map((f) => (
          <Chip key={f.key} label={f.label} selected={active === f.key} onPress={() => select(f.key)} />
        ))}
      </ScrollView>
      <View style={{ flex: 1 }}>
        {FEEDS.map((f) =>
          mounted.has(f.key) ? (
            <View key={f.key} style={[StyleSheet.absoluteFill, { display: active === f.key ? 'flex' : 'none' }]}>
              <PostList
                queryKey={qk.feed(f.key)}
                fetchPage={(c) => api.getFeed(f.key, c)}
                source={`home_${f.key}`}
                header={f.key === 'for_you' ? <DailyDebateBanner /> : undefined}
                empty={{ ...EMPTY[f.key], actionLabel: f.key === 'following' ? 'Discover people' : 'Post a take', onAction: () => router.push(f.key === 'following' ? '/discover' : '/compose') }}
              />
            </View>
          ) : null,
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingTop: spacing.xs, paddingBottom: spacing.sm },
  filterBar: { flexGrow: 0, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  filters: { gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
});
