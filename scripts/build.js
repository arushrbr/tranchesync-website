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
// the reading libraries come from this site (public/vendor), not from a public CDN
swap(/https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/pdf\.js\/[\d.]+\/pdf\.worker\.min\.js/, 'vendor/pdf.worker.min.js');
swap(/https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/pdf\.js\/[\d.]+\/pdf\.min\.js/, 'vendor/pdf.min.js');
swap(/https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/xlsx\/[\d.]+\/xlsx\.full\.min\.js/, 'vendor/xlsx.full.min.js');
swap(/https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/mammoth\/[\d.]+\/mammoth\.browser\.min\.js/, 'vendor/mammoth.browser.min.js');
// and so do the fonts, so a visit sends nothing to Google
swap(/<link rel="preconnect" href="https:\/\/fonts\.googleapis\.com">\s*<link rel="preconnect" href="https:\/\/fonts\.gstatic\.com" crossorigin>\s*<link href="https:\/\/fonts\.googleapis\.com\/css2[^"]*" rel="stylesheet">/, '<link href="vendor/fonts/fonts.css" rel="stylesheet">');
if (/https:\/\/(cdnjs\.|fonts\.g)/.test(html)) throw new Error('build: the page still loads something from another site');

// Content Security Policy: only this site's own scripts and the page's own inline scripts (by hash) can run,
// and the page can only talk to this site. Hosts that cannot send headers (GitHub Pages) still get it this way.
function withCsp(page) {
  const hashes = [...page.matchAll(/<script(?![^>]*\bsrc=)(?![^>]*application\/(?:ld\+)?json)[^>]*>([\s\S]*?)<\/script>/g)]
    .map(m => `'sha256-${crypto.createHash('sha256').update(m[1], 'utf8').digest('base64')}'`);
  const csp = [
    "default-src 'self'", `script-src 'self' ${hashes.join(' ')}`, "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:", "font-src 'self' data:", "connect-src 'self'", "worker-src 'self' blob:",
    "manifest-src 'self'", "frame-src 'none'", "object-src 'none'", "base-uri 'none'", "form-action 'self'",
  ].join('; ');
  const meta = `<meta http-equiv="Content-Security-Policy" content="${csp}">\n<meta name="referrer" content="strict-origin-when-cross-origin">\n`;
  const at = page.indexOf('<meta charset="utf-8">');
  if (at < 0) throw new Error('build: no <meta charset="utf-8"> to put the security policy after');
  const end = at + '<meta charset="utf-8">'.length;
  return page.slice(0, end) + '\n' + meta + page.slice(end).replace(/^\n/, '');
}

html = withCsp(html);
const stamp = h => crypto.createHash('sha256').update(h + read('public/web-runtime.js') + read('src/sw.js') + read('public/manifest.webmanifest')).digest('hex').slice(0, 10);
fs.writeFileSync(path.join(ROOT, 'public/index.html'), html);
fs.writeFileSync(path.join(ROOT, 'public/sw.js'), read('src/sw.js').replace('__VERSION__', stamp(html)));
console.log(`Built public/index.html and public/sw.js (version ${stamp(html)}).`);

// node scripts/build.js --static <folder>: a browser-only copy for static hosting such as GitHub Pages
const at = process.argv.indexOf('--static');
if (at > 0) {
  const out = path.resolve(ROOT, process.argv[at + 1] || '_site');
  // where visitors sign up for their free document: FULL_SITE_URL, for example https://tranchesync.onrender.com
  const full = /^https:\/\/[a-z0-9.-]+(:\d+)?(\/[^"'<>\s]*)?$/i.test(process.env.FULL_SITE_URL || '') ? process.env.FULL_SITE_URL : '';
  if (process.env.FULL_SITE_URL && !full) console.warn('FULL_SITE_URL is not an https:// address, so the browser-only copy will not link to it.');
  fs.rmSync(out, { recursive: true, force: true });
  fs.cpSync(path.join(ROOT, 'public'), out, { recursive: true, filter: f => !/[\\/]\.well-known$/.test(f) });
  const page = withCsp(read('public/index.html').replace(/<meta http-equiv="Content-Security-Policy"[^>]*>\n<meta name="referrer"[^>]*>\n/, '')
    .replace('<script src="web-runtime.js"></script>', `<script>window.TS_STATIC=true${full ? ';window.TS_FULL_SITE=' + JSON.stringify(full) : ''}</script>\n<script src="web-runtime.js"></script>`));
  fs.writeFileSync(path.join(out, 'index.html'), page);
  fs.writeFileSync(path.join(out, 'sw.js'), read('src/sw.js').replace('__VERSION__', 's' + stamp(page)));
  fs.writeFileSync(path.join(out, '.nojekyll'), '');
  console.log(`Built the browser-only site in ${path.relative(ROOT, out).startsWith('..') ? out : path.relative(ROOT, out) || '.'}.`);
}
