import type { Agreement, AgreementResult, PostCard } from '@/lib/api/types';

type Counts = Pick<PostCard, 'agree_count' | 'disagree_count' | 'undecided_count' | 'my_agreement'>;

const key = (a: Agreement) => `${a}_count` as const;

/** Optimistically move the viewer's vote to `next` (null = clear). */
export function applyAgreement<T extends Counts>(post: T, next: Agreement | null): T {
  const out = { ...post };
  const prev = post.my_agreement;
  if (prev === next) return out;
  if (prev) out[key(prev)] = Math.max(0, out[key(prev)] - 1);
  if (next) out[key(next)] = out[key(next)] + 1;
  out.my_agreement = next;
  return out;
}

export function mergeAgreementResult<T extends Counts>(post: T, r: AgreementResult): T {
  return {
    ...post,
    agree_count: r.agree_count,
    disagree_count: r.disagree_count,
    undecided_count: r.undecided_count,
    my_agreement: r.my_agreement,
  };
}

/** Whole-number percentages that always add up to 100 (largest remainder). */
export function agreementSplit(c: Pick<Counts, 'agree_count' | 'disagree_count' | 'undecided_count'>) {
  const counts = [c.agree_count, c.disagree_count, c.undecided_count];
  const total = counts.reduce((a, b) => a + b, 0);
  if (total === 0) return { total, agree: 0, disagree: 0, undecided: 0 };
  const raw = counts.map((n) => (n * 100) / total);
  const floors = raw.map(Math.floor);
  let rest = 100 - floors.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => [r - floors[i], i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) {
    if (rest <= 0) break;
    floors[i] += 1;
    rest -= 1;
  }
  return { total, agree: floors[0], disagree: floors[1], undecided: floors[2] };
}
