import { useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, Share, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Badge, Button, Chip, EmptyState, ErrorState, LoadingView, Sheet, SheetAction, Text, VerifiedBadge } from '@/components/ui';
import { colors, spacing } from '@/theme/tokens';
import { api } from '@/lib/api';
import type { ProfileCard } from '@/lib/api/types';
import { qk } from '@/lib/queryClient';
import { compactNumber, formatRating } from '@/lib/format';
import { errorMessage } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { track } from '@/lib/analytics';
import { profileUrl } from '@/lib/links';
import { PostList } from '@/features/posts/PostList';
import { confirmBlock } from '@/features/posts/PostCard';
import { ReportSheet } from '@/features/safety/ReportSheet';
import { Image } from 'expo-image';
import { storageUrl } from '@/lib/supabase';
import { PersonalityBadge } from '@/features/arena/PersonalityBadge';
import { PersonalityHeader, usePersonalityDetail } from '@/features/arena/PersonalityHeader';
import { DebateCard } from '@/features/arena/DebateCard';
import { BattleCardView } from '@/features/battles/BattleCardView';

type Tab = 'take' | 'challenge' | 'debates' | 'battles';

/** Public profile. Never includes anything about the user's anonymous activity. */
export function ProfileView({ username }: { username: string }) {
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>('take');
  const [menu, setMenu] = useState(false);
  const [reporting, setReporting] = useState(false);
  const profile = useQuery({ queryKey: qk.profile(username), queryFn: () => api.getProfile(username) });

  const follow = useMutation({
    mutationFn: (p: ProfileCard) => (p.i_follow ? api.unfollow(p.id) : api.follow(p.id)),
    onMutate: (p) => {
      haptics.light();
      qc.setQueryData<ProfileCard | null>(qk.profile(username), (old) =>
        old ? { ...old, i_follow: !old.i_follow, follower_count: old.follower_count + (old.i_follow ? -1 : 1) } : old,
      );
      return { prev: p };
    },
    onSuccess: (_d, p) => {
      if (!p.i_follow) track('follow');
      void qc.invalidateQueries({ queryKey: qk.feed('following') });
    },
    onError: (e, _p, ctx) => {
      if (ctx) qc.setQueryData(qk.profile(username), ctx.prev);
      Alert.alert('Something went wrong', errorMessage(e));
    },
  });

  if (profile.isPending) return <LoadingView />;
  if (profile.isError) return <ErrorState message={errorMessage(profile.error)} onRetry={() => profile.refetch()} />;
  if (!profile.data) return <EmptyState icon="person-outline" title="User not found" message="This account doesn't exist or isn't available." />;
  const p = profile.data;

  const header = (
    <View style={styles.header}>
      {p.is_personality ? <Cover profile={p} /> : null}
      <View style={styles.topRow}>
        <Avatar path={p.avatar_path} name={p.display_name ?? p.username} size={76} />
        <View style={{ flex: 1 }} />
        {p.is_me ? (
          <>
            <Button label="Edit profile" variant="outline" size="sm" fullWidth={false} onPress={() => router.push('/settings/edit-profile')} />
            <Pressable testID="open-settings" onPress={() => router.push('/settings')} accessibilityLabel="Settings" style={styles.iconBtn}>
              <Ionicons name="settings-outline" size={22} color={colors.text} />
            </Pressable>
          </>
        ) : (
          <>
            {!p.i_blocked ? (
              <Button label={p.i_follow ? 'Following' : 'Follow'} variant={p.i_follow ? 'outline' : 'primary'} size="sm" fullWidth={false} onPress={() => follow.mutate(p)} />
            ) : null}
            <Pressable onPress={() => setMenu(true)} accessibilityLabel="More options" style={styles.iconBtn}>
              <Ionicons name="ellipsis-horizontal" size={22} color={colors.text} />
            </Pressable>
          </>
        )}
      </View>

      <View style={{ gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
          <Text variant="title">{p.display_name ?? p.username}</Text>
          {p.is_verified ? <VerifiedBadge size={18} /> : null}
          {p.is_personality ? <PersonalityBadge size={18} /> : null}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Text tone="secondary">@{p.username}</Text>
          {p.is_creator ? <Badge label="Creator" tone="accent" /> : null}
          {p.follows_me ? <Badge label="Follows you" /> : null}
        </View>
      </View>
      {p.bio ? <Text>{p.bio}</Text> : null}
      <PersonalityHeader profile={p} />

      <View style={styles.stats}>
        <Stat value={compactNumber(p.follower_count)} label="Followers" />
        <Stat value={compactNumber(p.following_count)} label="Following" />
        <Stat value={compactNumber(p.take_count)} label="Takes" />
        <Stat value={p.avg_rating_received ? formatRating(p.avg_rating_received) : '–'} label={`Avg · ${compactNumber(p.ratings_received)}`} />
        <Stat value={compactNumber(p.reputation)} label="Rep" />
      </View>

      {p.is_me ? (
        <Pressable style={styles.anonLink} onPress={() => router.push('/settings/anonymous')}>
          <Ionicons name="eye-off-outline" size={16} color={colors.textSecondary} />
          <Text variant="caption" tone="secondary" style={{ flex: 1 }}>
            Your anonymous takes (only you can see this)
          </Text>
          <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
        </Pressable>
      ) : null}

      <View style={styles.tabs}>
        <Chip label="Takes" selected={tab === 'take'} onPress={() => setTab('take')} />
        <Chip label="Challenges" selected={tab === 'challenge'} onPress={() => setTab('challenge')} />
        {p.is_personality ? (
          <>
            <Chip label="Debates" selected={tab === 'debates'} onPress={() => setTab('debates')} />
            <Chip label="Battles" selected={tab === 'battles'} onPress={() => setTab('battles')} />
          </>
        ) : null}
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1 }}>
      {tab === 'debates' || tab === 'battles' ? (
        <ArenaTab key={tab} tab={tab} userId={p.id} header={header} />
      ) : (
      <PostList
        key={tab}
        queryKey={qk.userPosts(p.id, tab, false)}
        fetchPage={(c) => api.getUserPosts(p.id, tab, false, c)}
        header={header}
        empty={{
          title: tab === 'take' ? 'No public takes yet' : 'No challenges yet',
          message: p.is_me ? (tab === 'take' ? 'Your public takes will show up here.' : 'Challenge a take you disagree with.') : undefined,
          actionLabel: p.is_me && tab === 'take' ? 'Post a take' : undefined,
          onAction: p.is_me ? () => router.push('/compose') : undefined,
        }}
      />
      )}
      <Sheet visible={menu} onClose={() => setMenu(false)}>
        <SheetAction label="Share profile" onPress={() => { setMenu(false); Share.share({ message: profileUrl(p.username), url: profileUrl(p.username) }).catch(() => {}); }} />
        <SheetAction
          label={p.i_muted ? 'Unmute' : 'Mute'}
          onPress={async () => {
            setMenu(false);
            try {
              await (p.i_muted ? api.unmute(p.id) : api.mute(p.id));
              await qc.invalidateQueries({ queryKey: qk.profile(username) });
              await qc.invalidateQueries({ queryKey: ['feed'] });
            } catch (e) {
              Alert.alert('Something went wrong', errorMessage(e));
            }
          }}
        />
        <SheetAction label="Report account" destructive onPress={() => { setMenu(false); setReporting(true); }} />
        <SheetAction
          label={p.i_blocked ? 'Unblock' : 'Block'}
          destructive={!p.i_blocked}
          onPress={() => {
            setMenu(false);
            const done = async () => {
              await qc.invalidateQueries({ queryKey: qk.profile(username) });
              await qc.invalidateQueries({ queryKey: ['feed'] });
            };
            if (p.i_blocked) api.unblock(p.id).then(done).catch((e) => Alert.alert('Something went wrong', errorMessage(e)));
            else confirmBlock(p.username, async () => { await api.block(p.id); await done(); });
          }}
        />
      </Sheet>
      <ReportSheet visible={reporting} onClose={() => setReporting(false)} target="user" targetId={p.id} />
    </View>
  );
}

function Cover({ profile }: { profile: ProfileCard }) {
  const detail = usePersonalityDetail(profile);
  const uri = storageUrl('post-images', detail.data?.cover_path);
  if (!uri) return null;
  return (
    <Image
      source={{ uri }}
      style={styles.cover}
      contentFit="cover"
      accessibilityIgnoresInvertColors
      accessible
      accessibilityLabel="Cover image"
    />
  );
}

/** A personality's debates (any visible status) or battles, under the profile header. */
function ArenaTab({ tab, userId, header }: { tab: 'debates' | 'battles'; userId: string; header: React.ReactElement }) {
  const debates = useQuery({
    queryKey: qk.debates('all', null, userId),
    queryFn: () => api.getDebates('all', { userId, limit: 50 }),
    enabled: tab === 'debates',
  });
  const battles = useQuery({
    queryKey: qk.userBattles(userId),
    queryFn: () => api.getUserBattles(userId, null),
    enabled: tab === 'battles',
  });
  const q = tab === 'debates' ? debates : battles;
  const empty = q.isPending ? (
    <ActivityIndicator color={colors.accent} style={{ padding: spacing.xl }} />
  ) : q.isError ? (
    <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
  ) : (
    <EmptyState icon={tab === 'debates' ? 'mic-outline' : 'flash-outline'} title={tab === 'debates' ? 'No debates yet' : 'No battles yet'} />
  );
  if (tab === 'debates') {
    return (
      <FlatList
        data={debates.data ?? []}
        keyExtractor={(d) => d.id}
        ListHeaderComponent={<View style={{ marginBottom: spacing.md }}>{header}</View>}
        renderItem={({ item }) => <DebateCard debate={item} />}
        ListEmptyComponent={empty}
      />
    );
  }
  return (
    <FlatList
      data={battles.data ?? []}
      keyExtractor={(b) => b.id}
      ListHeaderComponent={header}
      renderItem={({ item }) => <BattleCardView battle={item} />}
      ListEmptyComponent={empty}
    />
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ alignItems: 'flex-start' }}>
      <Text variant="heading" style={{ fontWeight: '900' }}>
        {value}
      </Text>
      <Text variant="caption" tone="tertiary">
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { height: 110, marginHorizontal: -spacing.lg, marginTop: -spacing.lg, marginBottom: -spacing.xxl, backgroundColor: colors.surfaceAlt },
  header: { padding: spacing.lg, gap: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  iconBtn: { padding: spacing.sm },
  stats: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.xs },
  anonLink: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs },
});
