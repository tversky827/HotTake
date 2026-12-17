// Deletes the calling user's account and personal data (App Store guideline 5.1.1(v)).
//
// Flow: verify the caller's JWT -> delete their Storage objects -> delete the
// auth user. Postgres ON DELETE CASCADE removes the profile, settings, posts
// (public AND anonymous), comments, ratings, follows, blocks, notifications,
// device records and analytics links. Moderation evidence (reports, moderation
// log) is retained with identity links nulled, as disclosed in the privacy policy.
//
// Sign in with Apple users: the app re-authenticates with Apple and sends
// { appleAuthorizationCode } so the user's Apple tokens can be revoked first
// (see apple.ts; needs APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_CLIENT_ID,
// APPLE_PRIVATE_KEY). Revocation failure is logged but never blocks deletion —
// the user's right to delete comes first.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { appleConfigFromEnv, revokeWithAuthorizationCode, type RevokeResult } from './apple.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

  // Identify the caller from their own JWT — never from the request body.
  const userClient = createClient(url, anonKey, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData.user) return json({ error: 'not_authenticated' }, 401);
  const userId = userData.user.id;

  const body = (await req.json().catch(() => ({}))) as { appleAuthorizationCode?: unknown };
  const providers: string[] = userData.user.app_metadata?.providers ?? [userData.user.app_metadata?.provider].filter(Boolean);
  let apple: RevokeResult | null = null;
  if (providers.includes('apple')) {
    const cfg = appleConfigFromEnv((k) => Deno.env.get(k));
    const code = typeof body.appleAuthorizationCode === 'string' ? body.appleAuthorizationCode : null;
    if (!cfg) apple = { revoked: false, reason: 'apple_not_configured' };
    else if (!code) apple = { revoked: false, reason: 'no_authorization_code' };
    else apple = await revokeWithAuthorizationCode(code, cfg);
    if (!apple.revoked) console.error('apple token revocation failed', userId, apple.reason);
  }

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

  // Remove uploaded files under the user's folders.
  for (const bucket of ['avatars', 'post-images']) {
    await removeFolder(admin, bucket, userId);
  }
  const { data: anonImages } = await admin.from('anon_image_uploads').select('path').eq('user_id', userId);
  if (anonImages?.length) {
    await admin.storage.from('anon-images').remove(anonImages.map((r: { path: string }) => r.path));
  }

  const { error: delErr } = await admin.auth.admin.deleteUser(userId);
  if (delErr) {
    console.error('delete-account failed', userId, delErr.message);
    return json({ error: 'delete_failed' }, 500);
  }
  return json({ ok: true, apple_revoked: apple ? apple.revoked : null });
});

async function removeFolder(admin: ReturnType<typeof createClient>, bucket: string, folder: string) {
  for (;;) {
    const { data, error } = await admin.storage.from(bucket).list(folder, { limit: 100 });
    if (error || !data?.length) return;
    await admin.storage.from(bucket).remove(data.map((f) => `${folder}/${f.name}`));
    if (data.length < 100) return;
  }
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}
