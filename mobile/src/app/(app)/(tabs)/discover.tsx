import { useEffect, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Chip, Screen, Text, TextField, VerifiedBadge } from '@/components/ui';
import { colors, spacing } from '@/theme/tokens';
import { api } from '@/lib/api';
import { qk } from '@/lib/queryClient';
import type { DiscoverList } from '@/lib/api/types';
import { PostList } from '@/features/posts/PostList';
import { useCategories } from '@/features/posts/useCategories';
import { CompeteRow } from '@/features/arena/CompeteRow';
import { ArenaHero } from '@/features/arena/ArenaEntry';

const LISTS: Array<{ key: DiscoverList; label: string; empty: string }> = [
  { key: 'trending', label: 'Trending', empty: 'Takes getting unusual engagement show up here.' },
  { key: 'controversial', label: 'Most Controversial', empty: 'Takes need at least 10 ratings with a split verdict to land here.' },
  { key: 'top_rated', label: 'Highest Rated', empty: 'Takes need at least 10 ratings to qualify.' },
  { key: 'newest', label: 'Newest', empty: 'Nothing here yet.' },
];

function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export default function Discover() {
  const [list, setList] = useState<DiscoverList>('trending');
  const [category, setCategory] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const q = useDebounced(query.trim());
  const categories = useCategories();
  const searching = q.length >= 2;

  const users = useQuery({ queryKey: qk.search(q, 'users'), queryFn: () => api.searchUsers(q), enabled: searching });

  return (
    <Screen padded={false}>
      <View style={styles.searchWrap}>
        <TextField
          placeholder="Search takes and people"
          value={query}
          onChangeText={setQuery}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          clearButtonMode="while-editing"
          right={<Ionicons name="search" size={18} color={colors.textTertiary} />}
        />
      </View>

      {searching ? (
        <PostList
          key={`search-${q}`}
          queryKey={qk.search(q, 'posts')}
          fetchPage={(c) => api.searchPosts(q, c)}
          header={
            users.data && users.data.length > 0 ? (
              <View style={styles.people}>
                <Text variant="micro" tone="tertiary" style={{ paddingHorizontal: spacing.lg }}>
                  PEOPLE
                </Text>
                <FlatList
                  horizontal
                  data={users.data}
                  keyExtractor={(u) => u.id}
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: spacing.lg, paddingHorizontal: spacing.lg }}
                  renderItem={({ item }) => (
                    <Pressable style={styles.person} onPress={() => router.push(`/user/${item.username}`)} accessibilityRole="button">
                      <Avatar path={item.avatar_path} name={item.display_name ?? item.username} size={52} />
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                        <Text variant="caption" numberOfLines={1} style={{ maxWidth: 72 }}>
                          @{item.username}
                        </Text>
                        {item.is_verified ? <VerifiedBadge size={11} /> : null}
                      </View>
                    </Pressable>
                  )}
                />
                <Text variant="micro" tone="tertiary" style={{ paddingHorizontal: spacing.lg, marginTop: spacing.md }}>
                  TAKES
                </Text>
              </View>
            ) : undefined
          }
          empty={{ title: 'No results', message: `Nothing matched "${q}".` }}
        />
      ) : (
        <>
          <ArenaHero />
          <CompeteRow />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bar} contentContainerStyle={styles.barContent}>
            {LISTS.map((l) => (
              <Chip key={l.key} label={l.label} selected={list === l.key} onPress={() => setList(l.key)} />
            ))}
          </ScrollView>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bar} contentContainerStyle={styles.barContent}>
            <CategoryPill label="All" selected={category == null} onPress={() => setCategory(null)} />
            {(categories.data ?? []).map((c) => (
              <CategoryPill key={c.id} label={c.name} selected={category === c.id} onPress={() => setCategory(c.id)} />
            ))}
          </ScrollView>
          <PostList
            key={`${list}-${category}`}
            queryKey={qk.discover(list, category)}
            fetchPage={(c) => api.getDiscover(list, c, category)}
            source={`discover_${list}`}
            empty={{ title: 'Nothing here yet', message: LISTS.find((l) => l.key === list)?.empty }}
          />
        </>
      )}
    </Screen>
  );
}

function CategoryPill({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected }} style={[styles.cat, selected && styles.catSelected]}>
      <Text variant="caption" tone={selected ? 'primary' : 'tertiary'} style={{ fontWeight: '700' }}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  searchWrap: { paddingHorizontal: spacing.lg, paddingTop: spacing.xs, paddingBottom: spacing.md },
  bar: { flexGrow: 0 },
  barContent: { gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  cat: { paddingVertical: 4, paddingHorizontal: spacing.xs, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  catSelected: { borderBottomColor: colors.accent },
  people: { paddingVertical: spacing.md, gap: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  person: { alignItems: 'center', gap: spacing.xs },
});
