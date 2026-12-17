import Link from 'next/link';
import { requireStaff } from '@/lib/staff';
import { supabaseServer } from '@/lib/supabase';
import { Flash, one, type SearchParams } from '@/components/Flash';
import { ContentActions } from '@/components/ContentActions';

type Item = { target_type: string; target_id: string; author_username: string | null; body: string; is_anonymous: boolean; created_at: string; report_count: number };

export default async function Review({ searchParams }: { searchParams: SearchParams }) {
  const staff = await requireStaff();
  const sp = await searchParams;
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc('admin_review_queue', { p_limit: 100 });
  const rows = (data ?? []) as Item[];
  return (
    <>
      <h1>Review queue</h1>
      <p className="muted">Held for review by the word filter, automated moderation, or the report threshold. Only the author can see these until you approve them.</p>
      <Flash ok={one(sp.ok)} error={one(sp.error) ?? error?.message} />
      {rows.length === 0 ? <p className="muted">Queue is empty.</p> : (
        <table>
          <thead><tr><th>Content</th><th>Author</th><th>Actions</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.target_id}>
                <td>
                  <span className="badge">{r.target_type}</span> <span className="small dim">{new Date(r.created_at).toLocaleString()}</span>
                  {r.report_count > 0 ? <> <span className="badge warn">{r.report_count} reports</span></> : null}
                  <div className="body">{r.body}</div>
                  <Link className="small" href={`/content/${r.target_type}/${r.target_id}`}>details</Link>
                </td>
                <td className="small">{r.is_anonymous ? <span className="badge">Anonymous</span> : `@${r.author_username}`}</td>
                <td><ContentActions targetType={r.target_type} targetId={r.target_id} status="under_review" isAnonymous={r.is_anonymous} back="/review" isAdmin={staff.role === 'admin'} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
