import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aasa, escapeHtml, renderTakePage, type TakeForPage } from '../lib/render.ts';

const cfg = { origin: 'https://hottake.app', appStoreUrl: 'https://apps.apple.com/app/id1', appScheme: 'hottake' };
const take = (o: Partial<TakeForPage> = {}): TakeForPage => ({
  id: '11111111-1111-1111-1111-111111111111', body: 'Pineapple belongs on pizza.', kind: 'take', parent_body: null,
  category_name: 'Food', is_anonymous: false, author_username: 'alice', author_display_name: 'Alice',
  rating_count: 12, avg_rating: '4.12', comment_count: 3, ...o,
});

test('public take shows author, score and OG tags', () => {
  const html = renderTakePage(take(), cfg);
  assert.match(html, /Alice \(@alice\)/);
  assert.match(html, /<strong>4.12<\/strong>/);
  assert.match(html, /property="og:title"/);
  assert.match(html, /hottake:\/\/t\/11111111/);
});

test('anonymous take never shows an author, even if one leaked into the data', () => {
  const html = renderTakePage(take({ is_anonymous: true, author_username: 'leaked', author_display_name: 'Leaked' }), cfg);
  assert.doesNotMatch(html, /leaked/i);
  assert.match(html, /Anonymous/);
});

test('escapes user content', () => {
  const html = renderTakePage(take({ body: '<script>alert(1)</script>"' }), cfg);
  assert.doesNotMatch(html, /<script>alert/);
  assert.equal(escapeHtml(`<a href="x">'`), '&lt;a href=&quot;x&quot;&gt;&#39;');
});

test('hides thin scores', () => {
  assert.doesNotMatch(renderTakePage(take({ rating_count: 2 }), cfg), /<strong>/);
});

test('aasa lists the app and paths', () => {
  const a = aasa('ABCDE12345', 'app.hottake.ios');
  assert.deepEqual(a.applinks.details[0].appIDs, ['ABCDE12345.app.hottake.ios']);
  assert.deepEqual(a.applinks.details[0].components, [{ '/': '/t/*' }, { '/': '/u/*' }]);
});
