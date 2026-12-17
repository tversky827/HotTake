// Run: node --experimental-strip-types --test supabase/functions/moderate-content/moderation.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeOpenAI, openAIRequest, targetFromWebhook } from './moderation.ts';

test('anonymous post images are read from the anon bucket', () => {
  const t = targetFromWebhook({ type: 'INSERT', table: 'posts', record: { id: 'p1', body: 'x', is_anonymous: true, image_path: 'a/b.jpg' } });
  assert.equal(t?.imageBucket, 'anon-images');
  const pub = targetFromWebhook({ type: 'INSERT', table: 'posts', record: { id: 'p2', body: 'x', is_anonymous: false, image_path: 'u/b.jpg' } });
  assert.equal(pub?.imageBucket, 'post-images');
});

test('battle sides are moderated against the battle', () => {
  const t = targetFromWebhook({ type: 'INSERT', table: 'battle_participants', record: { battle_id: 'b1', body: 'side' } });
  assert.deepEqual([t?.targetType, t?.targetId, t?.text], ['battle', 'b1', 'side']);
});

test('ignores updates and unknown tables', () => {
  assert.equal(targetFromWebhook({ type: 'UPDATE', table: 'posts', record: { id: 'x' } }), null);
  assert.equal(targetFromWebhook({ type: 'INSERT', table: 'profiles', record: { id: 'x' } }), null);
});

test('request includes the image only when present', () => {
  assert.equal(openAIRequest('t', null).input.length, 1);
  assert.equal(openAIRequest('t', 'https://x/y.jpg').input.length, 2);
});

test('normalizes to max score per category', () => {
  const n = normalizeOpenAI({ results: [
    { flagged: false, category_scores: { harassment: 0.1, violence: 0.7 } },
    { flagged: true, category_scores: { harassment: 0.4 } },
  ] });
  assert.equal(n.flagged, true);
  assert.deepEqual(n.scores, { harassment: 0.4, violence: 0.7 });
});
