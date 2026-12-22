import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { qk } from '@/lib/queryClient';
import { useAuthStore } from '@/features/auth/authStore';

export function useArenaCategories() {
  return useQuery({ queryKey: qk.arenaCategories, queryFn: api.getArenaCategories, staleTime: 10 * 60_000 });
}

/** Signed-in viewer's Verified Personality status / application. */
export function useMyPersonalityStatus() {
  const signedIn = useAuthStore((s) => !!s.session);
  return useQuery({ queryKey: qk.myPersonalityStatus, queryFn: api.getMyPersonalityStatus, enabled: signedIn });
}
