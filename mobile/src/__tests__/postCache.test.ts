import { QueryClient } from '@tanstack/react-query';
import { removePostEverywhere, restoreSnapshot, updatePostEverywhere } from '@/features/posts/postCache';

const post = (id: string, extra = {}) => ({ id, body: 'b', rating_count: 0, cursor_score: 1, ...extra }) as never;

describe('postCache', () => {
  it('updates every cached copy and can roll back', () => {
    const qc = new QueryClient();
    qc.setQueryData(['feed', 'latest'], { pages: [[post('a'), post('b')]], pageParams: [null] });
    qc.setQueryData(['post', 'a'], post('a'));
    qc.setQueryData(['comments', 'a', 'top'], { pages: [[{ id: 'a' }]], pageParams: [null] });

    const snap = updatePostEverywhere(qc, 'a', (p) => ({ ...p, rating_count: 9 }));
    expect((qc.getQueryData(['post', 'a']) as { rating_count: number }).rating_count).toBe(9);
    expect((qc.getQueryData(['feed', 'latest']) as { pages: { rating_count: number }[][] }).pages[0][0].rating_count).toBe(9);
    // unrelated caches untouched
    expect((qc.getQueryData(['comments', 'a', 'top']) as { pages: unknown[][] }).pages[0][0]).toEqual({ id: 'a' });

    restoreSnapshot(qc, snap);
    expect((qc.getQueryData(['post', 'a']) as { rating_count: number }).rating_count).toBe(0);
  });
  it('removes a post from lists', () => {
    const qc = new QueryClient();
    qc.setQueryData(['feed', 'for_you'], { pages: [[post('a'), post('b')]], pageParams: [null] });
    removePostEverywhere(qc, 'a');
    expect((qc.getQueryData(['feed', 'for_you']) as { pages: { id: string }[][] }).pages[0].map((p) => p.id)).toEqual(['b']);
  });
});
