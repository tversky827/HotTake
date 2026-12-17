import { cache } from 'react';
import { redirect } from 'next/navigation';
import { supabaseServer } from './supabase';

export type Staff = { id: string; username: string; role: 'moderator' | 'admin' };

/**
 * The signed-in user if they are staff, else null. This only decides what
 * the UI shows. Every admin RPC checks the role again in Postgres.
 */
export const getStaff = cache(async (): Promise<Staff | null> => {
  const sb = await supabaseServer();
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) return null;
  const { data } = await sb.rpc('get_my_account');
  const me = Array.isArray(data) ? data[0] : data;
  if (!me || (me.role !== 'moderator' && me.role !== 'admin') || me.status !== 'active') return null;
  return { id: me.id, username: me.username, role: me.role };
});

export async function requireStaff(): Promise<Staff> {
  const s = await getStaff();
  if (!s) redirect('/login');
  return s;
}
