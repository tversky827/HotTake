import Link from 'next/link';
import { requireStaff } from '@/lib/staff';
import { supabaseServer } from '@/lib/supabase';
import { Flash, one, type SearchParams } from '@/components/Flash';
import { cancelArenaDebate, featureTarget, unfeatureTarget } from '../actions';

type Side = { user_id: string; username: string; display_name: string | null; position: string | null; accepted: boolean };
type Debate = {
  id: string; topic: string; category_name: string; subcategory_name: string | null; status: string; raw_status: string;
  moderation_status: string; round_count: number; include_finals: boolean; votes_a: number; votes_b: number;
  follower_count: number; is_featured: boolean; created_at: string; voting_ends_at: string | null; side_a: Side; side_b: Side;
};

const FILTERS = ['all', 'invited', 'active', 'voting', 'closed', 'declined', 'cancelled'] as const;

/** Host vs Host debates: monitor invitations, feature, cancel. Rounds are posts, so they're moderated like takes. */
export default async function ArenaDebates({ searchParams }: { searchParams: SearchParams }) {
  await requireStaff();
  const sp = await searchParams;
  const status = (FILTERS as readonly string[]).includes(one(sp.status) ?? '') ? one(sp.status)! : 'all';
  const back = `/arena?status=${status}`;
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc('admin_list_debates', { p_status: status === 'all' ? null : status, p_limit: 200 });
  const rows = (data ?? []) as Debate[];
  return (
    <>
      <h1>Arena debates</h1>
      <p className="muted small">
        Each round is a normal post: remove a single round from the report queue or the content page. Cancelling hides the
        whole debate and its rounds from everyone but staff.
      </p>
      <Flash ok={one(sp.ok)} error={one(sp.error) ?? error?.message} />
      <div className="tabs">
        {FILTERS.map((f) => (
          <Link key={f} href={`/arena?status=${f}`} className={f === status ? 'on' : undefined}>{f}</Link>
        ))}
      </div>
      <table>
        <thead><tr><th>Debate</th><th>Sides</th><th>Status</th><th>Rounds</th><th>Votes</th><th>Actions</th></tr></thead>
        <tbody>
          {rows.map((d) => (
            <tr key={d.id}>
              <td>
                <strong>{d.topic}</strong>
                <div className="small muted">{d.category_name}{d.subcategory_name ? ` › ${d.subcategory_name}` : ''} · {new Date(d.created_at).toISOString().slice(0, 10)} · {d.follower_count} following</div>
              </td>
              <td className="small">
                <div>A: @{d.side_a.username} {d.side_a.accepted ? '' : <span className="badge warn">not accepted</span>}</div>
                <div>B: @{d.side_b.username} {d.side_b.accepted ? '' : <span className="badge warn">not accepted</span>}</div>
              </td>
              <td>
                <span className={`badge ${d.status === 'active' || d.status === 'voting' ? 'accent' : ''}`}>{d.status}</span>
                {d.moderation_status !== 'published' ? <div><span className="badge danger">{d.moderation_status}</span></div> : null}
                {d.is_featured ? <div><span className="badge ok">featured</span></div> : null}
              </td>
              <td>{d.round_count}/{d.include_finals ? 6 : 4}</td>
              <td className="small">{d.votes_a} – {d.votes_b}</td>
              <td>
                <div className="stack">
                  {d.moderation_status === 'published' && ['active', 'voting', 'closed'].includes(d.raw_status) ? (
                    <form action={d.is_featured ? unfeatureTarget : featureTarget} className="inline">
                      <input type="hidden" name="back" value={back} />
                      <input type="hidden" name="target_type" value="debate" />
                      <input type="hidden" name="target_id" value={d.id} />
                      {!d.is_featured ? (
                        <select name="days" defaultValue="3" aria-label="Feature for"><option value="1">1 day</option><option value="3">3 days</option><option value="7">7 days</option></select>
                      ) : null}
                      <button>{d.is_featured ? 'Unfeature' : 'Feature'}</button>
                    </form>
                  ) : null}
                  {d.raw_status !== 'cancelled' ? (
                    <form action={cancelArenaDebate} className="inline">
                      <input type="hidden" name="back" value={back} />
                      <input type="hidden" name="debate_id" value={d.id} />
                      <input name="reason" placeholder="Reason" required minLength={3} style={{ width: 140 }} />
                      <button className="danger">Cancel</button>
                    </form>
                  ) : null}
                </div>
              </td>
            </tr>
          ))}
          {rows.length === 0 ? <tr><td colSpan={6} className="muted">No debates.</td></tr> : null}
        </tbody>
      </table>
    </>
  );
}
