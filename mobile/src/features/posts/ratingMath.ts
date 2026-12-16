import type { PostCard, Rating, RatingResult } from '@/lib/api/types';

type Dist = Pick<PostCard, 'r1' | 'r2' | 'r3' | 'r4' | 'r5' | 'rating_count' | 'avg_rating' | 'my_rating'>;

const key = (r: Rating) => `r${r}` as const;

/**
 * Optimistically applies (or changes) the viewer's rating to a post's
 * aggregates. Mirrors the server trigger logic; the server result replaces
 * this as soon as the RPC returns.
 */
export function applyRating<T extends Dist>(post: T, value: Rating): T {
  const next = { ...post };
  const prev = post.my_rating;
  if (prev === value) return post;
  if (prev) {
    next[key(prev)] = Math.max(0, next[key(prev)] - 1);
  } else {
    next.rating_count = post.rating_count + 1;
  }
  next[key(value)] = next[key(value)] + 1;
  const sum = next.r1 + 2 * next.r2 + 3 * next.r3 + 4 * next.r4 + 5 * next.r5;
  next.avg_rating = next.rating_count > 0 ? Math.round((sum / next.rating_count) * 100) / 100 : null;
  next.my_rating = value;
  return next;
}

export function mergeRatingResult<T extends Dist & { controversy: number | null }>(post: T, r: RatingResult): T {
  return {
    ...post,
    rating_count: r.rating_count,
    avg_rating: r.avg_rating == null ? null : Number(r.avg_rating),
    r1: r.r1, r2: r.r2, r3: r.r3, r4: r.r4, r5: r.r5,
    controversy: r.controversy,
    my_rating: r.my_rating,
  };
}

export const distribution = (p: Dist): [number, number, number, number, number] => [p.r1, p.r2, p.r3, p.r4, p.r5];
