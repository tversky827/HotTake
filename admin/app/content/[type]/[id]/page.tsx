import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireStaff } from '@/lib/staff';
import { storagePublicUrl, supabaseServer } from '@/lib/supabase';
import { Flash, one, type SearchParams } from '@/components/Flash';
import { ContentActions } from '@/components/ContentActions';

type Content = {
  target_type: string; target_id: string; body: string; image_path: string | null; link_url: string | null; is_anonymous: boolean;
  author_username: string | null; moderation_status: string; created_at: string; deleted: boolean; open_reports: number; parent_post_id: string | null;
};
type Log = { id: string; created_at: string; moderator_username: string | null; action: string; reason: string | null; target_id: string };

const TYPES = new Set(['post', 'comment', 'battle']);
const UUID = /^[0-9a-f-]{36}$/i;

export default async function ContentDetail({ params, searchParams }: { params: Promise<{ type: string; id: string }>; searchParams: SearchParams }) {
  const staff = await requireStaff();
  const { type, id } = await params;
  if (!TYPES.has(type) || !UUID.test(id)) notFound();
  const sp = await searchParams;
  const sb = await supabaseServer();
  const [{ data, error }, { data: logData }] = await Promise.all([
    sb.rpc('admin_get_content', { p_target_type: type, p_target_id: id }),
    sb.rpc('admin_audit_log', { p_limit: 500 }),
  ]);
  const c = (Array.isArray(data) ? data[0] : data) as Content | undefined;
  if (!c && !error) notFound();
  const history = ((logData ?? []) as Log[]).filter((l) => l.target_id === id);
  const back = `/content/${type}/${id}`;
  return (
    <>
      <h1>{type[0].toUpperCase() + type.slice(1)}</h1>
      <Flash ok={one(sp.ok)} error={one(sp.error) ?? error?.message} />
      {c ? (
        <div className="card" style={{ display: 'grid', gap: 10 }}>
          <div className="small dim">
            {new Date(c.created_at).toLocaleString()} · <span className="badge">{c.moderation_status}</span>
            {c.deleted ? <> <span className="badge danger">deleted by author</span></> : null}
            {c.open_reports ? <> <span className="badge warn">{c.open_reports} open reports</span></> : null}
          </div>
          <div className="body" style={{ fontSize: 17 }}>{c.body}</div>
          {c.image_path ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={storagePublicUrl(c.is_anonymous ? 'anon-images' : 'post-images', c.image_path) ?? ''} alt="Attached" style={{ maxWidth: 420, borderRadius: 10 }} />
          ) : null}
          {c.link_url ? <div className="small">Link: <a href={c.link_url} rel="noopener noreferrer nofollow" target="_blank">{c.link_url}</a></div> : null}
          <div className="small">Author: {c.is_anonymous ? <span className="badge">Anonymous: identity hidden</span> : c.author_username ? <Link href={`/users?q=${c.author_username}`}>@{c.author_username}</Link> : '–'}</div>
          {c.parent_post_id ? <div className="small"><Link href={`/content/post/${c.parent_post_id}`}>{type === 'comment' ? 'Post this is on' : 'Take this challenges'}</Link></div> : null}
          <ContentActions targetType={type} targetId={id} status={c.moderation_status} isAnonymous={c.is_anonymous} back={back} isAdmin={staff.role === 'admin'} />
        </div>
      ) : null}
      <h2>History</h2>
      {history.length === 0 ? <p className="muted">No moderation history.</p> : (
        <table><tbody>
          {history.map((h) => (
            <tr key={h.id}><td className="small">{new Date(h.created_at).toLocaleString()}</td><td><span className="badge">{h.action}</span></td>
              <td className="small">{h.moderator_username ? `@${h.moderator_username}` : 'automated'}</td><td className="small muted">{h.reason}</td></tr>
          ))}
        </tbody></table>
      )}
    </>
  );
}
