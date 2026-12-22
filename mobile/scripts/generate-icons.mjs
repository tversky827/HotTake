// Regenerates app icons + splash from the flame mark (assets/brand/flame.svg).
// Run from mobile/: node scripts/generate-icons.mjs   (needs Playwright + Chromium)
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

// Playwright is resolved via require so a globally installed copy works too.
const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = (f) => path.join(root, 'assets', f);

const OUTER = 'M33.6 3c2.2 9.3-2.4 14.4-7.1 19.6C21.6 28 16.6 33.5 16.6 42c0 10.6 7.4 19 16.7 19 9.6 0 17.1-7.7 17.1-18.3 0-6.4-2.6-11.4-5.6-15.4-.5 4.3-2.4 7.4-5.3 9.1C41.3 25.6 39.6 12.2 33.6 3Z';
const INNER = 'M32.8 37.5c-4.6 4.3-7 7.4-7 11.4 0 4.3 3.1 7.6 7.2 7.6s7.3-3.3 7.3-7.7c0-4.4-2.9-7.6-7.5-11.3Z';
const BG = '#000000';

// The flame's own bounding box is roughly x 16.6–50.4, y 3–61, so centre ≈ (33.5, 32).
function flame({ scale, fill = 'url(#heat)', cutout = 'bg' }) {
  const t = `translate(32 32) scale(${scale}) translate(-33.5 -32)`;
  // 'bg' paints the inner tongue in the background colour; 'hole' punches it out (transparent).
  if (cutout === 'hole') {
    return `<path transform="${t}" fill-rule="evenodd" fill="${fill}" d="${OUTER} ${INNER}"/>`;
  }
  return `<g transform="${t}"><path d="${OUTER}" fill="${fill}"/><path d="${INNER}" fill="${BG}"/></g>`;
}

const defs = `<defs>
  <linearGradient id="heat" x1="0" y1="1" x2="0" y2="0">
    <stop offset="0" stop-color="#D9101D"/><stop offset="0.6" stop-color="#FF1F2D"/><stop offset="1" stop-color="#FF5A63"/>
  </linearGradient>
  <radialGradient id="glow" cx="0.5" cy="0.62" r="0.55">
    <stop offset="0" stop-color="#FF1F2D" stop-opacity="0.28"/><stop offset="1" stop-color="#FF1F2D" stop-opacity="0"/>
  </radialGradient>
</defs>`;

const svg = (body, bg) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="100%" height="100%">${defs}${bg ? `<rect width="64" height="64" fill="${bg}"/>` : ''}${body}</svg>`;

const targets = [
  // iOS icon: opaque, no transparency (App Store requirement); iOS applies the mask.
  { file: 'icon.png', size: 1024, transparent: false, svg: svg(`<rect width="64" height="64" fill="url(#glow)"/>${flame({ scale: 0.78 })}`, BG) },
  // Splash: transparent mark on the configured #000000 background.
  { file: 'splash-icon.png', size: 1024, transparent: true, svg: svg(flame({ scale: 0.9 })) },
  // Android adaptive icon: foreground kept inside the ~66% safe zone.
  { file: 'android-icon-foreground.png', size: 512, transparent: true, svg: svg(flame({ scale: 0.5 })) },
  { file: 'android-icon-background.png', size: 512, transparent: false, svg: svg('', BG) },
  { file: 'android-icon-monochrome.png', size: 512, transparent: true, svg: svg(flame({ scale: 0.5, fill: '#FFFFFF', cutout: 'hole' })) },
  { file: 'favicon.png', size: 48, transparent: false, svg: svg(flame({ scale: 0.85 }), BG) },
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
