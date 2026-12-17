import Link from 'next/link';
import { requireStaff } from '@/lib/staff';
import { supabaseServer } from '@/lib/supabase';
import { Flash, one, type SearchParams } from '@/components/Flash';

type Entry = { id: string; created_at: string; moderator_username: string | null; action: string; target_type: string | null; target_id: string | null; target_username: string | null; reason: string | null; metadata: Record<string, unknown> };

export default async function Audit({ searchParams }: { searchParams: SearchParams }) {
  await requireStaff();
  const sp = await searchParams;
  const before = one(sp.before) ?? null;
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc('admin_audit_log', { p_before: before, p_limit: 100 });
  const rows = (data ?? []) as Entry[];
  const contentTypes = new Set(['post', 'comment', 'battle']);
  return (
    <>
      <h1>Audit log</h1>
      <p className="muted">Every staff and automated action. Actions on anonymous content don’t show the author.</p>
      <Flash error={error?.message} />
      <table>
        <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Target</th><th>Reason</th></tr></thead>
        <tbody>
          {rows.map((e) => (
            <tr key={e.id}>
              <td className="small">{new Date(e.created_at).toLocaleString()}</td>
              <td className="small">{e.moderator_username ? `@${e.moderator_username}` : <span className="dim">system</span>}</td>
              <td><span className={`badge ${e.action.includes('remove') || e.action === 'ban' || e.action === 'reveal_author' ? 'danger' : ''}`}>{e.action}</span></td>
              <td className="small">
                {e.target_type}{' '}
                {e.target_type && e.target_id && contentTypes.has(e.target_type) ? <Link href={`/content/${e.target_type}/${e.target_id}`}>open</Link> : null}
                {e.target_username ? <> · @{e.target_username}</> : null}
              </td>
              <td className="small muted">{e.reason}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 100 ? <p><Link href={`/audit?before=${encodeURIComponent(rows[rows.length - 1].created_at)}`}>Older →</Link></p> : null}
    </>
  );
}
