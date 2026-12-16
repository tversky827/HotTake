import { applyRating } from '@/features/posts/ratingMath';

const base = { r1: 0, r2: 0, r3: 0, r4: 0, r5: 0, rating_count: 0, avg_rating: null as number | null, my_rating: null as null | 1 | 2 | 3 | 4 | 5 };

describe('applyRating (optimistic)', () => {
  it('adds a first rating', () => {
    const p = applyRating(base, 4);
    expect(p).toMatchObject({ r4: 1, rating_count: 1, avg_rating: 4, my_rating: 4 });
  });
  it('changing a rating moves it without inflating the count', () => {
    const p = applyRating(applyRating({ ...base, r5: 3, rating_count: 3, avg_rating: 5 }, 1), 3);
    expect(p.rating_count).toBe(4);
    expect(p.r1).toBe(0);
    expect(p.r3).toBe(1);
    expect(p.avg_rating).toBe(4.5);
  });
  it('re-rating with the same value is a no-op', () => {
    const once = applyRating(base, 2);
    expect(applyRating(once, 2)).toBe(once);
  });
});
