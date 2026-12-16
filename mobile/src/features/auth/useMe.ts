import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { qk } from '@/lib/queryClient';
import { useAuthStore } from './authStore';

/** The signed-in user's private account row (null when signed out). */
export function useMe() {
  const userId = useAuthStore((s) => s.session?.user.id);
  return useQuery({
    queryKey: [...qk.me, userId],
    queryFn: api.getMyAccount,
    enabled: !!userId,
    staleTime: 60_000,
  });
}
