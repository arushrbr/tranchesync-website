// Points both phone apps at your TrancheSync site, from apps/site.json.
// Run it after changing site.json:  node apps/tools/set-site.mjs
// In GitHub Actions, the repository variables APP_SITE_URL and APP_ID override site.json for that build.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const APPS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const siteFile = path.join(APPS, 'site.json');
const site = JSON.parse(fs.readFileSync(siteFile, 'utf8'));
if (process.env.APP_SITE_URL) site.url = process.env.APP_SITE_URL;
if (process.env.APP_ID) site.appId = process.env.APP_ID;

const fail = m => { console.error('apps/site.json: ' + m); process.exit(1); };
let u; try { u = new URL(site.url); } catch { fail('"url" must be your site address, for example https://tranchesync.onrender.com'); }
if (u.protocol !== 'https:' || u.pathname !== '/' || u.search || u.hash) fail('"url" must be https:// with no path, for example https://tranchesync.onrender.com');
if (!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){2,}$/.test(site.appId || '')) fail('"appId" must look like com.yourcompany.tranchesync (lower case)');
if (!/^[a-z][a-z0-9+.-]{1,30}$/.test(site.scheme || '')) fail('"scheme" must be a short lower-case word, such as tranchesync');
if (!/^\d+(\.\d+){1,2}$/.test(site.version || '')) fail('"version" must look like 1.0 or 1.2.3');
if (!site.name || site.name.length > 30) fail('"name" must be 1 to 30 characters');
const origin = u.origin, xml = v => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const write = (f, text) => { const p = path.join(APPS, f); fs.mkdirSync(path.dirname(p), { recursive: true }); if (!fs.existsSync(p) || fs.readFileSync(p, 'utf8') !== text) { fs.writeFileSync(p, text); console.log('updated ' + f); } };
write('site.json', JSON.stringify(site, null, 2) + '\n');

/* Android (Trusted Web Activity) */
const statements = JSON.stringify([{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'web', site: origin } }]).replace(/"/g, '\\"');
write('android/app/src/main/res/values/site.xml', `<?xml version="1.0" encoding="utf-8"?>
<!-- Written by apps/tools/set-site.mjs from apps/site.json. Change site.json, not this file. -->
<resources>
    <string name="appName">${xml(site.name)}</string>
    <string name="launchUrl">${xml(origin)}/?app=android#home</string>
    <string name="hostName">${xml(u.host)}</string>
    <string name="assetStatements">${xml(statements)}</string>
</resources>
`);

/* iOS (Capacitor) */
const capFile = path.join(APPS, 'ios/capacitor.config.json');
const cap = JSON.parse(fs.readFileSync(capFile, 'utf8'));
cap.appId = site.appId; cap.appName = site.name; cap.server = { ...(cap.server || {}), url: origin, errorPath: 'offline.html' };
write('ios/capacitor.config.json', JSON.stringify(cap, null, 2) + '\n');
const offline = fs.readFileSync(path.join(APPS, 'tools/offline.html'), 'utf8').replaceAll('%SITE%', origin).replaceAll('%NAME%', xml(site.name));
write('ios/www/offline.html', offline);
write('ios/www/index.html', offline);
const pbx = path.join(APPS, 'ios/ios/App/App.xcodeproj/project.pbxproj');
if (fs.existsSync(pbx)) {
  const t = fs.readFileSync(pbx, 'utf8').replace(/PRODUCT_BUNDLE_IDENTIFIER = [^;]+;/g, `PRODUCT_BUNDLE_IDENTIFIER = ${site.appId};`).replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${site.version};`);
  write('ios/ios/App/App.xcodeproj/project.pbxproj', t);
}
const plist = path.join(APPS, 'ios/ios/App/App/Info.plist');
if (fs.existsSync(plist)) {
  const t = fs.readFileSync(plist, 'utf8').replace(/(<key>CFBundleDisplayName<\/key>\s*<string>)[^<]*(<\/string>)/, `$1${xml(site.name)}$2`).replace(/(<key>TSSignInScheme<\/key>\s*<string>)[^<]*(<\/string>)/, `$1${site.scheme}$2`);
  write('ios/ios/App/App/Info.plist', t);
}
console.log(`Apps point at ${origin} as ${site.appId}.`);
