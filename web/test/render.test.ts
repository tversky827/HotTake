import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aasa, escapeHtml, renderDebatePage, renderTakePage, type DebateForPage, type TakeForPage } from '../lib/render.ts';

const cfg = { origin: 'https://hottakeunfiltered.com', appStoreUrl: 'https://apps.apple.com/app/id1', appScheme: 'hottake' };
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
  const a = aasa('ABCDE12345', 'com.tversky.hottake');
  assert.deepEqual(a.applinks.details[0].appIDs, ['ABCDE12345.com.tversky.hottake']);
  assert.deepEqual(a.applinks.details[0].components, [{ '/': '/t/*' }, { '/': '/u/*' }, { '/': '/d/*' }]);
});

test('personality take shows the badge, role and agreement split', () => {
  const html = renderTakePage(take({ author_is_personality: true, author_public_role: 'Radio host', agree_count: 6, disagree_count: 3, undecided_count: 1 }), cfg);
  assert.match(html, /VERIFIED PERSONALITY/);
  assert.match(html, /Radio host/);
  assert.match(html, /60% agree · 30% disagree \(10 votes\)/);
});

test('anonymous takes never get personality treatment', () => {
  const html = renderTakePage(take({ is_anonymous: true, author_is_personality: true, author_public_role: 'Radio host', agree_count: 9 }), cfg);
  assert.doesNotMatch(html, /VERIFIED PERSONALITY|Radio host|agree ·/);
});

const debate = (o: Partial<DebateForPage> = {}): DebateForPage => ({
  id: '22222222-2222-2222-2222-222222222222', topic: 'Is the 3-point era good for basketball?', category_name: 'Sports',
  status: 'voting', round_count: 4, include_finals: false, votes_a: null, votes_b: null, total_votes: 12,
  side_a: { username: 'host_a', display_name: 'Host A', public_role: 'Analyst', position: 'Yes' },
  side_b: { username: 'host_b', display_name: 'Host B', public_role: null, position: '<b>No</b>' }, ...o,
});

test('debate page: both sides, deep link, escaped, no split while voting', () => {
  const html = renderDebatePage(debate(), cfg);
  assert.match(html, /Host A vs Host B/);
  assert.match(html, /hottake:\/\/d\/22222222/);
  assert.doesNotMatch(html, /<b>No<\/b>/);
  assert.doesNotMatch(html, /wins/);
});

test('closed debate announces the verdict', () => {
  assert.match(renderDebatePage(debate({ status: 'closed', votes_a: 7, votes_b: 5 }), cfg), /Host A wins \(12 votes\)/);
  assert.match(renderDebatePage(debate({ status: 'closed', votes_a: 6, votes_b: 6 }), cfg), /a tie/);
});
