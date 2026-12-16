import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { qk } from '@/lib/queryClient';

export function useCategories() {
  return useQuery({ queryKey: qk.categories, queryFn: api.getCategories, staleTime: 60 * 60_000 });
}
