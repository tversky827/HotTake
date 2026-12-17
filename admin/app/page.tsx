import { requireStaff } from '@/lib/staff';
import { supabaseServer } from '@/lib/supabase';
import { Flash } from '@/components/Flash';

type Metrics = Record<string, number | null> & { daily_active_series?: Array<{ day: string; users: number }> };

const pct = (v: number | null | undefined) => (v == null ? '–' : `${Math.round(Number(v) * 1000) / 10}%`);
const num = (v: number | null | undefined) => (v == null ? '–' : Number(v).toLocaleString());

export default async function Overview() {
  await requireStaff();
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc('admin_metrics', { p_days: 30 });
  if (error) return <Flash error={error.message} />;
  const m = (data ?? {}) as Metrics;
  const series = m.daily_active_series ?? [];
  const max = Math.max(1, ...series.map((s) => s.users));
  const stats: Array<[string, string]> = [
    ['Daily active', num(m.dau)], ['Monthly active', num(m.mau)], ['Total users', num(m.total_users)], ['New users (7d)', num(m.new_users_7d)],
    ['D1 retention', pct(m.retention_d1)], ['D7 retention', pct(m.retention_d7)], ['D30 retention', pct(m.retention_d30)],
    ['Avg session', m.avg_session_seconds_7d == null ? '–' : `${Math.round(Number(m.avg_session_seconds_7d))}s`],
    ['Takes (7d)', num(m.posts_7d)], ['Anonymous takes (7d)', num(m.anonymous_posts_7d)], ['Ratings (7d)', num(m.ratings_7d)],
    ['Comments (7d)', num(m.comments_7d)], ['Shares (7d)', num(m.shares_7d)],
    ['Open reports', num(m.open_reports)], ['Reports (7d)', num(m.reports_7d)], ['Mod actions (7d)', num(m.moderation_actions_7d)],
  ];
  return (
    <>
      <h1>Overview</h1>
      <div className="grid">
        {stats.map(([k, v]) => (
          <div key={k} className="card stat"><div className="v">{v}</div><div className="k">{k}</div></div>
        ))}
      </div>
      <h2>Daily active users, last 30 days</h2>
      <div className="card">
        {series.length ? (
          <div className="bars" role="img" aria-label="Daily active users chart">
            {series.map((s) => <div key={s.day} title={`${s.day}: ${s.users}`} style={{ height: `${(s.users / max) * 100}%` }} />)}
          </div>
        ) : <p className="muted">No activity recorded yet.</p>}
      </div>
      <p className="dim small">Activity comes from the app’s own analytics events. Users who opt out aren’t counted.</p>
    </>
  );
}
