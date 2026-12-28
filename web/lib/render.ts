// Pure HTML rendering for the share-link fallback pages. No dependencies so
// it runs on Vercel's Edge runtime and in `node --test`.

export type TakeForPage = {
  id: string;
  body: string;
  kind: 'take' | 'challenge';
  parent_body: string | null;
  category_name: string;
  is_anonymous: boolean;
  /** The API returns null for anonymous takes; we never look anywhere else. */
  author_username: string | null;
  author_display_name: string | null;
  rating_count: number;
  avg_rating: number | string | null;
  comment_count: number;
  // Arena fields (absent on older API responses)
  author_is_personality?: boolean;
  author_public_role?: string | null;
  agree_count?: number;
  disagree_count?: number;
  undecided_count?: number;
};

export type DebateSideForPage = { username: string; display_name: string | null; public_role: string | null; position: string | null };
export type DebateForPage = {
  id: string;
  topic: string;
  category_name: string;
  status: string;
  round_count: number;
  include_finals: boolean;
  /** Null unless the split is public (voting closed) — the API decides. */
  votes_a: number | null;
  votes_b: number | null;
  total_votes: number;
  side_a: DebateSideForPage;
  side_b: DebateSideForPage;
};

export type SiteConfig = {
  origin: string;       // https://hottakeunfiltered.com
  appStoreUrl: string;  // App Store listing (or '' before launch)
  appScheme: string;    // hottake
};

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

const truncate = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function byline(t: TakeForPage): string {
  if (t.is_anonymous || !t.author_username) return 'Anonymous';
  const name = t.author_display_name ? `${t.author_display_name} (@${t.author_username})` : `@${t.author_username}`;
  return t.author_is_personality && t.author_public_role ? `${name}, ${t.author_public_role}` : name;
}

/** Agreement split for personality takes, only once there are enough votes to mean something. */
export function agreementLine(t: TakeForPage): string | null {
  if (t.is_anonymous || !t.author_is_personality) return null;
  const a = t.agree_count ?? 0, d = t.disagree_count ?? 0, u = t.undecided_count ?? 0;
  const total = a + d + u;
  if (total < 5) return null;
  return `${Math.round((a * 100) / total)}% agree · ${Math.round((d * 100) / total)}% disagree (${total} votes)`;
}

export function renderTakePage(t: TakeForPage, cfg: SiteConfig): string {
  const url = `${cfg.origin}/t/${t.id}`;
  const score = t.rating_count >= 5 && t.avg_rating != null ? Number(t.avg_rating).toFixed(2) : null;
  const title = `“${truncate(t.body, 90)}” — ${byline(t)} on Hot Take`;
  const description = score
    ? `Rated ${score}/5 by ${t.rating_count} people. Agree? Disagree? Rate it on Hot Take.`
    : 'Agree? Disagree? Rate it on Hot Take.';
  const deepLink = `${cfg.appScheme}://t/${t.id}`;
  return layout({
    title,
    description,
    url,
    cfg,
    body: `
    <main class="card">
      <div class="meta">${escapeHtml(t.category_name.toUpperCase())}${t.kind === 'challenge' ? ' · CHALLENGE' : ''}</div>
      ${t.kind === 'challenge' && t.parent_body ? `<p class="quote">Challenging: “${escapeHtml(truncate(t.parent_body, 200))}”</p>` : ''}
      <h1>“${escapeHtml(t.body)}”</h1>
      <p class="by">— ${escapeHtml(byline(t))}${t.author_is_personality && !t.is_anonymous ? ' <span class="pill">VERIFIED PERSONALITY</span>' : ''}</p>
      ${
        score
          ? `<p class="score"><strong>${score}</strong> / 5 from ${t.rating_count} ratings · ${t.comment_count} comments</p>`
          : `<p class="score">Be one of the first to rate it.</p>`
      }
      ${agreementLine(t) ? `<p class="score">${escapeHtml(agreementLine(t)!)}</p>` : ''}
      <a class="btn primary" href="${escapeHtml(deepLink)}">Open in the app</a>
      ${cfg.appStoreUrl ? `<a class="btn" href="${escapeHtml(cfg.appStoreUrl)}">Get Hot Take on the App Store</a>` : ''}
    </main>`,
  });
}

const sideName = (s: DebateSideForPage) => s.display_name ?? `@${s.username}`;

export function renderDebatePage(d: DebateForPage, cfg: SiteConfig): string {
  const url = `${cfg.origin}/d/${d.id}`;
  const title = `${sideName(d.side_a)} vs ${sideName(d.side_b)}: “${truncate(d.topic, 80)}” — Hot Take Arena`;
  const closed = d.status === 'closed' && d.votes_a != null && d.votes_b != null;
  const winner = closed ? (d.votes_a! === d.votes_b! ? null : d.votes_a! > d.votes_b! ? d.side_a : d.side_b) : null;
  const description = closed
    ? winner ? `The People’s Verdict: ${sideName(winner)} wins (${d.total_votes} votes).` : `The People’s Verdict: a tie (${d.total_votes} votes).`
    : `A live Arena debate. Read every round and vote on who’s winning.`;
  const side = (s: DebateSideForPage, label: string) => `
      <div class="side"><div class="meta">SIDE ${label}</div><strong>${escapeHtml(sideName(s))}</strong>
      ${s.public_role ? `<div class="by">${escapeHtml(s.public_role)}</div>` : ''}
      ${s.position ? `<p class="quote">“${escapeHtml(truncate(s.position, 200))}”</p>` : ''}</div>`;
  return layout({
    title,
    description,
    url,
    cfg,
    body: `
    <main class="card">
      <div class="meta">THE ARENA · ${escapeHtml(d.category_name.toUpperCase())} · ${escapeHtml(d.status.toUpperCase())}</div>
      <h1>${escapeHtml(d.topic)}</h1>
      ${side(d.side_a, 'A')}
      <div class="vs">VS</div>
      ${side(d.side_b, 'B')}
      <p class="score">${escapeHtml(description)}</p>
      <a class="btn primary" href="${escapeHtml(`${cfg.appScheme}://d/${d.id}`)}">Open in the app</a>
      ${cfg.appStoreUrl ? `<a class="btn" href="${escapeHtml(cfg.appStoreUrl)}">Get Hot Take on the App Store</a>` : ''}
    </main>`,
  });
}

export function renderNotFound(cfg: SiteConfig): string {
  return layout({
    title: 'Hot Take',
    description: 'Everybody has an opinion. Now everybody can rate it.',
    url: cfg.origin,
    cfg,
    body: `<main class="card"><h1>This take isn’t available.</h1><p class="by">It may have been deleted or removed for breaking the rules.</p>
    ${cfg.appStoreUrl ? `<a class="btn primary" href="${escapeHtml(cfg.appStoreUrl)}">Get Hot Take</a>` : ''}</main>`,
    noindex: true,
  });
}

function layout(o: { title: string; description: string; url: string; cfg: SiteConfig; body: string; noindex?: boolean }): string {
  const t = escapeHtml(o.title);
  const d = escapeHtml(o.description);
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${t}</title>
<meta name="description" content="${d}">
${o.noindex ? '<meta name="robots" content="noindex">' : ''}
<link rel="canonical" href="${escapeHtml(o.url)}">
<meta property="og:type" content="article"><meta property="og:site_name" content="Hot Take">
<meta property="og:title" content="${t}"><meta property="og:description" content="${d}"><meta property="og:url" content="${escapeHtml(o.url)}">
<meta name="twitter:card" content="summary"><meta name="twitter:title" content="${t}"><meta name="twitter:description" content="${d}">
<meta name="theme-color" content="#000000">
<style>
:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;
background:#000000;color:#fff;font:16px/1.5 -apple-system,BlinkMacSystemFont,"SF Pro Text",system-ui,sans-serif;padding:24px}
.card{max-width:520px;width:100%}.meta{color:#6B6B73;font-size:12px;font-weight:700;letter-spacing:.06em}
h1{font-size:28px;line-height:1.25;font-weight:800;letter-spacing:-.02em;margin:12px 0}.by{color:#A8A8AE;margin:0 0 16px}
.quote{color:#A8A8AE;border-left:2px solid #5C5C62;padding-left:12px}.score{color:#A8A8AE}.score strong{color:#FF1F2D;font-size:28px}
.btn{display:block;text-align:center;padding:14px;border-radius:14px;margin-top:12px;color:#fff;text-decoration:none;font-weight:700;background:#1A1A1C}
.btn.primary{background:#FF1F2D}.pill{display:inline-block;background:#fff;color:#000;font-size:10px;font-weight:800;padding:2px 6px;border-radius:5px;letter-spacing:.06em;vertical-align:middle}
.side{border:1px solid #3A3A3E;border-radius:14px;padding:14px;margin:8px 0}.side .by{margin:0}.vs{color:#FF1F2D;font-weight:900;text-align:center}.brand{color:#FF1F2D;font-weight:900;letter-spacing:-.02em;margin-bottom:24px}
</style></head>
<body><div><div class="brand"><img src="/logo.svg" alt="" width="30" height="30" style="vertical-align:middle;margin-right:6px">HOT TAKE</div>${o.body}</div></body></html>`;
}

/** apple-app-site-association for universal links. */
export function aasa(teamId: string, bundleId: string) {
  return {
    applinks: {
      details: [{ appIDs: [`${teamId}.${bundleId}`], components: [{ '/': '/t/*' }, { '/': '/u/*' }, { '/': '/d/*' }] }],
    },
    webcredentials: { apps: [`${teamId}.${bundleId}`] },
  };
}

/** Android Digital Asset Links. */
export function assetLinks(androidPackage: string, sha256Fingerprints: string[]) {
  return [
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: { namespace: 'android_app', package_name: androidPackage, sha256_cert_fingerprints: sha256Fingerprints },
    },
  ];
}
