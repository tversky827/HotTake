import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Alert } from 'react-native';
import { api } from '@/lib/api';
import type { PostCard, Rating } from '@/lib/api/types';
import { errorMessage } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { track } from '@/lib/analytics';
import { applyRating, mergeRatingResult } from './ratingMath';
import { restoreSnapshot, updatePostEverywhere } from './postCache';

let ratedThisSession = false;

/** Optimistic rating with rollback. Aggregates always come back from the server. */
export function useRatePost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ post, value }: { post: PostCard; value: Rating }) => api.ratePost(post.id, value),
    onMutate: ({ post, value }) => {
      haptics.medium();
      return { snapshot: updatePostEverywhere(qc, post.id, (p) => applyRating(p, value)) };
    },
    onSuccess: (result, { post, value }) => {
      updatePostEverywhere(qc, post.id, (p) => mergeRatingResult(p, result));
      track('rating_given', { value, changed: post.my_rating != null });
      if (!ratedThisSession) {
        ratedThisSession = true;
        track('first_rating');
      }
    },
    onError: (err, _vars, ctx) => {
      if (ctx) restoreSnapshot(qc, ctx.snapshot);
      haptics.error();
      Alert.alert("Couldn't save rating", errorMessage(err));
    },
  });
}
