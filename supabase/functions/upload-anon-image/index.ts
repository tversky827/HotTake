// Uploads an image for an ANONYMOUS take under a random path so the public
// URL can't reveal the author (public buckets elsewhere use "<user_id>/…").
// Ownership is recorded server-side in public.anon_image_uploads, which
// create_post checks before accepting the path.
//
// Request: POST multipart/form-data with field "file" (jpeg/png/webp, ≤5MB).
// Response: { path }
import { createClient } from 'jsr:@supabase/supabase-js@2';

const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_PER_HOUR = 10;

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const userClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data: u } = await userClient.auth.getUser();
  if (!u.user) return json({ error: 'not_authenticated' }, 401);

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

  const { data: profile } = await admin.from('profiles').select('status, suspended_until').eq('id', u.user.id).single();
  if (!profile || profile.status === 'banned' || (profile.status === 'suspended' && (!profile.suspended_until || new Date(profile.suspended_until) > new Date()))) {
    return json({ error: 'account_restricted' }, 403);
  }

  const since = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await admin.from('anon_image_uploads').select('path', { count: 'exact', head: true }).eq('user_id', u.user.id).gte('created_at', since);
  if ((count ?? 0) >= MAX_PER_HOUR) return json({ error: 'rate_limited' }, 429);

  const form = await req.formData();
  const file = form.get('file');
  if (!(file instanceof File)) return json({ error: 'missing_file' }, 400);
  if (!ALLOWED.has(file.type)) return json({ error: 'unsupported_type' }, 415);
  if (file.size > MAX_BYTES) return json({ error: 'too_large' }, 413);

  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  const path = `${crypto.randomUUID()}/${crypto.randomUUID()}.${ext}`;
  const { error } = await admin.storage.from('anon-images').upload(path, file, { contentType: file.type });
  if (error) return json({ error: 'upload_failed' }, 500);

  await admin.from('anon_image_uploads').insert({ path, user_id: u.user.id });
  return json({ path });
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}
