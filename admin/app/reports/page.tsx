import Link from 'next/link';
import { requireStaff } from '@/lib/staff';
import { supabaseServer } from '@/lib/supabase';
import { Flash, one, type SearchParams } from '@/components/Flash';
import { dismissReport, setContentStatus } from '../actions';

type Report = {
  id: string; target_type: string; target_id: string; target_username: string | null; reason: string; details: string | null;
  content_snapshot: string | null; status: string; reporter_username: string | null; created_at: string;
  open_reports_on_target: number; target_is_anonymous: boolean | null; target_moderation_status: string | null;
};

const STATUSES = ['open', 'actioned', 'dismissed'] as const;

export default async function Reports({ searchParams }: { searchParams: SearchParams }) {
  await requireStaff();
  const sp = await searchParams;
  const status = (STATUSES as readonly string[]).includes(one(sp.status) ?? '') ? one(sp.status)! : 'open';
  const sb = await supabaseServer();
  const reason = one(sp.reason) === 'impersonation' ? 'impersonation' : null;
  // The RPC pages by time; the reason filter is applied to the newest 200 (the RPC's cap).
  const { data, error } = await sb.rpc('admin_list_reports', { p_status: status, p_limit: reason ? 200 : 100 });
  const rows = ((data ?? []) as Report[]).filter((r) => !reason || r.reason === reason);
  const back = `/reports?status=${status}${reason ? `&reason=${reason}` : ''}`;
  return (
    <>
      <h1>Reports</h1>
      <Flash ok={one(sp.ok)} error={one(sp.error) ?? error?.message} />
      <div className="tabs">
        {STATUSES.map((s) => <Link key={s} href={`/reports?status=${s}${reason ? `&reason=${reason}` : ''}`} className={s === status ? 'on' : ''}>{s}</Link>)}
      </div>
      <div className="tabs">
        <Link href={`/reports?status=${status}`} className={!reason ? 'on' : ''}>All reasons</Link>
        <Link href={`/reports?status=${status}&reason=impersonation`} className={reason ? 'on' : ''}>Impersonation</Link>
      </div>
      {rows.length === 0 ? <p className="muted">Nothing here.</p> : (
        <table>
          <thead><tr><th>Reported</th><th>Content</th><th>Reason</th><th>By</th>{status === 'open' ? <th>Actions</th> : null}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="small">{new Date(r.created_at).toLocaleString()}<br />
                  <span className="badge">{r.target_type}</span>{' '}
                  {r.open_reports_on_target > 1 ? <span className="badge warn">{r.open_reports_on_target} reports</span> : null}
                </td>
                <td>
                  <div className="body">{r.content_snapshot ?? <span className="dim">(no snapshot)</span>}</div>
                  <div className="small dim">
                    {r.target_type === 'user' ? `@${r.target_username}` : r.target_is_anonymous ? 'Anonymous author' : r.target_username ? `by @${r.target_username}` : ''}
                    {r.target_moderation_status ? <> · <span className="badge">{r.target_moderation_status}</span></> : null}
                    {r.target_type !== 'user' ? <> · <Link href={`/content/${r.target_type}/${r.target_id}`}>open</Link></> : null}
                  </div>
                </td>
                <td><span className="badge accent">{r.reason}</span>{r.details ? <div className="small muted">{r.details}</div> : null}</td>
                <td className="small">@{r.reporter_username ?? 'deleted'}</td>
                {status === 'open' ? (
                  <td>
                    {r.target_type !== 'user' && r.target_moderation_status !== 'removed' ? (
                      <form action={setContentStatus} className="inline">
                        <input type="hidden" name="target_type" value={r.target_type} />
                        <input type="hidden" name="target_id" value={r.target_id} />
                        <input type="hidden" name="status" value="removed" />
                        <input type="hidden" name="back" value={back} />
                        <input name="reason" defaultValue={r.reason} aria-label="Removal reason" style={{ width: 110 }} />
                        <button className="danger">Remove</button>
                      </form>
                    ) : null}
                    {r.target_type === 'user' && r.target_username ? <Link href={`/users?q=${r.target_username}`}>Review user</Link> : null}
                    <form action={dismissReport} className="inline">
                      <input type="hidden" name="report_id" value={r.id} />
                      <input type="hidden" name="back" value={back} />
                      <button>Dismiss</button>
                    </form>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
