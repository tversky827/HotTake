import { Alert } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { Agreement, PostCard } from '@/lib/api/types';
import { errorMessage } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { track } from '@/lib/analytics';
import { restoreSnapshot, updatePostEverywhere } from '@/features/posts/postCache';
import { applyAgreement, mergeAgreementResult } from './agreementMath';

/**
 * Agree / disagree / undecided on a personality take. Tapping your current
 * choice clears it. Optimistic everywhere the take is cached; rolls back on error.
 */
export function useAgreement() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ post, stance }: { post: PostCard; stance: Agreement }) =>
      post.my_agreement === stance ? api.clearAgreement(post.id) : api.setAgreement(post.id, stance),
    onMutate: ({ post, stance }) => {
      haptics.tap();
      const next = post.my_agreement === stance ? null : stance;
      return { snapshot: updatePostEverywhere(qc, post.id, (p) => applyAgreement(p, next)) };
    },
    onSuccess: (result, { post, stance }) => {
      if (result) updatePostEverywhere(qc, post.id, (p) => mergeAgreementResult(p, result));
      track('agreement_vote', { stance, cleared: post.my_agreement === stance });
    },
    onError: (err, _vars, ctx) => {
      if (ctx) restoreSnapshot(qc, ctx.snapshot);
      haptics.error();
      Alert.alert("Couldn't save your vote", errorMessage(err));
    },
  });
}
