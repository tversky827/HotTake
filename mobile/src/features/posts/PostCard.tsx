import { memo, useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as WebBrowser from 'expo-web-browser';
import { storageUrl } from '@/lib/supabase';
import { Avatar, Badge, Sheet, SheetAction, Text, VerifiedBadge } from '@/components/ui';
import { colors, hitSlop, radii, spacing } from '@/theme/tokens';
import type { PostCard as Post, Rating } from '@/lib/api/types';
import { api } from '@/lib/api';
import { compactNumber, controversyLabel, timeAgo } from '@/lib/format';
import { errorMessage } from '@/lib/errors';
import { ReportSheet } from '@/features/safety/ReportSheet';
import { RatingBar } from './RatingBar';
import { useRatePost } from './useRatePost';
import { ShareSheet } from './ShareSheet';
import { distribution } from './ratingMath';
import { removePostEverywhere } from './postCache';
import { useRequireAccount } from '@/features/guest/useRequireAccount';
import { GUEST_REASONS } from '@/features/guest/SignInPrompt';
import { PersonalityBadge } from '@/features/arena/PersonalityBadge';
import { VerdictPanel } from '@/features/arena/VerdictPanel';
import { useAgreement } from '@/features/arena/useAgreement';
import { roundLabel } from '@/features/arena/debateFormat';

type Props = { post: Post; expanded?: boolean; onPress?: () => void };

/** A take in the feed. The opinion text is the hero; actions stay quiet. */
export const PostCard = memo(function PostCard({ post, expanded, onPress }: Props) {
  const rate = useRatePost();
  const agreement = useAgreement();
  const qc = useQueryClient();
  const [menu, setMenu] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [sharing, setSharing] = useState(false);

  const { guard } = useRequireAccount();

  const onRate = useCallback((value: Rating) => rate.mutate({ post, value }), [rate, post]);
  const open = guard(GUEST_REASONS.navigate, onPress ?? (() => router.push(`/post/${post.id}`)));
  const openAuthor = guard(GUEST_REASONS.navigate, () => post.author_username && router.push(`/user/${post.author_username}`));
  const openMenu = guard(GUEST_REASONS.report, () => setMenu(true));
  const challenge = guard(GUEST_REASONS.challenge, () =>
    post.is_mine ? router.push(`/post/${post.id}`) : router.push({ pathname: '/compose', params: { challenge: post.id } }),
  );
  const divisive = controversyLabel(post.controversy);
  const showVerdict = post.author_is_personality && !post.is_anonymous && post.kind !== 'debate';
  const vote = guard(GUEST_REASONS.rate, (stance: Parameters<typeof agreement.mutate>[0]['stance']) => agreement.mutate({ post, stance }));
  const openDebate = guard(GUEST_REASONS.navigate, () => post.debate_id && router.push(`/arena/debate/${post.debate_id}`));

  const runAndClose = (fn: () => Promise<void>, successMsg?: string) => async () => {
    setMenu(false);
    try {
      await fn();
      if (successMsg) Alert.alert(successMsg);
    } catch (e) {
      Alert.alert('Something went wrong', errorMessage(e));
    }
  };

  return (
    <View style={[styles.card, expanded && styles.cardExpanded]}>
      <Pressable testID="post-card" onPress={open} disabled={expanded} accessibilityRole="button" accessibilityHint="Opens the take and its discussion">
        {/* Header */}
        <View style={styles.header}>
          <Pressable onPress={openAuthor} disabled={post.is_anonymous} hitSlop={hitSlop}>
            <Avatar anonymous={post.is_anonymous} path={post.author_avatar_path} name={post.author_display_name ?? post.author_username} size={34} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <View style={styles.nameRow}>
              <Text variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }} onPress={post.is_anonymous ? undefined : openAuthor}>
                {post.is_anonymous ? (post.is_mine ? 'Anonymous (you)' : 'Anonymous') : post.author_display_name ?? post.author_username}
              </Text>
              {post.author_is_verified ? <VerifiedBadge /> : null}
              {post.author_is_personality ? <PersonalityBadge /> : null}
            </View>
            <Text variant="caption" tone="tertiary" numberOfLines={1}>
              {post.is_anonymous ? '' : post.author_public_role ? `${post.author_public_role} · ` : `@${post.author_username} · `}
              {timeAgo(post.created_at)} · {post.category_name}
              {post.subcategory_name ? ` › ${post.subcategory_name}` : ''}
            </Text>
          </View>
          <Pressable testID="post-menu" onPress={openMenu} hitSlop={hitSlop} accessibilityLabel="More options">
            <Ionicons name="ellipsis-horizontal" size={20} color={colors.textTertiary} />
          </Pressable>
        </View>

        {/* Labels */}
        {(post.kind !== 'take' || post.is_sponsored || post.moderation_status !== 'published' || divisive) && (
          <View style={styles.labels}>
            {post.kind === 'challenge' ? <Badge label="Challenge" tone="accent" /> : null}
            {post.kind === 'debate' && post.debate_round_type ? <Badge label={roundLabel(post.debate_round_type, post.debate_side)} tone="accent" /> : null}
            {post.is_sponsored ? <Badge label="Sponsored" tone="warning" /> : null}
            {post.moderation_status === 'under_review' ? <Badge label="Under review — only you can see this" tone="warning" /> : null}
            {divisive && divisive !== 'Consensus' ? <Badge label={divisive} /> : null}
          </View>
        )}

        {/* Challenged original */}
        {post.kind === 'challenge' && post.parent_body ? (
          <Pressable style={styles.quote} onPress={guard(GUEST_REASONS.navigate, () => router.push(`/post/${post.parent_post_id}`))}>
            <Text variant="micro" tone="tertiary">
              CHALLENGING
            </Text>
            <Text tone="secondary" numberOfLines={expanded ? undefined : 2}>
              {post.parent_body}
            </Text>
          </Pressable>
        ) : null}

        {post.kind === 'debate' && post.debate_topic ? (
          <Pressable style={styles.quote} onPress={openDebate} accessibilityRole="button" accessibilityLabel={`Open debate: ${post.debate_topic}`}>
            <Text variant="micro" tone="tertiary">
              ARENA DEBATE
            </Text>
            <Text tone="secondary" numberOfLines={2}>
              {post.debate_topic}
            </Text>
          </Pressable>
        ) : null}

        {/* The take */}
        <Text variant="take" style={styles.body} numberOfLines={expanded ? undefined : 8}>
          {post.body}
        </Text>
        {post.image_path ? (
          <Image
            // Anonymous takes keep images in a separate bucket under random paths.
            source={{ uri: storageUrl(post.is_anonymous ? 'anon-images' : 'post-images', post.image_path) ?? undefined }}
            style={[styles.image, expanded && styles.imageExpanded]}
            contentFit={expanded ? 'contain' : 'cover'}
            transition={150}
            accessibilityIgnoresInvertColors
            accessible
            accessibilityLabel="Image attached to this take"
          />
        ) : null}
        {post.link_url ? (
          <Pressable
            onPress={() => WebBrowser.openBrowserAsync(post.link_url!).catch(() => {})}
            style={styles.link}
            accessibilityRole="link"
            accessibilityLabel={`Open link ${post.link_url}`}
          >
            <Ionicons name="link" size={14} color={colors.accent} />
            <Text variant="caption" tone="accent" numberOfLines={1} style={{ flexShrink: 1 }}>
              {post.link_url.replace(/^https:\/\//, '')}
            </Text>
          </Pressable>
        ) : null}
      </Pressable>

      <RatingBar
        myRating={post.my_rating}
        avg={post.avg_rating == null ? null : Number(post.avg_rating)}
        count={post.rating_count}
        dist={distribution(post)}
        disabled={post.is_mine}
        expanded={expanded}
        onRate={guard(GUEST_REASONS.rate, onRate)}
      />

      {showVerdict ? (
        <VerdictPanel
          agree={post.agree_count}
          disagree={post.disagree_count}
          undecided={post.undecided_count}
          mine={post.my_agreement}
          isMine={post.is_mine}
          onVote={vote}
        />
      ) : null}

      {/* Footer */}
      <View style={styles.footer}>
        <FooterAction icon="chatbubble-outline" label={compactNumber(post.comment_count)} a11y="Comments" onPress={expanded ? guard(GUEST_REASONS.comment, () => {}) : open} />
        <FooterAction
          icon="flash-outline"
          label={post.challenge_count > 0 ? `${compactNumber(post.challenge_count)} Challenge${post.challenge_count === 1 ? '' : 's'}` : 'Challenge'}
          a11y="Challenge this take"
          onPress={challenge}
          accent
        />
        <View style={{ flex: 1 }} />
        <FooterAction icon="share-outline" a11y="Share" onPress={() => setSharing(true)} />
      </View>

      <Sheet visible={menu} onClose={() => setMenu(false)}>
        <SheetAction label="Share" icon={<Ionicons name="share-outline" size={20} color={colors.text} />} onPress={() => { setMenu(false); setSharing(true); }} />
        {post.is_mine ? (
          <SheetAction
            label="Delete take"
            destructive
            icon={<Ionicons name="trash-outline" size={20} color={colors.danger} />}
            onPress={() => {
              setMenu(false);
              Alert.alert('Delete this take?', 'Ratings, comments and challenges on it will disappear too.', [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Delete',
                  style: 'destructive',
                  onPress: async () => {
                    try {
                      await api.deletePost(post.id);
                      removePostEverywhere(qc, post.id);
                      if (expanded && router.canGoBack()) router.back();
                    } catch (e) {
                      Alert.alert("Couldn't delete", errorMessage(e));
                    }
                  },
                },
              ]);
            }}
          />
        ) : (
          <>
            <SheetAction label="Report take" destructive icon={<Ionicons name="flag-outline" size={20} color={colors.danger} />} onPress={() => { setMenu(false); setReporting(true); }} />
            {!post.is_anonymous && post.author_id ? (
              <>
                <SheetAction
                  label={`Mute @${post.author_username}`}
                  icon={<Ionicons name="volume-mute-outline" size={20} color={colors.text} />}
                  onPress={runAndClose(async () => {
                    await api.mute(post.author_id!);
                    await qc.invalidateQueries({ queryKey: ['feed'] });
                  }, `You won't see takes from @${post.author_username}.`)}
                />
                <SheetAction
                  label={`Block @${post.author_username}`}
                  destructive
                  icon={<Ionicons name="ban-outline" size={20} color={colors.danger} />}
                  onPress={() => {
                    setMenu(false);
                    confirmBlock(post.author_username!, async () => {
                      await api.block(post.author_id!);
                      removePostEverywhere(qc, post.id);
                      await qc.invalidateQueries({ queryKey: ['feed'] });
                    });
                  }}
                />
              </>
            ) : null}
          </>
        )}
      </Sheet>
      <ReportSheet visible={reporting} onClose={() => setReporting(false)} target="post" targetId={post.id} />
      {sharing ? <ShareSheet post={post} visible={sharing} onClose={() => setSharing(false)} /> : null}
    </View>
  );
});

export function confirmBlock(username: string, run: () => Promise<void>) {
  Alert.alert(`Block @${username}?`, "They won't be able to see your public profile, follow you, rate or comment on your public takes, and you won't see their content.", [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'Block',
      style: 'destructive',
      onPress: () => run().catch((e) => Alert.alert("Couldn't block", errorMessage(e))),
    },
  ]);
}

function FooterAction({ icon, label, a11y, onPress, accent }: { icon: keyof typeof Ionicons.glyphMap; label?: string; a11y: string; onPress: () => void; accent?: boolean }) {
  return (
    <Pressable onPress={onPress} hitSlop={hitSlop} style={styles.action} accessibilityRole="button" accessibilityLabel={a11y}>
      <Ionicons name={icon} size={18} color={accent ? colors.accent : colors.textSecondary} />
      {label ? (
        <Text variant="caption" tone={accent ? 'accent' : 'secondary'} style={{ fontWeight: '700' }}>
          {label}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    backgroundColor: colors.bg,
  },
  cardExpanded: { borderBottomWidth: 0 },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.md },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  labels: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginBottom: spacing.sm },
  quote: {
    borderLeftWidth: 2,
    borderLeftColor: colors.borderStrong,
    paddingLeft: spacing.md,
    paddingVertical: spacing.xs,
    marginBottom: spacing.md,
    gap: 2,
    borderRadius: radii.sm,
  },
  body: { marginBottom: spacing.lg },
  image: { width: '100%', height: 220, borderRadius: radii.lg, backgroundColor: colors.surface, marginBottom: spacing.md },
  imageExpanded: { height: 320 },
  link: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginBottom: spacing.md, alignSelf: 'flex-start', maxWidth: '100%' },
  footer: { flexDirection: 'row', alignItems: 'center', gap: spacing.xl, marginTop: spacing.md },
  action: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 28 },
});
