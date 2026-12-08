// Builds public/index.html (the app page, adapted for the website) and public/sw.js (offline support).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
let html = read('src/index.html');

// each change must find its text, so a newer app page that moved things fails loudly here
function swap(from, to, min = 1) {
  const n = typeof from === 'string' ? html.split(from).length - 1 : (html.match(from) || []).length;
  if (n < min) throw new Error('build: could not find ' + from);
  html = typeof from === 'string' ? html.split(from).join(to) : html.replace(from, to);
}
swap(/<script type="application\/json" id="claude-artifacts-manifest">[\s\S]*?<\/script>\s*/, '');
swap(/<meta name="claude:search"[^>]*>\s*/, '');
swap('<title>TrancheSync</title>', `<title>TrancheSync</title>
<meta name="description" content="Match purchase orders, invoices and payments, and catch problems before you pay.">
<meta name="theme-color" content="#0a0b0f">
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icons/icon.svg" type="image/svg+xml">
<link rel="icon" href="icons/favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="TrancheSync">
<script src="web-runtime.js"></script>`);
// wording that only made sense inside Claude
swap(/([Yy])our Claude account/g, '$1our TrancheSync account', 4);
swap('Try again from the Claude desktop app.', 'Try again from your browser menu.');
swap('Open this page in the Claude desktop app on your Mac or PC to install TrancheSync as an app.', 'Your browser cannot install apps. Open TrancheSync in Chrome, Edge or Safari to install it.', 2);
swap('Install TrancheSync on this computer as an app with its own window, icon, exception badge and keyboard shortcuts.', 'Install TrancheSync on this phone, tablet or computer. It gets its own icon and window, and opens like any other app.');
swap('TrancheSync is installed on this computer.', 'TrancheSync is installed on this device. Open it from your home screen or apps.');
swap('<h3 style="margin-top:0">Desktop app</h3>', '<h3 style="margin-top:0">Phone and computer app</h3>');

const stamp = h => crypto.createHash('sha256').update(h + read('public/web-runtime.js') + read('src/sw.js') + read('public/manifest.webmanifest')).digest('hex').slice(0, 10);
fs.writeFileSync(path.join(ROOT, 'public/index.html'), html);
fs.writeFileSync(path.join(ROOT, 'public/sw.js'), read('src/sw.js').replace('__VERSION__', stamp(html)));
console.log(`Built public/index.html and public/sw.js (version ${stamp(html)}).`);

// node scripts/build.js --static <folder>: a browser-only copy for static hosting such as GitHub Pages
const at = process.argv.indexOf('--static');
if (at > 0) {
  const out = path.resolve(ROOT, process.argv[at + 1] || '_site');
  fs.rmSync(out, { recursive: true, force: true });
  fs.cpSync(path.join(ROOT, 'public'), out, { recursive: true, filter: f => !/[\\/]\.well-known$/.test(f) });
  const page = html.replace('<script src="web-runtime.js"></script>', '<script>window.TS_STATIC=true</script>\n<script src="web-runtime.js"></script>');
  fs.writeFileSync(path.join(out, 'index.html'), page);
  fs.writeFileSync(path.join(out, 'sw.js'), read('src/sw.js').replace('__VERSION__', 's' + stamp(page)));
  fs.writeFileSync(path.join(out, '.nojekyll'), '');
  console.log(`Built the browser-only site in ${path.relative(ROOT, out).startsWith('..') ? out : path.relative(ROOT, out) || '.'}.`);
}
