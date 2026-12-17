import { requireStaff } from '@/lib/staff';
import { supabaseServer } from '@/lib/supabase';
import { Flash, one, type SearchParams } from '@/components/Flash';
import { setUserFlags, setUserStatus } from '../actions';

type User = {
  id: string; username: string | null; display_name: string | null; email: string | null; role: string; status: string;
  suspended_until: string | null; is_verified: boolean; is_creator: boolean; created_at: string;
  post_count: number; report_count: number; shares_banned_device: boolean;
};

export default async function Users({ searchParams }: { searchParams: SearchParams }) {
  const staff = await requireStaff();
  const isAdmin = staff.role === 'admin';
  const sp = await searchParams;
  const q = (one(sp.q) ?? '').trim();
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc('admin_search_users', { p_query: q || null, p_limit: 50 });
  const rows = (data ?? []) as User[];
  const back = q ? `/users?q=${encodeURIComponent(q)}` : '/users';
  return (
    <>
      <h1>Users</h1>
      <Flash ok={one(sp.ok)} error={one(sp.error) ?? error?.message} />
      <form className="inline" style={{ marginBottom: 16 }}>
        <input name="q" defaultValue={q} placeholder="Username, name or email" style={{ minWidth: 280 }} />
        <button>Search</button>
      </form>
      <table>
        <thead><tr><th>User</th><th>Status</th><th>Activity</th><th>Actions</th></tr></thead>
        <tbody>
          {rows.map((u) => (
            <tr key={u.id}>
              <td>
                <strong>@{u.username ?? '(not onboarded)'}</strong> {u.is_verified ? <span className="badge accent">verified</span> : null}{' '}
                {u.is_creator ? <span className="badge">creator</span> : null} {u.role !== 'user' ? <span className="badge warn">{u.role}</span> : null}
                <div className="small muted">{u.display_name}</div>
                <div className="small dim">{u.email} · joined {new Date(u.created_at).toLocaleDateString()}</div>
              </td>
              <td>
                <span className={`badge ${u.status === 'active' ? 'ok' : 'danger'}`}>{u.status}</span>
                {u.suspended_until ? <div className="small dim">until {new Date(u.suspended_until).toLocaleString()}</div> : null}
                {u.shares_banned_device ? <div><span className="badge danger">shares a device with a banned account</span></div> : null}
              </td>
              <td className="small">{u.post_count} takes<br />{u.report_count} reports against</td>
              <td>
                {u.status === 'active' ? (
                  <form action={setUserStatus} className="inline">
                    <input type="hidden" name="user_id" value={u.id} /><input type="hidden" name="back" value={back} />
                    <select name="status" defaultValue="suspended"><option value="suspended">Suspend</option><option value="banned">Ban</option></select>
                    <select name="duration" defaultValue="7d" aria-label="Suspension length"><option value="1d">1 day</option><option value="7d">7 days</option><option value="30d">30 days</option></select>
                    <input name="reason" placeholder="Reason" required style={{ width: 130 }} />
                    <button className="danger">Apply</button>
                  </form>
                ) : u.status !== 'deleted' ? (
                  <form action={setUserStatus} className="inline">
                    <input type="hidden" name="user_id" value={u.id} /><input type="hidden" name="back" value={back} />
                    <input type="hidden" name="status" value="active" />
                    <input name="reason" placeholder="Note" style={{ width: 130 }} />
                    <button>Reinstate</button>
                  </form>
                ) : null}
                {isAdmin ? (
                  <details>
                    <summary>Badges & role</summary>
                    <form action={setUserFlags} className="inline" style={{ marginTop: 6 }}>
                      <input type="hidden" name="user_id" value={u.id} /><input type="hidden" name="back" value={back} />
                      <select name="is_verified" defaultValue={String(u.is_verified)} aria-label="Verified"><option value="true">Verified</option><option value="false">Not verified</option></select>
                      <select name="is_creator" defaultValue={String(u.is_creator)} aria-label="Creator"><option value="true">Creator</option><option value="false">Not creator</option></select>
                      <select name="role" defaultValue={u.role} aria-label="Role"><option value="user">user</option><option value="moderator">moderator</option><option value="admin">admin</option></select>
                      <input name="reason" placeholder="Reason" style={{ width: 120 }} />
                      <button>Save</button>
                    </form>
                  </details>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 ? <p className="muted">No users found.</p> : null}
    </>
  );
}
