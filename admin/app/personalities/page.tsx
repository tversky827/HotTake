import Link from 'next/link';
import { requireStaff } from '@/lib/staff';
import { supabaseServer } from '@/lib/supabase';
import { Flash, one, type SearchParams } from '@/components/Flash';
import { featureTarget, reviewPersonalityApplication, revokePersonality, unfeatureTarget } from '../actions';

type Application = {
  id: string; user_id: string; username: string | null; display_name: string | null; email: string | null;
  account_created_at: string; follower_count: number; public_role: string; affiliation: string | null;
  links: Array<{ label: string | null; url: string }>; categories: string[]; evidence: string; status: string;
  review_note: string | null; reviewer_username: string | null; created_at: string; reviewed_at: string | null;
};
type Personality = {
  id: string; username: string; display_name: string | null; public_role: string | null; affiliation: string | null;
  categories: string[]; follower_count: number; verified_at: string | null; verified_by_username: string | null;
  is_featured: boolean; open_impersonation_reports: number;
};

const TABS = ['pending', 'approved', 'rejected', 'verified'] as const;
const date = (s: string | null) => (s ? new Date(s).toISOString().slice(0, 10) : '—');

/** Verified Personality applications and designations. Approve/reject/revoke are admin-only (enforced in Postgres). */
export default async function Personalities({ searchParams }: { searchParams: SearchParams }) {
  const staff = await requireStaff();
  const isAdmin = staff.role === 'admin';
  const sp = await searchParams;
  const tab = (TABS as readonly string[]).includes(one(sp.tab) ?? '') ? (one(sp.tab) as (typeof TABS)[number]) : 'pending';
  const q = one(sp.q) ?? null;
  const back = `/personalities?tab=${tab}${q ? `&q=${encodeURIComponent(q)}` : ''}`;
  const sb = await supabaseServer();

  return (
    <>
      <h1>Verified Personalities</h1>
      <p className="muted small">
        The designation confirms identity only; it is never an endorsement. Only admins can approve, reject or revoke.
        Every decision is written to the audit log and the user is notified.
      </p>
      <Flash ok={one(sp.ok)} error={one(sp.error)} />
      <div className="tabs">
        {TABS.map((t) => (
          <Link key={t} href={`/personalities?tab=${t}`} className={t === tab ? 'on' : undefined}>
            {t === 'verified' ? 'Verified accounts' : `${t[0].toUpperCase()}${t.slice(1)} applications`}
          </Link>
        ))}
      </div>
      {tab === 'verified' ? <Verified back={back} q={q} isAdmin={isAdmin} sb={sb} /> : <Applications status={tab} back={back} isAdmin={isAdmin} sb={sb} />}
    </>
  );
}

type Sb = Awaited<ReturnType<typeof supabaseServer>>;

async function Applications({ status, back, isAdmin, sb }: { status: string; back: string; isAdmin: boolean; sb: Sb }) {
  const { data, error } = await sb.rpc('admin_list_personality_applications', { p_status: status, p_limit: 100 });
  const rows = (data ?? []) as Application[];
  if (error) return <p className="flash error">{error.message}</p>;
  if (rows.length === 0) return <p className="muted">No {status} applications.</p>;
  return (
    <div className="stack">
      {rows.map((a) => (
        <div key={a.id} className="card">
          <div className="row between">
            <div>
              <strong>{a.display_name ?? a.username}</strong>{' '}
              {a.username ? <Link href={`/users?q=${a.username}`} className="small">@{a.username}</Link> : null}
              <div className="small muted">
                {a.email ?? 'no email'} · account since {date(a.account_created_at)} · {a.follower_count} followers · applied {date(a.created_at)}
              </div>
            </div>
            <span className={`badge ${a.status === 'pending' ? 'accent' : ''}`}>{a.status}</span>
          </div>
          <p><strong>{a.public_role}</strong>{a.affiliation ? ` · ${a.affiliation}` : ''} — {a.categories.join(', ')}</p>
          {a.links.length ? (
            <ul className="small">
              {a.links.map((l) => (
                <li key={l.url}><a href={l.url} target="_blank" rel="noreferrer noopener">{l.url}</a></li>
              ))}
            </ul>
          ) : <p className="small muted">No links given.</p>}
          <p className="small"><span className="muted">How to confirm:</span> {a.evidence}</p>
          {a.review_note ? <p className="small muted">Note{a.reviewer_username ? ` from @${a.reviewer_username}` : ''}: {a.review_note}</p> : null}
          {a.status === 'pending' ? (
            isAdmin ? (
              <div className="row">
                <form action={reviewPersonalityApplication} className="inline">
                  <input type="hidden" name="back" value={back} />
                  <input type="hidden" name="id" value={a.id} />
                  <input type="hidden" name="approve" value="true" />
                  <input name="note" placeholder="Optional note to the applicant" style={{ width: 220 }} />
                  <button className="primary">Approve</button>
                </form>
                <form action={reviewPersonalityApplication} className="inline">
                  <input type="hidden" name="back" value={back} />
                  <input type="hidden" name="id" value={a.id} />
                  <input type="hidden" name="approve" value="false" />
                  <input name="note" placeholder="Reason (sent to the applicant)" required minLength={5} style={{ width: 240 }} />
                  <button className="danger">Reject</button>
                </form>
              </div>
            ) : <p className="small muted">An admin needs to decide this one.</p>
          ) : null}
        </div>
      ))}
    </div>
  );
}

async function Verified({ back, q, isAdmin, sb }: { back: string; q: string | null; isAdmin: boolean; sb: Sb }) {
  const { data, error } = await sb.rpc('admin_list_personalities', { p_query: q, p_limit: 200 });
  const rows = (data ?? []) as Personality[];
  return (
    <>
      <form className="inline" style={{ marginBottom: 12 }}>
        <input type="hidden" name="tab" value="verified" />
        <input name="q" defaultValue={q ?? ''} placeholder="Search username or name" />
        <button>Search</button>
        <Link href="/reports?reason=impersonation" className="small">Open impersonation reports →</Link>
      </form>
      {error ? <p className="flash error">{error.message}</p> : null}
      <table>
        <thead><tr><th>Personality</th><th>Role</th><th>Categories</th><th>Followers</th><th>Verified</th><th>Impersonation reports</th><th>Actions</th></tr></thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.id}>
              <td><strong>{p.display_name ?? p.username}</strong><div className="small"><Link href={`/users?q=${p.username}`}>@{p.username}</Link></div></td>
              <td className="small">{[p.public_role, p.affiliation].filter(Boolean).join(' · ')}</td>
              <td className="small">{p.categories.join(', ')}</td>
              <td>{p.follower_count}</td>
              <td className="small">{date(p.verified_at)}{p.verified_by_username ? ` by @${p.verified_by_username}` : ''}</td>
              <td>{p.open_impersonation_reports > 0 ? <span className="badge accent">{p.open_impersonation_reports} open</span> : <span className="dim">0</span>}</td>
              <td>
                <div className="stack">
                  <form action={p.is_featured ? unfeatureTarget : featureTarget} className="inline">
                    <input type="hidden" name="back" value={back} />
                    <input type="hidden" name="target_type" value="personality" />
                    <input type="hidden" name="target_id" value={p.id} />
                    {!p.is_featured ? (
                      <select name="days" defaultValue="7" aria-label="Feature for"><option value="1">1 day</option><option value="7">7 days</option><option value="30">30 days</option></select>
                    ) : null}
                    <button>{p.is_featured ? 'Unfeature' : 'Feature'}</button>
                  </form>
                  {isAdmin ? (
                    <form action={revokePersonality} className="inline">
                      <input type="hidden" name="back" value={back} />
                      <input type="hidden" name="user_id" value={p.id} />
                      <input name="reason" placeholder="Reason (sent to the user)" required minLength={5} style={{ width: 180 }} />
                      <button className="danger">Revoke</button>
                    </form>
                  ) : null}
                </div>
              </td>
            </tr>
          ))}
          {rows.length === 0 ? <tr><td colSpan={7} className="muted">No Verified Personalities{q ? ` matching “${q}”` : ''}.</td></tr> : null}
        </tbody>
      </table>
    </>
  );
}
