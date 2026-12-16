import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { qk } from '@/lib/queryClient';
import { useAuthStore } from '@/features/auth/authStore';

/**
 * Supabase Realtime: when a notification row is inserted for the current user
 * (RLS limits delivery to own rows), refresh the badge and inbox.
 */
export function useNotificationsRealtime() {
  const qc = useQueryClient();
  const userId = useAuthStore((s) => s.session?.user.id);

  useEffect(() => {
    if (!userId) return;
    const channel = supabase
      .channel(`notifications:${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${userId}` }, () => {
        void qc.invalidateQueries({ queryKey: qk.unread });
        void qc.invalidateQueries({ queryKey: qk.notifications });
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId, qc]);
}
