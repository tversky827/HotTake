import { AppState, Platform } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { focusManager, onlineManager, QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 10 * 60_000,
      retry: (failureCount, error) => {
        const hint = (error as { hint?: string })?.hint;
        // Don't retry business-rule errors; do retry transient network failures.
        if (hint) return false;
        return failureCount < 2;
      },
      refetchOnWindowFocus: true,
    },
    mutations: { retry: 0 },
  },
});

// Pause queries/mutations while offline; resume automatically on reconnect.
onlineManager.setEventListener((setOnline) =>
  NetInfo.addEventListener((state) => setOnline(!!state.isConnected)),
);

// Treat app foregrounding as "window focus" for refetching.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (status) => focusManager.setFocused(status === 'active'));
}

export const qk = {
  me: ['me'] as const,
  categories: ['categories'] as const,
  feed: (feed: string) => ['feed', feed] as const,
  discover: (list: string, category?: number | null) => ['discover', list, category ?? null] as const,
  post: (id: string) => ['post', id] as const,
  challenges: (id: string) => ['challenges', id] as const,
  comments: (postId: string, sort: string) => ['comments', postId, sort] as const,
  replies: (commentId: string) => ['replies', commentId] as const,
  profile: (username: string) => ['profile', username] as const,
  userPosts: (userId: string, kind: string, anon: boolean) => ['userPosts', userId, kind, anon] as const,
  notifications: ['notifications'] as const,
  unread: ['unread'] as const,
  settings: ['settings'] as const,
  blocked: ['blocked'] as const,
  muted: ['muted'] as const,
  battles: (filter: string) => ['battles', filter] as const,
  battle: (id: string) => ['battle', id] as const,
  battleComments: (id: string, sort: string) => ['battleComments', id, sort] as const,
  userBattles: (userId: string) => ['userBattles', userId] as const,
  dailyDebate: ['dailyDebate'] as const,
  dailyDebatePosts: (id: string, stance: string | null) => ['dailyDebatePosts', id, stance] as const,
  leaderboard: (board: string, period: string) => ['leaderboard', board, period] as const,
  search: (q: string, scope: string) => ['search', scope, q] as const,
};
