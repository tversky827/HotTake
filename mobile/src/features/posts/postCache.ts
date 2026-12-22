import type { InfiniteData, QueryClient } from '@tanstack/react-query';
import type { PostCard } from '@/lib/api/types';

/** Query-key roots whose data contains PostCards. */
const POST_ROOTS = new Set(['feed', 'discover', 'post', 'challenges', 'userPosts', 'search', 'dailyDebatePosts', 'arenaFeed', 'debateRounds']);

type Snapshot = Array<[readonly unknown[], unknown]>;

/**
 * Applies `update` to every cached copy of a post (feeds, discover, detail,
 * profile lists) so an action in one place is reflected everywhere. Returns a
 * snapshot for rollback.
 */
export function updatePostEverywhere(qc: QueryClient, postId: string, update: (p: PostCard) => PostCard | null): Snapshot {
  const snapshot: Snapshot = [];
  for (const q of qc.getQueryCache().findAll()) {
    const root = q.queryKey[0];
    if (typeof root !== 'string' || !POST_ROOTS.has(root)) continue;
    const data = q.state.data;
    if (!data) continue;
    let changed = false;
    let next: unknown = data;

    if (isInfinite(data)) {
      const pages = data.pages.map((page) => {
        if (!Array.isArray(page)) return page;
        let pageChanged = false;
        const mapped = page.flatMap((p: PostCard) => {
          if (p?.id !== postId) return [p];
          pageChanged = true;
          const u = update(p);
          return u ? [u] : [];
        });
        if (pageChanged) changed = true;
        return pageChanged ? mapped : page;
      });
      if (changed) next = { ...data, pages };
    } else if (isPost(data) && data.id === postId) {
      next = update(data);
      changed = true;
    }

    if (changed) {
      snapshot.push([q.queryKey, data]);
      qc.setQueryData(q.queryKey, next);
    }
  }
  return snapshot;
}

export function restoreSnapshot(qc: QueryClient, snapshot: Snapshot) {
  for (const [key, data] of snapshot) qc.setQueryData(key, data);
}

/** Remove a post from all lists (e.g. after delete, block, or report). */
export function removePostEverywhere(qc: QueryClient, postId: string) {
  return updatePostEverywhere(qc, postId, () => null);
}

function isInfinite(d: unknown): d is InfiniteData<PostCard[]> {
  return !!d && typeof d === 'object' && Array.isArray((d as InfiniteData<unknown>).pages);
}
function isPost(d: unknown): d is PostCard {
  return !!d && typeof d === 'object' && 'body' in (d as object) && 'rating_count' in (d as object);
}
