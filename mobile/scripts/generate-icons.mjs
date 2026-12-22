// Regenerates app icons + splash from the logo mark (assets/brand/logo-geometry.json).
// Run from mobile/: node scripts/generate-icons.mjs   (needs Playwright + Chromium)
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
// Playwright is resolved via require so a globally installed copy works too.
const { chromium } = require('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = (f) => path.join(root, 'assets', f);
const g = JSON.parse(readFileSync(path.join(root, 'assets/brand/logo-geometry.json'), 'utf8'));
const c = g.colors;
const BG = '#000000';

// The mark's bounding box is roughly x 8–56, y 5–59, centre ≈ (32, 32).
function mark({ scale, gap = BG, mono = false }) {
  const t = `translate(32 32) scale(${scale}) translate(-32 -32)`;
  if (mono) {
    // Android themed icon: one-colour silhouette; letters are punched out.
    return `<g transform="${t}"><path fill-rule="evenodd" fill="#fff" d="${g.hBubble} ${g.hLetter}"/>
      <path d="${g.tBubble}" fill="none" stroke="#000" stroke-width="${g.tGapWidth}"/>
      <path fill-rule="evenodd" fill="#fff" d="${g.tBubble} ${g.tLetter}"/></g>`;
  }
  return `<g transform="${t}" stroke-linejoin="round">
    <path d="${g.hBubble}" fill="none" stroke="${c.hOutline}" stroke-width="${g.hOutlineWidth}"/>
    <path d="${g.hBubble}" fill="${c.hBubble}"/><path d="${g.hLetter}" fill="${c.hLetter}"/>
    <path d="${g.tBubble}" fill="none" stroke="${gap}" stroke-width="${g.tGapWidth}"/>
    <path d="${g.tBubble}" fill="none" stroke="${c.tOutline}" stroke-width="${g.tOutlineWidth}"/>
    <path d="${g.tBubble}" fill="${c.tBubble}"/><path d="${g.tLetter}" fill="${c.tLetter}"/></g>`;
}
const svg = (body, bg) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="100%" height="100%">${bg ? `<rect width="64" height="64" fill="${bg}"/>` : ''}${body}</svg>`;

// Standalone vector for the website, docs, press.
writeFileSync(path.join(root, 'assets/brand/logo.svg'), svg(mark({ scale: 1 })).replace(' width="100%" height="100%"', ''));

const targets = [
  // iOS icon: opaque, no transparency (App Store requirement); iOS applies the mask.
  { file: 'icon.png', size: 1024, transparent: false, svg: svg(mark({ scale: 0.82 }), BG) },
  { file: 'splash-icon.png', size: 1024, transparent: true, svg: svg(mark({ scale: 0.95 })) },
  // Android adaptive icon: keep the foreground inside the ~66% safe zone.
  { file: 'android-icon-foreground.png', size: 512, transparent: true, svg: svg(mark({ scale: 0.56 })) },
  { file: 'android-icon-background.png', size: 512, transparent: false, svg: svg('', BG) },
  { file: 'android-icon-monochrome.png', size: 512, transparent: true, svg: svg(mark({ scale: 0.56, mono: true })) },
  { file: 'favicon.png', size: 48, transparent: false, svg: svg(mark({ scale: 0.95 }), BG) },
];

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const t of targets) {
  await page.setViewportSize({ width: t.size, height: t.size });
  await page.setContent(`<html><body style="margin:0;background:transparent">${t.svg}</body></html>`);
  await page.screenshot({ path: out(t.file), omitBackground: t.transparent });
  console.log('wrote', t.file, `${t.size}px`);
}
await browser.close();
