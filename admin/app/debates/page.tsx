import { requireStaff } from '@/lib/staff';
import { supabaseServer } from '@/lib/supabase';
import { Flash, one, type SearchParams } from '@/components/Flash';
import { upsertDailyDebate } from '../actions';

type Debate = { id: string; debate_date: string; question: string; description: string | null; category_id: number | null; sponsor_name: string | null; submissions: number };
type Category = { id: number; name: string; is_active: boolean };

export default async function Debates({ searchParams }: { searchParams: SearchParams }) {
  await requireStaff();
  const sp = await searchParams;
  const sb = await supabaseServer();
  const [{ data, error }, { data: cats }] = await Promise.all([sb.rpc('admin_list_daily_debates', {}), sb.rpc('admin_list_categories')]);
  const rows = (data ?? []) as Debate[];
  const categories = ((cats ?? []) as Category[]).filter((c) => c.is_active);
  const today = new Date().toISOString().slice(0, 10);
  const scheduled = new Set(rows.map((r) => r.debate_date));
  const gaps = Array.from({ length: 14 }, (_, i) => new Date(Date.now() + i * 86_400_000).toISOString().slice(0, 10)).filter((d) => !scheduled.has(d));
  return (
    <>
      <h1>Daily Debates</h1>
      <Flash ok={one(sp.ok)} error={one(sp.error) ?? error?.message} />
      {gaps.length ? <p className="flash error">No debate scheduled for: {gaps.join(', ')}</p> : null}
      <div className="card">
        <h2 style={{ marginTop: 0 }}>Schedule or edit a debate</h2>
        <form action={upsertDailyDebate} className="stack">
          <input type="hidden" name="back" value="/debates" />
          <label className="small muted">Date (UTC). Saving an existing date replaces it.<br /><input type="date" name="date" defaultValue={gaps[0] ?? today} required /></label>
          <input name="question" placeholder="Should tipping be abolished?" minLength={5} maxLength={200} required />
          <textarea name="description" placeholder="Optional context" />
          <select name="category_id" defaultValue=""><option value="">No category</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <input name="sponsor_name" placeholder="Sponsor name (only if paid; shown as “Sponsored”)" />
          <button className="primary">Save</button>
        </form>
      </div>
      <h2>Recent and upcoming</h2>
      <table>
        <thead><tr><th>Date</th><th>Question</th><th>Answers</th></tr></thead>
        <tbody>
          {rows.map((d) => (
            <tr key={d.id}>
              <td className="small">{d.debate_date}{d.debate_date === today ? <> <span className="badge accent">today</span></> : null}</td>
              <td>{d.question}{d.sponsor_name ? <> <span className="badge warn">Sponsored · {d.sponsor_name}</span></> : null}<div className="small muted">{d.description}</div></td>
              <td className="small">{d.submissions}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
