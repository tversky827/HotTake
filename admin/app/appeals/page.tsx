import Link from 'next/link';
import { requireStaff } from '@/lib/staff';
import { supabaseServer } from '@/lib/supabase';
import { Flash, one, type SearchParams } from '@/components/Flash';
import { resolveAppeal } from '../actions';

type Appeal = { id: string; username: string | null; message: string; status: string; created_at: string; action: string | null; action_reason: string | null };
const STATUSES = ['open', 'upheld', 'overturned'];

export default async function Appeals({ searchParams }: { searchParams: SearchParams }) {
  await requireStaff();
  const sp = await searchParams;
  const status = STATUSES.includes(one(sp.status) ?? '') ? one(sp.status)! : 'open';
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc('admin_list_appeals', { p_status: status });
  const rows = (data ?? []) as Appeal[];
  const back = `/appeals?status=${status}`;
  return (
    <>
      <h1>Appeals</h1>
      <Flash ok={one(sp.ok)} error={one(sp.error) ?? error?.message} />
      <div className="tabs">{STATUSES.map((s) => <Link key={s} href={`/appeals?status=${s}`} className={s === status ? 'on' : ''}>{s}</Link>)}</div>
      {rows.length === 0 ? <p className="muted">Nothing here.</p> : (
        <table>
          <thead><tr><th>User</th><th>Appeal</th><th>Original action</th>{status === 'open' ? <th>Decision</th> : null}</tr></thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id}>
                <td className="small"><Link href={`/users?q=${a.username ?? ''}`}>@{a.username}</Link><br /><span className="dim">{new Date(a.created_at).toLocaleString()}</span></td>
                <td><div className="body">{a.message}</div></td>
                <td className="small">{a.action ? <span className="badge">{a.action}</span> : '–'} <span className="muted">{a.action_reason}</span></td>
                {status === 'open' ? (
                  <td>
                    <form action={resolveAppeal} className="inline">
                      <input type="hidden" name="appeal_id" value={a.id} /><input type="hidden" name="back" value={back} />
                      <input name="note" placeholder="Note" style={{ width: 140 }} />
                      <button name="overturn" value="true">Overturn</button>
                      <button name="overturn" value="false">Uphold</button>
                    </form>
                    <div className="small dim">Overturning records the decision; reinstate the account from Users if needed.</div>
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
