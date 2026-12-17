// Pure helpers for the moderate-content function (no Deno APIs, so they can
// be unit-tested with `node --test`).

export type WebhookPayload = {
  type: 'INSERT' | 'UPDATE' | 'DELETE';
  table: string;
  record: Record<string, unknown> | null;
};

export type ModerationTarget = {
  targetType: 'post' | 'comment' | 'battle';
  targetId: string;
  text: string;
  /** Storage object path, if the content has an image. */
  imagePath: string | null;
  imageBucket: 'post-images' | 'anon-images' | null;
};

/** Maps a Database Webhook payload to what we need to moderate, or null to ignore it. */
export function targetFromWebhook(p: WebhookPayload): ModerationTarget | null {
  if (p.type !== 'INSERT' || !p.record) return null;
  const r = p.record;
  if (p.table === 'posts') {
    const anon = r.is_anonymous === true;
    const image = typeof r.image_path === 'string' ? r.image_path : null;
    return {
      targetType: 'post', targetId: String(r.id), text: String(r.body ?? ''),
      imagePath: image, imageBucket: image ? (anon ? 'anon-images' : 'post-images') : null,
    };
  }
  if (p.table === 'comments') {
    return { targetType: 'comment', targetId: String(r.id), text: String(r.body ?? ''), imagePath: null, imageBucket: null };
  }
  if (p.table === 'battles') {
    return { targetType: 'battle', targetId: String(r.id), text: String(r.topic ?? ''), imagePath: null, imageBucket: null };
  }
  if (p.table === 'battle_participants') {
    // A battle side's text: moderate it against the battle.
    return { targetType: 'battle', targetId: String(r.battle_id), text: String(r.body ?? ''), imagePath: null, imageBucket: null };
  }
  return null;
}

/** OpenAI moderations request body (omni-moderation handles text + images). */
export function openAIRequest(text: string, imageUrl: string | null) {
  const input: Array<Record<string, unknown>> = [{ type: 'text', text }];
  if (imageUrl) input.push({ type: 'image_url', image_url: { url: imageUrl } });
  return { model: 'omni-moderation-latest', input };
}

type OpenAIResult = { flagged: boolean; category_scores: Record<string, number> };

/** Collapses OpenAI results (one per input) into flagged + max score per category. */
export function normalizeOpenAI(res: { results?: OpenAIResult[] }): { flagged: boolean; scores: Record<string, number> } {
  const scores: Record<string, number> = {};
  let flagged = false;
  for (const r of res.results ?? []) {
    flagged ||= !!r.flagged;
    for (const [k, v] of Object.entries(r.category_scores ?? {})) {
      if (typeof v === 'number') scores[k] = Math.max(scores[k] ?? 0, Math.round(v * 10000) / 10000);
    }
  }
  return { flagged, scores };
}
