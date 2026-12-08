// Takes the store screenshots: runs the site on this computer with the sample batch, as the apps show it
// (no plans or prices), at the sizes the App Store and Google Play ask for.
// Needs Playwright:  npx playwright install chromium  (once), then  node apps/tools/screenshots.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const APPS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), ROOT = path.resolve(APPS, '..');
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require(require.resolve('playwright', { paths: [process.cwd(), '/usr/lib/node_modules', '/usr/local/lib/node_modules'] }))); }
const PORT = 3290, B = `http://localhost:${PORT}`, DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-shots-'));
const env = { PATH: process.env.PATH, HOME: process.env.HOME, PORT: String(PORT), BASE_URL: B, DATA_DIR: DATA, SESSION_SECRET: 's'.repeat(48) };
const server = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env, cwd: ROOT, stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 40; i++) { try { if ((await fetch(B + '/healthz')).ok) break; } catch {} await sleep(250); }

// width and height in points, and the scale that gives the pixel size each store asks for
const SIZES = [
  { dir: 'app-store/iphone-6.9in', w: 440, h: 956, scale: 3, ua: 'TrancheSyncApp/ios' },        // 1320 x 2868
  { dir: 'app-store/ipad-13in', w: 1032, h: 1376, scale: 2, ua: 'TrancheSyncApp/ios' },         // 2064 x 2752
  { dir: 'google-play/phone', w: 360, h: 640, scale: 3, android: true },                        // 1080 x 1920
  { dir: 'google-play/tablet-10in', w: 800, h: 1280, scale: 2, android: true },                  // 1600 x 2560
];
const SHOTS = [['1-home', '#home'], ['2-board', '#board'], ['3-exceptions', '#exceptions'], ['4-documents', '#documents']];
const browser = await chromium.launch();
try {
  for (const s of SIZES) {
    const ctx = await browser.newContext({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: s.scale, isMobile: true, hasTouch: true, colorScheme: 'dark',
      userAgent: `Mozilla/5.0 (${s.android ? 'Linux; Android 15' : 'iPhone; CPU iPhone OS 18_0 like Mac OS X'}) AppleWebKit/537.36 (KHTML, like Gecko) Mobile Safari/537.36${s.ua ? ' ' + s.ua : ''}` });
    const p = await ctx.newPage();
    await p.goto(B + (s.android ? '/?app=android#home' : '/#home')); await sleep(1500);
    await p.click('#sampleBtn'); await sleep(400);
    const ok = p.locator('dialog[open] button.pri, dialog[open] button:has-text("Load")'); if (await ok.count()) await ok.first().click();
    await sleep(4500);   // until the "Sample batch loaded" message has gone
    if (!(await p.evaluate(() => document.documentElement.classList.contains('store')))) throw new Error('the page is not in app mode');
    const out = path.join(APPS, 'store/screenshots', s.dir); fs.mkdirSync(out, { recursive: true });
    for (const [name, hash] of SHOTS) {
      await p.evaluate(h => { location.hash = h; }, hash); await sleep(500);
      await p.evaluate(() => { scrollTo(0, 0); document.querySelectorAll('*').forEach(e => { if (e.scrollTop) e.scrollTop = 0; }); }); await sleep(300);
      await p.screenshot({ path: path.join(out, name + '.png') });
      console.log('took ' + path.join(s.dir, name + '.png'));
    }
    await ctx.close();
  }
} finally { await browser.close(); server.kill(); fs.rmSync(DATA, { recursive: true, force: true }); }
