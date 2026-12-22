import { useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Badge, Button, EmptyState, ErrorState, LoadingView, Text, TextField } from '@/components/ui';
import { colors, radii, spacing } from '@/theme/tokens';
import { api } from '@/lib/api';
import type { ArenaDebate, BattleSide, PostCard as Post } from '@/lib/api/types';
import { qk } from '@/lib/queryClient';
import { errorMessage } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { track } from '@/lib/analytics';
import { compactNumber, formatRating, timeLeft } from '@/lib/format';
import { PostCard } from '@/features/posts/PostCard';
import { PersonalityBadge } from '@/features/arena/PersonalityBadge';
import { debateWinner, roundLabel, roundSpec, STATUS_LABEL, totalRounds, votePercents, votingOpen } from '@/features/arena/debateFormat';
import { shareDebate } from '@/features/arena/shareDebate';
import { useRequireAccount } from '@/features/guest/useRequireAccount';
import { GUEST_REASONS } from '@/features/guest/SignInPrompt';

const MAX_ROUND = 1500;

export default function DebateDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const debate = useQuery({ queryKey: qk.debate(id), queryFn: () => api.getDebate(id) });
  const rounds = useQuery({ queryKey: qk.debateRounds(id), queryFn: () => api.getDebateRounds(id), enabled: !!debate.data });
  const { guard } = useRequireAccount();

  const refresh = () => {
    void debate.refetch();
    void rounds.refetch();
  };
  const invalidateLists = () => qc.invalidateQueries({ queryKey: ['debates'] });

  const follow = useMutation({
    mutationFn: (next: boolean) => api.setDebateFollow(id, next),
    onMutate: (next) => {
      const prev = qc.getQueryData<ArenaDebate | null>(qk.debate(id));
      if (prev) qc.setQueryData(qk.debate(id), { ...prev, i_follow: next, follower_count: prev.follower_count + (next ? 1 : -1) });
      return { prev };
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(qk.debate(id), ctx.prev);
      Alert.alert("Couldn't update", errorMessage(e));
    },
  });

  const vote = useMutation({
    mutationFn: (side: BattleSide) => api.voteDebate(id, side),
    onMutate: (side) => {
      haptics.medium();
      const prev = qc.getQueryData<ArenaDebate | null>(qk.debate(id));
      if (prev) {
        // The split isn't known until the server answers (it's hidden before your first vote).
        const next = { ...prev, my_vote: side, total_votes: prev.total_votes + (prev.my_vote ? 0 : 1) };
        if (prev.votes_a != null && prev.votes_b != null && prev.my_vote !== side) {
          next.votes_a = Math.max(0, prev.votes_a + (side === 'a' ? 1 : prev.my_vote === 'a' ? -1 : 0));
          next.votes_b = Math.max(0, prev.votes_b + (side === 'b' ? 1 : prev.my_vote === 'b' ? -1 : 0));
        }
        qc.setQueryData(qk.debate(id), next);
      }
      return { prev };
    },
    onSuccess: (r) => {
      const cur = qc.getQueryData<ArenaDebate | null>(qk.debate(id));
      if (cur && r) {
        qc.setQueryData(qk.debate(id), {
          ...cur, votes_a: r.votes_a, votes_b: r.votes_b, my_vote: r.my_vote, votes_visible: true, total_votes: r.votes_a + r.votes_b,
        });
      }
      track('debate_vote');
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(qk.debate(id), ctx.prev);
      haptics.error();
      Alert.alert("Couldn't save your vote", errorMessage(e));
    },
    onSettled: invalidateLists,
  });

  if (debate.isPending) return <LoadingView />;
  if (debate.isError) return <ErrorState message={errorMessage(debate.error)} onRetry={() => debate.refetch()} />;
  if (!debate.data) {
    return <EmptyState icon="eye-off-outline" title="This debate isn't available" message="It may have been removed or isn't public yet." actionLabel="Go back" onAction={() => router.back()} />;
  }
  const d = debate.data;
  const winner = debateWinner(d);
  const pct = votePercents(d.votes_a, d.votes_b);
  const canVote = votingOpen(d) && !d.is_participant;
  const myTurn = d.status === 'active' && d.my_role != null && d.next_side === d.my_role;
  const awaitingMyAcceptance =
    d.status === 'invited' && ((d.my_role === 'a' && !d.side_a.accepted) || (d.my_role === 'b' && !d.side_b.accepted));
  const total = totalRounds(d);
  const posted = rounds.data ?? [];
  const statusText =
    d.status === 'voting' && d.voting_ends_at ? `Voting · ${timeLeft(d.voting_ends_at)}`
    : d.status === 'active' ? `Live · Round ${Math.min(d.round_count + 1, total)} of ${total}`
    : STATUS_LABEL[d.status];

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 100 : 0}>
      <Stack.Screen
        options={{
          title: 'Debate',
          headerRight: () => (
            <View style={{ flexDirection: 'row', gap: spacing.lg }}>
              {d.status !== 'invited' ? (
                <Pressable
                  onPress={guard(GUEST_REASONS.navigate, () => follow.mutate(!d.i_follow))}
                  hitSlop={10}
                  accessibilityLabel={d.i_follow ? 'Stop following this debate' : 'Follow this debate for round alerts'}
                >
                  <Ionicons name={d.i_follow ? 'notifications' : 'notifications-outline'} size={22} color={d.i_follow ? colors.accent : colors.text} />
                </Pressable>
              ) : null}
              {d.status !== 'invited' ? (
                <Pressable onPress={() => shareDebate(d)} hitSlop={10} accessibilityLabel="Share debate">
                  <Ionicons name="share-outline" size={22} color={colors.text} />
                </Pressable>
              ) : null}
            </View>
          ),
        }}
      />
      <ScrollView
        refreshControl={<RefreshControl refreshing={debate.isRefetching} onRefresh={refresh} tintColor={colors.accent} />}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: spacing.huge }}
      >
        {/* Header */}
        <View style={styles.head}>
          <View style={styles.statusRow}>
            <Text variant="micro" tone={d.status === 'active' || d.status === 'voting' ? 'accent' : 'tertiary'}>
              {statusText.toUpperCase()}
            </Text>
            <View style={[styles.dot, { backgroundColor: d.category_color ?? colors.borderStrong }]} />
            <Text variant="micro" tone="tertiary">
              {d.category_name.toUpperCase()}
              {d.subcategory_name ? ` › ${d.subcategory_name.toUpperCase()}` : ''}
            </Text>
          </View>
          <Text variant="title">{d.topic}</Text>
          {d.is_featured ? <Badge label="Featured debate" tone="accent" /> : null}
        </View>

        {/* Face-off */}
        <View style={styles.faceoff}>
          <SideCard debate={d} side="a" winner={winner === 'a'} />
          <View style={styles.vsWrap}>
            <Text variant="heading" tone="accent" style={{ fontWeight: '900' }}>VS</Text>
          </View>
          <SideCard debate={d} side="b" winner={winner === 'b'} />
        </View>

        {/* Invitation */}
        {awaitingMyAcceptance ? <InvitationPanel debate={d} onDone={() => { refresh(); void invalidateLists(); }} /> : null}
        {d.status === 'invited' && !awaitingMyAcceptance && d.is_participant ? (
          <Notice icon="hourglass-outline" text="Waiting for the other side to accept. The debate stays private until then." />
        ) : null}
        {d.status === 'declined' ? <Notice icon="close-circle-outline" text="This invitation was declined." /> : null}
        {d.status === 'cancelled' ? <Notice icon="ban-outline" text="This debate was cancelled." /> : null}

        {/* Community verdict */}
        {d.status === 'active' || d.status === 'voting' || d.status === 'closed' ? (
          <View style={styles.verdict}>
            <Text variant="micro" tone="tertiary">
              {d.status === 'closed' ? 'FINAL VERDICT · THE PEOPLE DECIDED' : 'WHO’S WINNING? · COMMUNITY VOTE'}
            </Text>
            {d.status === 'closed' ? (
              <Text variant="heading">
                {winner === 'tie' ? 'Dead heat — it’s a tie.' : `${(winner === 'a' ? d.side_a : d.side_b).display_name ?? (winner === 'a' ? d.side_a : d.side_b).username} wins.`}
              </Text>
            ) : null}
            {canVote ? (
              <View style={styles.voteRow}>
                {(['a', 'b'] as const).map((s) => {
                  const h = s === 'a' ? d.side_a : d.side_b;
                  const selected = d.my_vote === s;
                  return (
                    <Pressable
                      key={s}
                      testID={`debate-vote-${s}`}
                      onPress={guard(GUEST_REASONS.rate, () => !selected && vote.mutate(s))}
                      style={[styles.voteBtn, selected && { borderColor: s === 'a' ? colors.text : colors.accent, backgroundColor: s === 'a' ? colors.surfaceAlt : colors.accentMuted }]}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      accessibilityLabel={`Vote for ${h.display_name ?? h.username}`}
                    >
                      <Text variant="caption" style={{ fontWeight: '800' }} numberOfLines={1}>
                        {selected ? '✓ ' : ''}
                        {h.display_name ?? h.username}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : d.status === 'active' && d.round_count < 2 ? (
              <Text variant="caption" tone="tertiary">Voting opens once both opening statements are in.</Text>
            ) : d.is_participant && d.status !== 'closed' ? (
              <Text variant="caption" tone="tertiary">Debaters can’t vote. The audience decides.</Text>
            ) : null}
            {d.votes_visible && pct.total > 0 ? (
              <View style={{ gap: spacing.xs }}>
                <View style={styles.bar}>
                  <View style={{ flex: pct.a, backgroundColor: colors.text }} />
                  <View style={{ flex: pct.b, backgroundColor: colors.accent }} />
                </View>
                <View style={styles.between}>
                  <Text variant="caption" style={{ fontWeight: '800' }}>{pct.a}%</Text>
                  <Text variant="caption" tone="tertiary">{compactNumber(pct.total)} votes</Text>
                  <Text variant="caption" tone="accent" style={{ fontWeight: '800' }}>{pct.b}%</Text>
                </View>
              </View>
            ) : canVote ? (
              <Text variant="caption" tone="tertiary">
                {d.total_votes > 0 ? `${compactNumber(d.total_votes)} votes so far. ` : ''}Vote to see the split. You can change your vote until voting closes.
              </Text>
            ) : null}
            {(d.quality_a != null || d.quality_b != null) ? (
              <View style={styles.between}>
                <Text variant="caption" tone="secondary">Take Quality {formatRating(d.quality_a)}</Text>
                <Text variant="caption" tone="secondary">Take Quality {formatRating(d.quality_b)}</Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* Rounds */}
        {d.status !== 'invited' && d.status !== 'declined' ? (
          <>
            <View style={styles.roundsHead}>
              <Text variant="heading">Rounds</Text>
              <Text variant="caption" tone="tertiary">
                {d.round_count} of {total} · tap a round to rate or comment
              </Text>
            </View>
            {rounds.isPending ? (
              <ActivityIndicator color={colors.accent} style={{ padding: spacing.xl }} />
            ) : rounds.isError ? (
              <ErrorState message={errorMessage(rounds.error)} onRetry={() => rounds.refetch()} />
            ) : (
              <RoundTimeline debate={d} posted={posted} total={total} />
            )}
          </>
        ) : null}

        {/* Composer */}
        {myTurn ? <RoundComposer debate={d} onDone={() => { refresh(); void invalidateLists(); }} /> : null}
        {d.status === 'active' && d.is_participant && !myTurn ? (
          <Notice icon="time-outline" text="Waiting for your opponent’s round. Followers get notified when it lands." />
        ) : null}
        {d.status === 'active' && d.is_participant && d.round_count >= 2 ? (
          <Pressable
            style={styles.endLink}
            onPress={() =>
              Alert.alert('Send to a vote now?', 'No more rounds can be posted. The community vote stays open for the voting period.', [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'End rounds',
                  style: 'destructive',
                  onPress: () => api.endDebate(d.id).then(refresh, (e) => Alert.alert("Couldn't end the debate", errorMessage(e))),
                },
              ])
            }
          >
            <Text variant="caption" tone="tertiary">End rounds early and open the vote</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function SideCard({ debate: d, side, winner }: { debate: ArenaDebate; side: BattleSide; winner: boolean }) {
  const h = side === 'a' ? d.side_a : d.side_b;
  const { guard } = useRequireAccount();
  return (
    <Pressable
      onPress={guard(GUEST_REASONS.navigate, () => router.push(`/user/${h.username}`))}
      style={[styles.side, winner && { borderColor: colors.accent }]}
      accessibilityRole="button"
    >
      <Avatar path={h.avatar_path} name={h.display_name ?? h.username} size={52} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, maxWidth: '100%' }}>
        <Text variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
          {h.display_name ?? h.username}
        </Text>
        <PersonalityBadge size={12} />
      </View>
      {h.public_role ? (
        <Text variant="caption" tone="tertiary" numberOfLines={1}>
          {h.public_role}
        </Text>
      ) : null}
      <Text variant="caption" tone="secondary" align="center" numberOfLines={4}>
        {h.position ? `“${h.position}”` : h.accepted ? '' : 'Hasn’t accepted yet'}
      </Text>
      {winner ? <Badge label="Winner" tone="accent" /> : null}
    </Pressable>
  );
}

function RoundTimeline({ debate: d, posted, total }: { debate: ArenaDebate; posted: Post[]; total: number }) {
  const slots = Array.from({ length: total }, (_, i) => i + 1);
  return (
    <View>
      {slots.map((seq) => {
        // cursor_score carries the round number (a removed round leaves a gap)
        const round = posted.find((p) => p.cursor_score === seq);
        const spec = roundSpec(seq);
        const host = spec.side === 'a' ? d.side_a : d.side_b;
        if (round) {
          return (
            <View key={seq}>
              <Text variant="micro" tone={spec.side === 'a' ? 'secondary' : 'accent'} style={styles.slotLabel}>
                ROUND {seq} · {roundLabel(spec.type, spec.side).toUpperCase()}
              </Text>
              <PostCard post={round} />
            </View>
          );
        }
        const ended = d.status === 'voting' || d.status === 'closed' || d.status === 'cancelled';
        if (ended || seq <= d.round_count) return null;
        return (
          <View key={seq} style={styles.pending}>
            <Ionicons name={seq === d.round_count + 1 ? 'ellipsis-horizontal-circle' : 'ellipse-outline'} size={16} color={colors.textTertiary} />
            <Text variant="caption" tone="tertiary">
              Round {seq} · {roundLabel(spec.type, spec.side)} — {host.display_name ?? host.username}
              {seq === d.round_count + 1 && d.status === 'active' ? ' is up' : ''}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

function RoundComposer({ debate: d, onDone }: { debate: ArenaDebate; onDone: () => void }) {
  const [body, setBody] = useState('');
  const seq = d.round_count + 1;
  const spec = roundSpec(seq);
  const submit = useMutation({
    mutationFn: () => api.submitDebateRound(d.id, body.trim()),
    onSuccess: () => {
      haptics.success();
      track('debate_round_submitted', { seq });
      setBody('');
      onDone();
    },
    onError: (e) => Alert.alert("Couldn't post your round", errorMessage(e)),
  });
  return (
    <View style={styles.composer}>
      <Text variant="micro" tone="accent">
        YOUR TURN · ROUND {seq} · {roundLabel(spec.type, spec.side).toUpperCase()}
      </Text>
      <TextField
        testID="debate-round-input"
        value={body}
        onChangeText={setBody}
        placeholder={spec.type === 'opening' ? 'Make your opening case…' : spec.type === 'rebuttal' ? 'Answer their argument…' : 'Your closing statement…'}
        multiline
        maxLength={MAX_ROUND}
        style={{ minHeight: 120, textAlignVertical: 'top' }}
      />
      <View style={styles.between}>
        <Text variant="caption" tone={body.length > MAX_ROUND - 100 ? 'accent' : 'tertiary'}>
          {body.length}/{MAX_ROUND}
        </Text>
        <Button testID="debate-round-submit" label="Post round" size="md" fullWidth={false} loading={submit.isPending} disabled={body.trim().length === 0} onPress={() => submit.mutate()} />
      </View>
    </View>
  );
}

function InvitationPanel({ debate: d, onDone }: { debate: ArenaDebate; onDone: () => void }) {
  const needsPosition = d.my_role === 'b';
  const [position, setPosition] = useState('');
  const respond = useMutation({
    mutationFn: (accept: boolean) => api.respondToDebate(d.id, accept, needsPosition ? position.trim() : null),
    onSuccess: (result) => {
      track('debate_responded', { result });
      haptics.success();
      onDone();
      if (result === 'declined') router.back();
    },
    onError: (e) => Alert.alert("Couldn't respond", errorMessage(e)),
  });
  const other = d.my_role === 'a' ? d.side_b : d.side_a;
  return (
    <View style={styles.composer}>
      <Text variant="micro" tone="accent">YOU’RE INVITED</Text>
      <Text>
        {other.display_name ?? other.username} wants to debate you. Rounds alternate: opening, rebuttal{d.include_finals ? ', closing' : ''}. The audience votes on the winner.
      </Text>
      {needsPosition ? (
        <TextField value={position} onChangeText={setPosition} placeholder="Your position, in one line" maxLength={200} testID="debate-position-input" />
      ) : null}
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Button label="Decline" variant="secondary" size="md" style={{ flex: 1 }} onPress={() => respond.mutate(false)} disabled={respond.isPending} />
        <Button
          testID="debate-accept"
          label="Accept"
          size="md"
          style={{ flex: 1 }}
          loading={respond.isPending}
          disabled={needsPosition && position.trim().length < 2}
          onPress={() => respond.mutate(true)}
        />
      </View>
    </View>
  );
}

function Notice({ icon, text }: { icon: keyof typeof Ionicons.glyphMap; text: string }) {
  return (
    <View style={styles.notice}>
      <Ionicons name={icon} size={18} color={colors.textSecondary} />
      <Text variant="caption" tone="secondary" style={{ flex: 1 }}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, gap: spacing.sm },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dot: { width: 6, height: 6, borderRadius: 3 },
  faceoff: { flexDirection: 'row', alignItems: 'stretch', gap: spacing.sm, padding: spacing.lg },
  vsWrap: { justifyContent: 'center' },
  side: {
    flex: 1, alignItems: 'center', gap: spacing.xs, padding: spacing.md, borderRadius: radii.lg,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface,
  },
  verdict: {
    marginHorizontal: spacing.lg, padding: spacing.lg, gap: spacing.md, borderRadius: radii.lg,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface,
  },
  voteRow: { flexDirection: 'row', gap: spacing.sm },
  voteBtn: {
    flex: 1, height: 42, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.sm,
  },
  bar: { flexDirection: 'row', height: 6, borderRadius: 3, overflow: 'hidden', gap: 2 },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  roundsHead: { paddingHorizontal: spacing.lg, paddingTop: spacing.xl, paddingBottom: spacing.sm, gap: 2 },
  slotLabel: { paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  pending: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border,
  },
  composer: {
    margin: spacing.lg, padding: spacing.lg, gap: spacing.md, borderRadius: radii.lg,
    borderWidth: 1, borderColor: colors.accent, backgroundColor: colors.surface,
  },
  notice: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm, margin: spacing.lg, marginBottom: 0, padding: spacing.md,
    borderRadius: radii.md, backgroundColor: colors.surface,
  },
  endLink: { alignItems: 'center', padding: spacing.lg },
});
