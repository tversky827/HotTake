// Automated moderation for new posts, comments and battles.
//
// Wire up Database Webhooks (Dashboard → Database → Webhooks), event INSERT,
// type "Supabase Edge Function" → moderate-content, header
// x-webhook-secret: <MODERATION_WEBHOOK_SECRET>, on tables:
//   public.posts, public.comments, public.battles, public.battle_participants
//
// Sends the text (and image, if any) to OpenAI's moderation endpoint (free,
// needs OPENAI_API_KEY) and hands the scores to public.apply_ml_moderation,
// which owns the decision rules (thresholds live in app_config). Content is
// already checked against the blocked-terms list before insert; this is the
// second layer. If the provider is down, content stays up and the error is
// logged. Reports and staff review still apply.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { normalizeOpenAI, openAIRequest, targetFromWebhook, type WebhookPayload } from './moderation.ts';

Deno.serve(async (req) => {
  const secret = Deno.env.get('MODERATION_WEBHOOK_SECRET');
  if (!secret || req.headers.get('x-webhook-secret') !== secret) return new Response('forbidden', { status: 403 });

  const target = targetFromWebhook((await req.json()) as WebhookPayload);
  if (!target || !target.text.trim()) return json({ skipped: true });

  const apiKey = Deno.env.get('OPENAI_API_KEY');
  if (!apiKey) return json({ error: 'OPENAI_API_KEY not configured' }, 503);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

  // Images: a short-lived signed URL, so nothing about the path is needed beyond this call.
  let imageUrl: string | null = null;
  if (target.imagePath && target.imageBucket) {
    const { data } = await admin.storage.from(target.imageBucket).createSignedUrl(target.imagePath, 120);
    imageUrl = data?.signedUrl ?? null;
  }

  const res = await fetch('https://api.openai.com/v1/moderations', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(openAIRequest(target.text, imageUrl)),
  });
  if (!res.ok) {
    console.error('moderation provider error', res.status, await res.text());
    return json({ error: 'provider_error' }, 502);
  }
  const { flagged, scores } = normalizeOpenAI(await res.json());

  const { data: decision, error } = await admin.rpc('apply_ml_moderation', {
    p_target_type: target.targetType,
    p_target_id: target.targetId,
    p_flagged: flagged,
    p_scores: scores,
    p_provider: 'openai',
  });
  if (error) {
    console.error('apply_ml_moderation failed', error);
    return json({ error: 'apply_failed' }, 500);
  }
  return json({ decision });
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}
