// Sends an Expo push notification for a newly inserted `notifications` row.
//
// Wire up with a Database Webhook (Dashboard → Database → Webhooks):
//   table: public.notifications, event: INSERT,
//   type: Supabase Edge Function → send-push,
//   header  x-webhook-secret: <PUSH_WEBHOOK_SECRET>
//
// Anonymity: the notification row's actor_id is already NULL for anonymous
// actions, and copy below never names anyone unless actor_id is set.
import { createClient } from 'jsr:@supabase/supabase-js@2';

type NotificationRow = {
  id: string;
  recipient_id: string;
  type: string;
  actor_id: string | null;
  post_id: string | null;
  debate_id?: string | null;
  data: Record<string, unknown>;
};

Deno.serve(async (req) => {
  const secret = Deno.env.get('PUSH_WEBHOOK_SECRET');
  if (!secret || req.headers.get('x-webhook-secret') !== secret) return new Response('forbidden', { status: 403 });

  const payload = await req.json();
  const n = payload.record as NotificationRow | undefined;
  if (!n) return new Response('no record', { status: 400 });

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

  const { data: settings } = await admin.from('user_settings').select('push_enabled').eq('user_id', n.recipient_id).single();
  if (!settings?.push_enabled) return ok('push disabled');

  const { data: tokens } = await admin.from('push_tokens').select('token').eq('user_id', n.recipient_id);
  if (!tokens?.length) return ok('no tokens');

  let actor = 'Someone';
  if (n.actor_id) {
    const { data: p } = await admin.from('profiles').select('username').eq('id', n.actor_id).single();
    if (p?.username) actor = `@${p.username}`;
  }

  const body = copy(n, actor);
  if (!body) return ok('type not pushed');

  const messages = tokens.map((t: { token: string }) => ({
    to: t.token,
    title: 'Hot Take',
    body,
    sound: null,
    data: { post_id: n.post_id, debate_id: n.debate_id ?? null, type: n.type, notification_id: n.id },
  }));

  const res = await fetch('https://exp.host/--/api/v2/push/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(messages),
  });
  const result = await res.json().catch(() => ({}));

  // Prune tokens Expo reports as no longer registered.
  const tickets: Array<{ status: string; details?: { error?: string } }> = result?.data ?? [];
  const dead = tickets
    .map((t, i) => (t.status === 'error' && t.details?.error === 'DeviceNotRegistered' ? messages[i].to : null))
    .filter(Boolean);
  if (dead.length) await admin.from('push_tokens').delete().in('token', dead);

  await admin.from('notifications').update({ pushed_at: new Date().toISOString() }).eq('id', n.id);
  return ok('sent');
});

function copy(n: NotificationRow, actor: string): string | null {
  switch (n.type) {
    case 'comment': return `${actor} commented on your take`;
    case 'reply': return `${actor} replied to your comment`;
    case 'challenge': return `${actor} challenged your take`;
    case 'follow': return `${actor} followed you`;
    case 'rating_milestone': return `Your take just hit ${n.data?.count} ratings`;
    case 'battle_won': return 'You won a Hot Take Battle!';
    case 'daily_debate': return "Today's Daily Debate is live";
    case 'debate_invite':
      return n.data?.declined ? `${actor} declined your Arena debate` : `${actor} invited you to an Arena debate: ${n.data?.topic ?? ''}`.trim();
    case 'debate_round':
      return n.data?.started ? `Debate on: ${n.data?.topic}` : `New round from ${actor}: ${n.data?.topic ?? ''}`.trim();
    case 'debate_result': return `The People's Verdict is in: ${n.data?.topic ?? 'a debate you follow'}`;
    case 'personality_status':
      return n.data?.approved ? "You're now a Verified Personality on Hot Take" : 'Update on your Verified Personality status';
    default: return null; // engagement + moderation stay in-app only
  }
}

function ok(msg: string) {
  return new Response(JSON.stringify({ ok: true, msg }), { headers: { 'Content-Type': 'application/json' } });
}
