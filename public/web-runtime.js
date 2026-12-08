/* TrancheSync website runtime.
   The app page was built to run inside Claude, where it asks Claude for AI, storage and connectors
   through window.claude.use(name). On the website this file answers the same calls with the site's
   own server: the owner's Claude API key for AI, the person's own account for storage, and the
   person's own Google, Microsoft, QuickBooks and Xero links for integrations. */
(function () {
  'use strict';
  // TS_STATIC: the browser-only copy published on GitHub Pages, with no server behind it
  const STATIC = !!window.TS_STATIC;
  // APP: 'ios' inside the App Store app (apps/ios), 'android' inside the Google Play app (apps/android), else null
  const APP = (() => {
    if (/TrancheSyncApp\/ios/.test(navigator.userAgent)) return 'ios';
    try {
      const q = new URLSearchParams(location.search);
      if (q.get('app') === 'android' || /^android-app:\/\//.test(document.referrer)) sessionStorage.setItem('ts.app', 'android');
      if (q.has('app')) { q.delete('app'); history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash); }
      return sessionStorage.getItem('ts.app') === 'android' ? 'android' : null;
    } catch (e) { return null; }
  })();
  const nativeCall = (method, options) => window.Capacitor && typeof window.Capacitor.nativePromise === 'function' ? window.Capacitor.nativePromise('TrancheSync', method, options) : Promise.reject(new Error('no app'));
  const err = (code, message, extra) => Object.assign(new Error(message || code), { code }, extra || {});
  async function J(url, opt) {
    opt = opt || {};
    const headers = Object.assign({ 'X-TS': '1' }, typeof opt.body === 'string' ? { 'Content-Type': 'application/json' } : {}, opt.headers || {});
    let r;
    try { r = await fetch(url, Object.assign({ credentials: 'same-origin' }, opt, { headers })); }
    catch (e) { throw err('unavailable', 'Could not reach TrancheSync. Check your connection.', { retryable: true }); }
    let b = null; try { b = await r.json(); } catch (e) {}
    if (!r.ok || (b && b.error)) {
      const e = (b && b.error) || {};
      throw err(e.code || (r.status === 413 ? 'quota_exceeded' : r.status === 429 ? 'rate_limited' : r.status >= 500 ? 'unavailable' : 'error'), e.message || 'Request failed (' + r.status + ')', e.retryable ? { retryable: true, retryAfterMs: e.retryAfterMs } : null);
    }
    return b;
  }
  let CFG = { offline: true, services: {}, signInWith: [] }, ME = { user: null, plan: null, free: null };
  const ready = (async () => {
    if (STATIC) { CFG = { static: true, services: {}, signInWith: [] }; return; }
    try { const [c, m] = await Promise.all([J('/api/config'), J('/api/me')]); CFG = c; ME = m; } catch (e) {}
  })();

  // In the iPhone app, Apple's rules ask for Sign in with Apple wherever Google or another sign-in is offered,
  // so the others show there only when it is set up, and it comes first.
  const providers = () => {
    const l = CFG.signInWith || [];
    if (APP !== 'ios') return l;
    const a = l.filter(p => p.id === 'apple');
    return a.length ? a.concat(l.filter(p => p.id !== 'apple')) : [];
  };
  /* which site sign-in covers which service */
  const PROV = { 'Google Drive': 'google', 'Google Docs': 'google', 'Google Sheets': 'google', 'Google Slides': 'google', Gmail: 'google', 'Microsoft 365': 'microsoft', 'Intuit QuickBooks': 'quickbooks', Xero: 'xero' };
  const SAME = s => Object.keys(PROV).filter(x => PROV[x] === PROV[s]);
  const say = m => { if (typeof window.toast === 'function') window.toast(m); };

  /* the account behind the free document check: one per confirmed email, counted on the server */
  const verified = () => !!(ME.user && ME.user.emailVerified);
  const account = {
    ready,
    verified,
    state: () => ({ plan: ME.plan || null, freeUsed: !!(ME.free && ME.free.used) }),
    signUp: () => signUp(),
    // 'ok' once the server has counted this email's free check; 'used' if it was already used
    async claim() {
      try { const r = await J('/api/trial/claim', { method: 'POST' }); ME.free = { used: true }; if (r && r.plan) ME.plan = r.plan; return 'ok'; }
      catch (e) { if (e.code === 'trial_used') { ME.free = { used: true }; return 'used'; } return e.code === 'email_unverified' || e.code === 'signin_required' ? 'signup' : 'error'; }
    },
    askPlan: name => planHelp(name),
  };

  window.TS_WEB = {
    account,
    store: APP,
    canLink: s => !!(PROV[s] && CFG.services && CFG.services[s]),
    linkName: s => ({ google: 'Google', microsoft: 'Microsoft', quickbooks: 'QuickBooks', xero: 'Xero' })[PROV[s]] || s,
    linkUrl: s => '/auth/' + PROV[s] + '/start?service=' + encodeURIComponent(s),
    async unlink(s) {
      const all = SAME(s);
      if (all.length > 1 && !confirm(`Unlinking removes TrancheSync's access to ${all.join(', ').replace(/, ([^,]*)$/, ' and $1')}. Continue?`)) return;
      try { await J('/api/unlink', { method: 'POST', body: JSON.stringify({ server: s }) }); say(all.length > 1 ? 'Unlinked ' + all.join(', ').replace(/, ([^,]*)$/, ' and $1') : 'Unlinked ' + s); }
      catch (e) { say('Could not unlink: ' + e.message); }
    },
  };

  /* AI: the owner's Claude API key, used on the server */
  const IMG = /^image\/(png|jpeg|gif|webp)$/;
  const toB64 = blob => new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(',')[1] || ''); fr.onerror = () => no(fr.error); fr.readAsDataURL(blob); });
  async function prepImage(b) {
    if (IMG.test(b.type) && b.size <= 3.5e6) return { media_type: b.type, data: await toB64(b) };
    let bmp; try { bmp = await createImageBitmap(b); } catch (e) { throw err('bad_request', 'This image type cannot be read. Use PNG or JPEG.'); }
    const k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const out = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.85));
    return { media_type: 'image/jpeg', data: await toB64(out) };
  }
  const SAMPLE = {
    limits: async () => ({ images: true }),
    async json(prompt, opts) {
      opts = opts || {};
      const images = [];
      for (const b of (opts.images || []).slice(0, 5)) images.push(await prepImage(b));
      const r = await J('/api/ai', { method: 'POST', body: JSON.stringify({ prompt: String(prompt), images, tier: opts.modelTier === 'quick' ? 'quick' : 'default' }) });
      return r.json;
    },
  };

  /* storage: the person's own account on this site */
  function ref(p) {
    const u = '/api/db?path=' + encodeURIComponent(p);
    return {
      async get() { const r = await J(u); return { exists: !!r.exists, data: () => r.data }; },
      async set(data) { await J(u, { method: 'PUT', body: JSON.stringify({ data }) }); },
      async delete() { await J(u, { method: 'DELETE' }); },
      collection: name => ({ doc: id => ref(p + '/' + name + '/' + id) }),
    };
  }
  const DB = { doc: ref };
  const USER = { id: async () => (ME.user ? ME.user.id : null), name: async () => (ME.user ? ME.user.name : null) };

  /* linked services, through the site's server */
  const MCP = {
    async listTools() { const r = await J('/api/mcp/servers'); return { servers: r.servers || [], fileArgs: false }; },
    describeTool: (server, tool) => J('/api/mcp/describe?server=' + encodeURIComponent(server) + '&tool=' + encodeURIComponent(tool)),
    callTool: (server, tool, input) => J('/api/mcp/call', { method: 'POST', body: JSON.stringify({ server, tool, input: input || {} }) }),
  };

  /* saving files: an ordinary browser download */
  const DL = {
    async save(o) {
      const name = String(o.filename || 'tranchesync.txt'), data = o.data;
      const blob = data instanceof Blob ? data : new Blob([data == null ? '' : String(data)], { type: /\.csv$/i.test(name) ? 'text/csv' : 'text/plain' });
      // the iPhone app saves through the share sheet: Save to Files, Mail, AirDrop and so on
      if (APP === 'ios') {
        let r = null; try { r = await nativeCall('share', { name, data: await toB64(blob) }); } catch (e) { r = { status: 'failed' }; }
        if (r && r.status === 'saved') return { status: 'saved' };
        if (r && r.status === 'cancelled') throw err('declined', 'Not saved.');
      }
      const u = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 10000);
      return { status: 'saved' };
    },
  };

  /* installing as an app on a phone, tablet or computer */
  let deferred = null;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; dispatchEvent(new Event('ts-install')); });
  addEventListener('appinstalled', () => { deferred = null; say('TrancheSync is installed. Open it from your home screen or apps.'); dispatchEvent(new Event('ts-install')); });
  const ua = navigator.userAgent;
  const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const ios = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const macSafari = !ios && /^((?!chrome|chromium|android|edg|firefox).)*safari/i.test(ua);
  const android = /android/i.test(ua);
  const canAsk = () => !!deferred || ios || macSafari;
  function installHelp() {
    const steps = ios ? ['Tap the Share button at the bottom or top of Safari.', 'Choose <b>Add to Home Screen</b>, then <b>Add</b>.', 'Open TrancheSync from your home screen.']
      : macSafari ? ['In Safari, open the <b>File</b> menu (or the Share button).', 'Choose <b>Add to Dock</b>.', 'Open TrancheSync from the Dock or Launchpad.']
      : android ? ['Open the browser menu (the three dots).', 'Choose <b>Install app</b> or <b>Add to Home screen</b>.', 'Open TrancheSync from your home screen.']
      : ['Open TrancheSync in Chrome or Microsoft Edge.', 'Click the install icon at the right of the address bar, or open the browser menu and choose <b>Install TrancheSync</b>.', 'Open it from your Start menu, Dock or app launcher.'];
    let d = document.getElementById('tsInstall');
    if (!d) { d = document.createElement('dialog'); d.id = 'tsInstall'; d.setAttribute('aria-labelledby', 'tsInstallT'); document.body.appendChild(d); }
    d.innerHTML = `<h3 id="tsInstallT" style="margin:0 0 8px;font-size:20px">Install TrancheSync</h3><p class="mute" style="margin:0 0 12px">Add it to this device and it opens in its own window, like any other app.</p><ol style="margin:0 0 16px;padding-left:20px;display:grid;gap:8px">${steps.map(s => `<li>${s}</li>`).join('')}</ol><div class="row"><button class="pri" type="button" id="tsInstallOk">Done</button></div>`;
    d.querySelector('#tsInstallOk').onclick = () => d.close();
    d.showModal();
  }
  async function requestInstall() {
    if (deferred) { const p = deferred; deferred = null; p.prompt(); let c = null; try { c = await p.userChoice; } catch (e) {} return c && c.outcome === 'accepted' ? 'installed' : 'dismissed'; }
    installHelp(); return 'dismissed';
  }
  const DESK = {
    install: {
      async state() {
        if (standalone()) return 'installed';
        if (canAsk()) return 'available';
        await new Promise(ok => { const t = setTimeout(ok, 2500); addEventListener('ts-install', () => { clearTimeout(t); ok(); }, { once: true }); });
        return canAsk() ? 'available' : 'unavailable';
      },
      request: requestInstall,
    },
  };

  window.claude = {
    async use(name) {
      await ready;
      switch (name) {
        // AI comes with a plan, or with the person's one free document while it is unused
        case 'sample': return CFG.ai && ME.user && (ME.plan || (verified() && !(ME.free && ME.free.used))) ? SAMPLE : null;
        case 'db': return ME.user ? DB : null;
        case 'user': return USER;
        case 'mcp': return CFG.offline || CFG.static ? null : MCP;
        case 'downloads': return DL;
        case 'desktop': return APP ? null : DESK;
        default: return null;
      }
    },
  };

  /* signing up with an email: a 6-digit code, then the page reloads signed in */
  function dialogBox(id) {
    let d = document.getElementById(id);
    if (!d) { d = document.createElement('dialog'); d.id = id; d.setAttribute('aria-labelledby', id + 'T'); document.body.appendChild(d); }
    return d;
  }
  const here = () => (/^#[a-z]{2,20}$/.test(location.hash) ? location.hash : '#home');
  function providerLinks() {
    return providers().map(p => `<a class="pp" href="/auth/${esc(p.id)}/start?back=${encodeURIComponent(here())}" style="display:flex;align-items:center;justify-content:center;gap:8px;min-height:44px;border:1px solid var(--line2);border-radius:10px;text-decoration:none;color:var(--ink)">Continue with ${esc(p.label)}</a>`).join('');
  }
  function signUp() {
    const d = dialogBox('tsSignup'), confirmOnly = !!ME.user && !verified();
    const head = t => `<h3 id="tsSignupT" style="margin:0 0 8px;font-size:20px">${t}</h3>`;
    const close = '<div class="row" style="margin-top:14px"><button type="button" class="ghost" data-x>Not now</button></div>';
    const wire = () => { const x = d.querySelector('[data-x]'); if (x) x.onclick = () => d.close(); };
    if (CFG.static) {
      const full = typeof window.TS_FULL_SITE === 'string' && /^https:\/\//.test(window.TS_FULL_SITE) ? window.TS_FULL_SITE : '';
      d.innerHTML = head('Sign up to check your free document') + `<p class="mute" style="margin:0 0 12px">Your free document check needs an account with your email, so each email gets one. This copy of TrancheSync runs only in your browser and cannot create accounts.</p>`
        + (full ? `<p style="margin:0"><a class="pri" href="${esc(full)}" style="display:inline-flex;align-items:center;min-height:44px;padding:0 18px;border-radius:10px;text-decoration:none">Open the full TrancheSync site</a></p>` : '<p class="small mute" style="margin:0">Open the full TrancheSync site to sign up.</p>')
        + '<p class="small mute" style="margin:12px 0 0">Example documents and the sample batch work here without an account.</p>' + close;
      wire(); d.showModal(); return;
    }
    if (CFG.offline) {
      d.innerHTML = head('You are offline') + '<p class="mute" style="margin:0">Connect to the internet to sign up and check your free document. Example documents and the sample batch work offline.</p>' + close;
      wire(); d.showModal(); return;
    }
    if (!CFG.emailSignIn && !providers().length) {
      d.innerHTML = head('Sign-up is not open yet') + '<p class="mute" style="margin:0">The owner of this site has not set up sign-up yet, so the free document check is not available. Example documents and the sample batch still work.</p>' + close;
      wire(); d.showModal(); return;
    }
    const step1 = () => {
      d.innerHTML = head(confirmOnly ? 'Confirm your email' : 'Sign up to check your free document')
        + `<p class="mute" style="margin:0 0 14px">${confirmOnly ? 'Your free document check is tied to a confirmed email. Enter yours and we will send you a 6-digit code.' : 'Enter your email and we will send you a 6-digit code. Each email gets one free document check. Already signed up? This signs you back in.'}</p>`
        + (CFG.emailSignIn ? `<form id="tsMailF" style="display:grid;gap:10px"><label class="small mute" for="tsMail">Email</label><input id="tsMail" type="email" autocomplete="email" required maxlength="254" placeholder="you@company.com"><button class="pri" type="submit">Send code</button><p class="small" id="tsMailE" role="alert" style="margin:0;color:var(--red)"></p></form>` : '')
        + (!confirmOnly && providers().length ? `<div style="display:grid;gap:8px;margin-top:${CFG.emailSignIn ? 14 : 0}px">${CFG.emailSignIn ? '<div class="small mute" style="text-align:center">or</div>' : ''}${providerLinks()}</div>` : '')
        + close;
      wire();
      const f = d.querySelector('#tsMailF'); if (!f) return;
      f.onsubmit = async e => {
        e.preventDefault(); const email = d.querySelector('#tsMail').value.trim(), b = f.querySelector('button'), out = d.querySelector('#tsMailE');
        b.disabled = true; b.textContent = 'Sending…'; out.textContent = '';
        try { await J('/api/email/start', { method: 'POST', body: JSON.stringify({ email }) }); step2(email); }
        catch (x) { out.textContent = x.message; b.disabled = false; b.textContent = 'Send code'; }
      };
      setTimeout(() => { const i = d.querySelector('#tsMail'); if (i) i.focus(); }, 50);
    };
    const step2 = email => {
      d.innerHTML = head('Check your email') + `<p class="mute" style="margin:0 0 14px">We sent a 6-digit code to <b style="color:var(--ink)">${esc(email)}</b>. It works for 10 minutes. Check your spam folder if it has not arrived.</p>`
        + '<form id="tsCodeF" style="display:grid;gap:10px"><label class="small mute" for="tsCode">Code</label><input id="tsCode" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,7}" maxlength="7" required placeholder="123456"><button class="pri" type="submit">Confirm</button><p class="small" id="tsCodeE" role="alert" style="margin:0;color:var(--red)"></p></form>'
        + '<div class="row" style="margin-top:14px"><button type="button" class="ghost" data-back>Use a different email</button><button type="button" class="ghost" data-again>Send a new code</button><button type="button" class="ghost" data-x>Not now</button></div>';
      wire();
      d.querySelector('[data-back]').onclick = step1;
      d.querySelector('[data-again]').onclick = async () => { const out = d.querySelector('#tsCodeE'); try { await J('/api/email/start', { method: 'POST', body: JSON.stringify({ email }) }); out.style.color = 'var(--mute)'; out.textContent = 'A new code is on its way.'; } catch (x) { out.style.color = 'var(--red)'; out.textContent = x.message; } };
      const f = d.querySelector('#tsCodeF');
      f.onsubmit = async e => {
        e.preventDefault(); const code = d.querySelector('#tsCode').value, b = f.querySelector('button'), out = d.querySelector('#tsCodeE');
        b.disabled = true; b.textContent = 'Checking…'; out.textContent = '';
        try {
          await J('/api/email/verify', { method: 'POST', body: JSON.stringify({ email, code }) });
          // keep anything typed in the composer, then reload signed in
          try { const t = document.getElementById('prompt'); if (t && t.value.trim()) sessionStorage.setItem('ts.prompt', t.value); sessionStorage.setItem('ts.msg', 'emailed'); } catch (x) {}
          location.reload();
        } catch (x) { out.style.color = 'var(--red)'; out.textContent = x.message; b.disabled = false; b.textContent = 'Confirm'; }
      };
      setTimeout(() => d.querySelector('#tsCode').focus(), 50);
    };
    step1(); if (!d.open) d.showModal();
  }
  // Without payments, the site owner gives plans by email (PLAN_EMAILS on the server).
  function planHelp(name) {
    const d = dialogBox('tsPlan'), c = CFG.contact;
    if (APP) {
      d.innerHTML = '<h3 id="tsPlanT" style="margin:0 0 8px;font-size:20px">Plans</h3><p class="mute" style="margin:0 0 12px">This account does not have a plan for more documents.</p><div class="row"><button type="button" class="pri" data-x>OK</button></div>';
      d.querySelector('[data-x]').onclick = () => d.close(); d.showModal(); return;
    }
    d.innerHTML = `<h3 id="tsPlanT" style="margin:0 0 8px;font-size:20px">Get ${esc(name || 'a plan')}</h3><p class="mute" style="margin:0 0 12px">Plans cannot be bought on this site yet. ${c ? `Email <a href="mailto:${esc(c)}?subject=${encodeURIComponent('TrancheSync ' + (name || 'plan'))}" style="color:var(--acc2)">${esc(c)}</a> from the email you signed up with, and your plan is turned on for that email.` : 'Ask the owner of this site to turn a plan on for the email you signed up with.'}</p>${ME.user && verified() ? `<p class="small mute" style="margin:0 0 12px">You are signed up as <b style="color:var(--ink)">${esc(ME.user.email)}</b>.</p>` : ''}<div class="row"><button class="pri" type="button" data-x>OK</button></div>`;
    d.querySelector('[data-x]').onclick = () => d.close(); d.showModal();
  }

  /* the account menu: sign in, sign out, install, delete account */
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function menu() {
    const m = document.getElementById('acctMenu'), btn = document.getElementById('acctBtn'); if (!m || !btn) return;
    let box = document.getElementById('tsAcct');
    if (!box) { box = document.createElement('div'); box.id = 'tsAcct'; box.style.cssText = 'display:grid;gap:6px;padding-bottom:6px;border-bottom:1px solid var(--line2);margin-bottom:4px'; m.prepend(box); }
    const u = ME.user;
    if (u) {
      const nm = btn.querySelector('span[style*="flex:1"]'), av = btn.querySelector('.av');
      if (nm) nm.textContent = u.name || u.email || 'My workspace';
      if (av) av.textContent = (u.name || u.email || 'T').trim().charAt(0).toUpperCase();
      box.innerHTML = `<div class="small mute" style="padding:2px 10px">Signed in${u.via ? ' with ' + esc(u.via) : ''} as <b style="color:var(--ink)">${esc(u.email || u.name)}</b></div>
        ${u.emailVerified ? '' : '<button type="button" data-ts="confirm"><svg class="i"><use href="#i-check"/></svg>Confirm your email</button>'}
        <button type="button" data-ts="signout"><svg class="i"><use href="#i-rail"/></svg>Sign out</button>
        <button type="button" data-ts="delete" class="small" style="color:var(--red)">Delete my account and data</button>`;
    } else if (CFG.static) {
      const nm = btn.querySelector('span[style*="flex:1"]'); if (nm) nm.textContent = 'This device';
      box.innerHTML = '<div class="small mute" style="padding:2px 10px">This free version runs in your browser: rule checks, matching and Excel export. Your documents stay on this device. Sign-in, AI checks and integrations come with the full TrancheSync server.</div>';
    } else if (!CFG.offline) {
      const nm = btn.querySelector('span[style*="flex:1"]'); if (nm) nm.textContent = 'Not signed in';
      box.innerHTML = CFG.emailSignIn || providers().length
        ? `<div class="small mute" style="padding:2px 10px">Sign up to check one document free, save your work and link your services.</div>${CFG.emailSignIn ? '<button type="button" data-ts="email"><svg class="i"><use href="#i-check"/></svg>Sign up or sign in with email</button>' : ''}${providers().map(p => `<a href="/auth/${esc(p.id)}/start?back=${encodeURIComponent(here())}" data-ts-signin><svg class="i"><use href="#i-plug"/></svg>Sign in with ${esc(p.label)}</a>`).join('')}`
        : '<div class="small mute" style="padding:2px 10px">Your work is kept in this browser.</div>';
      box.querySelectorAll('[data-ts-signin]').forEach(a => a.addEventListener('click', () => { a.href = a.href.replace(/back=[^&]*/, 'back=' + encodeURIComponent(here())); }));
    } else box.innerHTML = '<div class="small mute" style="padding:2px 10px">You are offline. Your work is kept in this browser.</div>';
    if (!APP && !standalone() && canAsk()) box.insertAdjacentHTML('beforeend', '<button type="button" data-ts="install"><svg class="i"><use href="#i-app"/></svg>Install the app</button>');
    box.insertAdjacentHTML('beforeend', '<a href="privacy.html" class="small" style="min-height:30px;color:var(--mute)">Privacy</a>');
  }
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-ts]'); if (!b) return;
    const k = b.dataset.ts;
    if (k === 'email' || k === 'confirm') { signUp(); return; }
    if (k === 'install') { const r = await requestInstall(); if (r === 'installed') say('TrancheSync is installing. Open it from your home screen or apps.'); return; }
    if (k === 'signout') {
      const wipe = confirm('Also remove your documents from this browser? They stay saved in your account. Choose Cancel on a computer only you use.');
      try { await J('/api/signout', { method: 'POST' }); } catch (x) {}
      if (wipe) try { localStorage.removeItem('tranchesync.v1'); } catch (x) {}
      location.href = '/#home'; location.reload(); return;
    }
    if (k === 'delete') {
      if (!confirm('Delete your TrancheSync account? This removes your saved workspace from this site and unlinks every service. It cannot be undone.')) return;
      try { await J('/api/account', { method: 'DELETE' }); try { localStorage.removeItem('tranchesync.v1'); } catch (x) {} location.href = '/#home'; location.reload(); }
      catch (x) { say('Could not delete the account: ' + x.message); }
    }
  });
  // the app's own Install buttons go to the browser's install prompt or to the steps for this device
  addEventListener('ts-install', menu);

  /* messages after coming back from a sign-in or link */
  function notice() {
    try {
      const t = sessionStorage.getItem('ts.prompt'), m0 = sessionStorage.getItem('ts.msg'); sessionStorage.removeItem('ts.prompt'); sessionStorage.removeItem('ts.msg');
      const box = document.getElementById('prompt'); if (t && box) { box.value = t; box.dispatchEvent(new Event('input')); }
      if (m0) setTimeout(() => say(ME.plan ? `Signed in as ${ME.user && ME.user.email}.` : ME.free && ME.free.used ? `Signed in as ${ME.user && ME.user.email}. The free check for this email is already used.` : `Signed in as ${ME.user && ME.user.email}. Add a document to use your free check.`), 600);
    } catch (x) {}
    const q = new URLSearchParams(location.search), m = q.get('ts_msg'); if (!m) return;
    const svc = q.get('svc') || '';
    const text = { linked: `${svc || 'The service'} is linked. Import or search below.`, signedin: `Signed in${ME.user && ME.user.email ? ' as ' + ME.user.email : ''}. Your work now saves to your account.`, declined: 'Linking was cancelled.', failed: 'That did not work. Try again.', not_set_up: 'The site owner has not set that one up yet.' }[m];
    history.replaceState(null, '', location.pathname + location.hash);
    if (text) setTimeout(() => say(text), 600);
  }
  document.addEventListener('DOMContentLoaded', () => { ready.then(() => { menu(); notice(); }); });

  if ('serviceWorker' in navigator && location.protocol !== 'file:') addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
})();
