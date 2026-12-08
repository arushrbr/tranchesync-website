// Draws every app icon from one design: iPhone (light, dark and tinted), Android (adaptive, with a dark
// version and a themed-icon layer), splash screens and the Google Play icon and feature graphic.
// Needs Playwright:  npx playwright install chromium  (once), then  node apps/tools/make-icons.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const APPS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require(require.resolve('playwright', { paths: [process.cwd(), '/usr/lib/node_modules', '/usr/local/lib/node_modules'] }))); }

const BG_LIGHT = '<linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3d7bff"/><stop offset="1" stop-color="#38bdf8"/></linearGradient>';
// the TrancheSync mark, drawn in a 32-unit box like public/icons/icon.svg; (cx, cy) is its centre, w its width
const mark = (cx, cy, w, color = '#fff') => {
  const k = w / 18, x = cx - 16 * k, y = cy - 16.3 * k;
  return `<g transform="translate(${x} ${y}) scale(${k})" fill="${color}"><rect x="7" y="8.5" width="18" height="3.6" rx="1.8"/><rect x="7" y="14.2" width="13" height="3.6" rx="1.8" opacity=".85"/><rect x="7" y="19.9" width="8" height="3.6" rx="1.8" opacity=".7"/><circle cx="22.5" cy="21.7" r="2.4"/></g>`;
};
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>${BG_LIGHT}</defs>${body}</svg>`;
// light: the blue gradient; dark: black, as asked; both full-bleed (the phone rounds the corners)
const square = (n, dark) => svg(n, n, `<rect width="${n}" height="${n}" fill="${dark ? '#000' : 'url(#lg)'}"/>${mark(n / 2, n / 2, n * 0.5)}`);
const rounded = (n, dark, pad = 0) => svg(n, n, `<rect x="${pad}" y="${pad}" width="${n - 2 * pad}" height="${n - 2 * pad}" rx="${(n - 2 * pad) * 0.225}" fill="${dark ? '#000' : 'url(#lg)'}"/>${mark(n / 2, n / 2, (n - 2 * pad) * 0.5)}`);
const round = (n, dark, pad = 0) => svg(n, n, `<circle cx="${n / 2}" cy="${n / 2}" r="${n / 2 - pad}" fill="${dark ? '#000' : 'url(#lg)'}"/>${mark(n / 2, n / 2, (n - 2 * pad) * 0.46)}`);
// Android adaptive icons are 108dp with the middle 66dp always shown, so the mark is 45dp wide
const fg = n => svg(n, n, mark(n / 2, n / 2, n * 45 / 108));
const bgLayer = n => svg(n, n, `<rect width="${n}" height="${n}" fill="url(#lg)"/>`);

const browser = await chromium.launch();
const page = await browser.newPage();
async function png(file, code, w, h = w, { opaque = false } = {}) {
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(`<!doctype html><style>html,body{margin:0;background:${opaque ? '#000' : 'transparent'}}svg,div{display:block}</style>${code}`);
  const out = path.join(APPS, file); fs.mkdirSync(path.dirname(out), { recursive: true });
  await page.screenshot({ path: out, omitBackground: !opaque, clip: { x: 0, y: 0, width: w, height: h } });
  console.log('drew ' + file);
}

/* iPhone and iPad: one 1024 icon per appearance. iOS picks light, dark or tinted from the person's setting. */
const IOS = 'ios/ios/App/App/Assets.xcassets';
await png(`${IOS}/AppIcon.appiconset/AppIcon-1024.png`, square(1024, false), 1024, 1024, { opaque: true });
await png(`${IOS}/AppIcon.appiconset/AppIcon-1024-dark.png`, square(1024, true), 1024, 1024, { opaque: true });
await png(`${IOS}/AppIcon.appiconset/AppIcon-1024-tinted.png`, square(1024, true), 1024, 1024, { opaque: true });
fs.rmSync(path.join(APPS, `${IOS}/AppIcon.appiconset/AppIcon-512@2x.png`), { force: true });
fs.writeFileSync(path.join(APPS, `${IOS}/AppIcon.appiconset/Contents.json`), JSON.stringify({
  images: [
    { filename: 'AppIcon-1024.png', idiom: 'universal', platform: 'ios', size: '1024x1024' },
    { appearances: [{ appearance: 'luminosity', value: 'dark' }], filename: 'AppIcon-1024-dark.png', idiom: 'universal', platform: 'ios', size: '1024x1024' },
    { appearances: [{ appearance: 'luminosity', value: 'tinted' }], filename: 'AppIcon-1024-tinted.png', idiom: 'universal', platform: 'ios', size: '1024x1024' },
  ],
  info: { author: 'xcode', version: 1 },
}, null, 2) + '\n');
// launch screen: the app's dark background with the icon in the middle
const splash = n => svg(n, n, `<rect width="${n}" height="${n}" fill="#0a0b0f"/><g transform="translate(${n / 2 - 200} ${n / 2 - 200})">${rounded(400, false).replace(/^<svg[^>]*>|<\/svg>$/g, '').replace(/<defs>.*?<\/defs>/, '')}</g>`).replace('<defs>', '<defs>');
for (const f of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) await png(`${IOS}/Splash.imageset/${f}`, splash(2732), 2732, 2732, { opaque: true });

/* Android */
const RES = 'android/app/src/main/res';
const DPI = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [d, k] of Object.entries(DPI)) {
  await png(`${RES}/mipmap-${d}/ic_launcher.png`, rounded(48 * k, false, 2 * k), 48 * k);
  await png(`${RES}/mipmap-${d}/ic_launcher_round.png`, round(48 * k, false, 2 * k), 48 * k);
  await png(`${RES}/mipmap-${d}/ic_launcher_foreground.png`, fg(108 * k), 108 * k);
  await png(`${RES}/mipmap-${d}/ic_launcher_background.png`, bgLayer(108 * k), 108 * k);
  await png(`${RES}/drawable-${d}/splash.png`, rounded(128 * k, false), 128 * k);
}
const adaptive = background => `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="${background}" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
    <monochrome android:drawable="@mipmap/ic_launcher_foreground" />
</adaptive-icon>
`;
for (const n of ['ic_launcher', 'ic_launcher_round']) {
  fs.mkdirSync(path.join(APPS, `${RES}/mipmap-anydpi-v26`), { recursive: true });
  fs.mkdirSync(path.join(APPS, `${RES}/mipmap-night-anydpi-v26`), { recursive: true });
  fs.writeFileSync(path.join(APPS, `${RES}/mipmap-anydpi-v26/${n}.xml`), adaptive('@mipmap/ic_launcher_background'));
  // in dark mode: the same mark on black
  fs.writeFileSync(path.join(APPS, `${RES}/mipmap-night-anydpi-v26/${n}.xml`), adaptive('@color/iconNightBackground'));
}

/* store listings */
await png('store/google-play-icon-512.png', square(512, false), 512, 512, { opaque: true });
await png('store/app-store-icon-1024.png', square(1024, false), 1024, 1024, { opaque: true });
const font = fs.readFileSync(path.join(APPS, '../public/vendor/fonts/Geist-Variable.woff2')).toString('base64');
await png('store/google-play-feature-graphic.png', `<style>@font-face{font-family:G;src:url(data:font/woff2;base64,${font}) format('woff2');font-weight:100 900}</style>
<div style="width:1024px;height:500px;background:#0a0b0f;display:flex;align-items:center;gap:44px;padding:0 80px;box-sizing:border-box;font-family:G,sans-serif;color:#e8ebf2">
${rounded(200, false)}<div><div style="font-size:64px;font-weight:700;letter-spacing:-.02em">TrancheSync</div>
<div style="font-size:30px;color:#9aa3b5;margin-top:10px;line-height:1.3">Match purchase orders, invoices and payments.<br>Catch problems before you pay.</div></div></div>`, 1024, 500, { opaque: true });
await browser.close();
