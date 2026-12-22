// GET /d/:id (rewritten here by vercel.json). Server-rendered Open Graph page
// for a shared Arena debate. Reads the public `get_debate` RPC with the anon
// key, so only public debates resolve and the vote split stays hidden until
// the database says it's public.
import { renderDebatePage, renderNotFound, type DebateForPage } from '../lib/render.ts';
import { env, siteConfig } from '../lib/config.ts';

export const config = { runtime: 'edge' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function handler(req: Request): Promise<Response> {
  const cfg = siteConfig(req);
  const id = new URL(req.url).searchParams.get('id') ?? '';
  if (!UUID.test(id)) return html(renderNotFound(cfg), 404);

  const res = await fetch(`${env('SUPABASE_URL')}/rest/v1/rpc/get_debate`, {
    method: 'POST',
    headers: { apikey: env('SUPABASE_ANON_KEY'), Authorization: `Bearer ${env('SUPABASE_ANON_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_debate_id: id }),
  });
  if (!res.ok) return html(renderNotFound(cfg), 502, 'no-store');
  const row = (await res.json()) as DebateForPage | null;
  if (!row || !row.id) return html(renderNotFound(cfg), 404);
  return html(renderDebatePage(row, cfg), 200);
}

function html(body: string, status: number, cache = 'public, s-maxage=60, stale-while-revalidate=300') {
  return new Response(body, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': cache } });
}
