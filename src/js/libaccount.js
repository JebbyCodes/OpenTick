/* OpenTick library account (0.10.1): the OPTIONAL link between this device and the pack library's website, for rating packs there and for the website to show which library packs
   this person already has. Everything here is off until the person links a device, and the installed-pack list is a second, separate switch that is off until they turn it on.
   The service and what it keeps: the pack library's docs/service.md.

   Linking is by PAIRING, not by a password and not through the sync account: the website shows a short code (or a link, opentick://library/pair?code=…&site=…), the person confirms it
   here, on a screen that says who asked and what will happen, and this device makes a key pair (ECDSA P-256). The private half is made NON-EXTRACTABLE: it is held in this device's
   IndexedDB as a CryptoKey that OpenTick itself cannot read back out, is not part of the person's data, is not in a backup, is never synced and never leaves the device. The device
   proves it holds the key by signing the code. The website learns only the public half, a random account id, a device name the person chose, and (switch two) which library packs
   (their library id and version, nothing a pack holds and nothing the person wrote) are on this device. Every later request is signed with the key (method, address, time, a
   one-time number and a hash of the body), so it cannot be replayed or changed.

   What is NEVER involved: the sync account, the passphrase, any encryption key, any task, note, entry or file, a pack that came from a file. Encryption turned on changes nothing here:
   only library ids and versions are sent, and nothing is sent while the app is locked.

   OpenTick only links to the service the LIBRARY ITSELF publishes (index.json "service"): a link or code that names any other address is refused, so a link from somewhere else cannot point
   this device at a stranger's server.

   Stored on this device only (never uploaded by sync, never in a backup): localStorage opentick.libacct.v1 = { site, device, label, at, share, sent } and the key in IndexedDB. */
const LA_KEY = 'opentick.libacct.v1', LA_IDB = 'libacct-key';
const LA = { timeout: 10000, busy: false, timer: 0, debounce: 0, every: 24 * 3600e3 };
const LA_CATS = [['bug', 'Something does not work'], ['broken', 'It is broken or will not add'], ['docs', 'The words or instructions are wrong'], ['compat', 'It does not work with my version or device'], ['security', 'It does something dangerous (security)'], ['harmful', 'It is harmful or against the rules'], ['other', 'Something else']];
const laSite = u => (typeof pkstUrlOk === 'function' ? pkstUrlOk(u) : '');
const laHost = u => { try { return new URL(u).host; } catch (e) { return ''; } };
const laHex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
const laB64u = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const laClean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const laCan = () => typeof crypto !== 'undefined' && !!crypto.subtle && typeof indexedDB !== 'undefined' && typeof idb === 'function';

function laCfg() { // the stored link, made safe to read; null when this device is not linked
  try {
    const c = JSON.parse(localStorage.getItem(LA_KEY) || 'null'); if (!c || typeof c !== 'object') return null;
    const site = laSite(c.site); if (!site || !/^dev_[0-9A-HJKMNP-TV-Z]{20}$/.test(c.device || '')) return null;
    const s = c.sent && typeof c.sent === 'object' ? { at: +c.sent.at || 0, n: +c.sent.n || 0, ok: c.sent.ok !== false, k: String(c.sent.k || '').slice(0, 20), why: laClean(c.sent.why, 120) } : null;
    return { site, device: c.device, label: laClean(c.label, 60), at: +c.at || 0, share: c.share === true, sent: s };
  } catch (e) { return null; }
}
function laSave(c) { try { if (c) localStorage.setItem(LA_KEY, JSON.stringify(c)); else localStorage.removeItem(LA_KEY); } catch (e) { /* storage off: nothing is remembered, so nothing stays linked */ } }
const laKeyGet = async () => { try { return (await idb('readonly', s => s.get(LA_IDB))) || null; } catch (e) { return null; } };
const laKeyPut = k => idb('readwrite', s => s.put(k, LA_IDB));
const laKeyDel = async () => { try { await idb('readwrite', s => s.delete(LA_IDB)); } catch (e) { /* nothing to delete */ } };

function laPlatform() {
  const ua = (typeof navigator !== 'undefined' && ((navigator.platform || '') + ' ' + (navigator.userAgent || ''))) || '';
  if (typeof isAndroidApp === 'function' && isAndroidApp() || /Android/i.test(ua)) return 'android';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios'; if (/Win/i.test(ua)) return 'windows'; if (/Mac/i.test(ua)) return 'macos'; if (/Linux|X11/i.test(ua)) return 'linux'; return 'web';
}
const LA_PLAT = { windows: 'Windows', macos: 'Mac', linux: 'Linux', android: 'Android', ios: 'iPhone or iPad', web: 'Browser' };

// one request to the service. Never throws: { status, data } with status 0 when it could not be reached
async function laCall(site, method, path, { body, headers = {} } = {}) {
  let timer;
  try {
    const r = await Promise.race([httpx(method, site + path, { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers }, body), new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('timed out')), LA.timeout); })]);
    let data = null; try { data = r.status === 204 ? null : await r.json(); } catch (e) { data = null; }
    return { status: r.status || 0, data };
  } catch (e) { return { status: 0, data: null }; } finally { clearTimeout(timer); }
}
const laErr = r => laClean(r && r.data && r.data.error, 200);
async function laSign(key, text) { return laB64u(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(text))); }
// a request the device signs: method, address (with its query), the time, a one-time number and a hash of the body, so it cannot be replayed or changed
async function laSigned(c, method, path, obj) {
  const key = await laKeyGet(); if (!key) return { status: 0, data: null, nokey: true };
  const body = obj === undefined ? '' : JSON.stringify(obj), u = new URL(c.site + path), ts = Math.floor(Date.now() / 1000), nonce = laB64u(crypto.getRandomValues(new Uint8Array(12)));
  const hash = laHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body)));
  const sig = await laSign(key, `${method}\n${u.pathname}${u.search}\n${ts}\n${nonce}\n${hash}`);
  return laCall(c.site, method, path, { body: body === '' ? undefined : body, headers: { Authorization: `OTDevice ${c.device}.${ts}.${nonce}.${sig}` } });
}

/* ---------- linking ---------- */
// the library's own service address: asks for the public index file (the person just pressed something that needs it)
async function laLibrarySite() { try { const ix = await pkIndex(); return laSite(ix && (ix.service || ix.usage)); } catch (e) { return ''; } }
function laDefaultName() { return LA_PLAT[laPlatform()] || 'This device'; }
async function lacctLink({ code, site, name }) {
  if (laCfg()) return { ok: false, error: 'This device is already linked. Unlink it first.' };
  if (!laCan()) return { ok: false, error: 'This device cannot make the key that linking needs.' };
  const c = typeof pkCode === 'function' ? pkCode(code) : ''; if (!c) return { ok: false, error: 'A code is 8 letters and digits, like K7QM-3XRD.' };
  const own = await laLibrarySite(); if (!own) return { ok: false, error: 'The library has no sign-in service right now, or it could not be reached.' };
  if (site && laSite(site) !== own) { logW('library', 'a pairing link named another address and was refused'); return { ok: false, error: 'That code is for a different service than the one the library publishes (' + laHost(site) + '), so OpenTick will not use it.' }; }
  const label = (laClean(name, 30) || laDefaultName()) + ' (OpenTick ' + APP_VERSION + ')';
  let pair; try { pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']); } catch (e) { return { ok: false, error: 'This device could not make the key.' }; }
  let pub; try { const j = await crypto.subtle.exportKey('jwk', pair.publicKey); pub = { kty: j.kty, crv: j.crv, x: j.x, y: j.y }; } catch (e) { return { ok: false, error: 'This device could not make the key.' }; }
  try { await laKeyPut(pair.privateKey); } catch (e) { return { ok: false, error: 'This device could not keep the key, so it cannot be linked.' }; }
  const r = await laCall(own, 'POST', '/v1/pair/complete', { body: JSON.stringify({ code: c, publicKey: pub, label, proof: await laSign(pair.privateKey, 'pair:' + c) }) });
  const dev = r.status === 200 && r.data && /^dev_[0-9A-HJKMNP-TV-Z]{20}$/.test(r.data.device || '') ? r.data.device : '';
  if (!dev) {
    await laKeyDel(); logW('library', 'linking failed', { status: r.status });
    return { ok: false, error: r.status === 0 ? 'The library could not be reached. Check the connection and try again.' : r.status === 404 ? 'That code is not valid any more. Get a new one on the website.' : r.status === 409 ? 'This device is already linked to another library account. Unlink it there first.' : r.status === 429 ? 'Too many tries just now. Wait a few minutes.' : (laErr(r) || 'The library did not accept the code.') };
  }
  laSave({ site: own, device: dev, label, at: Date.now(), share: false, sent: null }); logI('library', 'device linked', { host: laHost(own) });
  return { ok: true, label };
}
// unlinking: the key and the link are deleted here whatever happens, and the service is told if it can be reached
async function lacctUnlink() {
  const c = laCfg(); if (!c) { await laKeyDel(); return { told: true }; }
  let told = false; try { const r = await laSigned(c, 'DELETE', '/v1/device/self'); told = r.status === 204 || r.status === 200 || r.status === 401; } catch (e) { told = false; }
  await laKeyDel(); laSave(null); clearTimeout(LA.timer); clearTimeout(LA.debounce); logI('library', 'device unlinked', { told });
  return { told };
}
// "Delete all data": this device is unlinked as well (the person's other devices are not touched)
function lacctForget() { try { if (laCfg()) lacctUnlink(); } catch (e) { /* best effort */ } }

/* ---------- the installed list (switch two) ---------- */
function laInstalledList() { // library packs that are installed on this device: their library id and version, nothing else
  const out = [];
  for (const r of (S.packs || [])) { if (!r || typeof r.packId !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(r.packId) || !/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(String(r.version || ''))) continue; if (typeof pkstEligible === 'function' && pkstEligible(r.packId)) out.push({ id: r.packId, version: String(r.version) }); }
  return out.slice(0, 200).sort((a, b) => a.id.localeCompare(b.id));
}
async function lacctPush(force) {
  try {
    const c = laCfg(); if (!c || !c.share || LA.busy) return; if (typeof Vault !== 'undefined' && Vault.locked) return; // nothing is read or sent while the app is locked
    const list = laInstalledList(), k = String(typeof cyrb53 === 'function' ? cyrb53(JSON.stringify(list)) : JSON.stringify(list).length);
    if (!force && c.sent && c.sent.ok && c.sent.k === k && Date.now() - c.sent.at < LA.every) return; // nothing changed since the last time
    LA.busy = true;
    const r = await laSigned(c, 'PUT', '/v1/me/installed', { packs: list, bundles: [] }); LA.busy = false;
    const now = laCfg(); if (!now || !now.share) return; // unlinked, or switched off, while the request was out
    if (r.status === 200) { laSave({ ...now, sent: { at: Date.now(), n: list.length, ok: true, k, why: '' } }); logI('library', 'installed packs sent', { count: list.length }); return; }
    if (r.status === 401 && /not linked/i.test(laErr(r))) { await laKeyDel(); laSave(null); logW('library', 'this device is no longer linked at the service'); if (typeof toast === 'function') toast('This device was removed from your library account, so it is unlinked here too'); return; }
    const why = r.status === 401 && /clock/i.test(laErr(r)) ? 'This device’s clock is too far off.' : r.status === 0 ? 'The library could not be reached.' : r.status === 429 ? 'The library is busy.' : 'The library did not take it (' + r.status + ').';
    laSave({ ...now, sent: { at: Date.now(), n: list.length, ok: false, k: '', why } }); logW('library', 'sending installed packs failed', { status: r.status });
    clearTimeout(LA.timer); LA.timer = setTimeout(() => lacctPush(false), 10 * 60e3); if (LA.timer && LA.timer.unref) LA.timer.unref();
  } catch (e) { LA.busy = false; logW('library', 'sending installed packs failed', { err: e }); }
}
// called whenever a pack was added, removed or updated: the list is sent a few seconds later (once), only while the switch is on
function lacctChanged() { try { const c = laCfg(); if (!c || !c.share) return; clearTimeout(LA.debounce); LA.debounce = setTimeout(() => lacctPush(false), 5000); if (LA.debounce && LA.debounce.unref) LA.debounce.unref(); } catch (e) { /* never in the way */ } }
async function laSetShare(on) {
  const c = laCfg(); if (!c || c.share === !!on) return;
  laSave({ ...c, share: !!on, sent: on ? c.sent : null }); logI('library', on ? 'sharing installed packs turned on' : 'sharing installed packs turned off');
  if (on) await lacctPush(true); else { clearTimeout(LA.timer); clearTimeout(LA.debounce); await laSigned(c, 'DELETE', '/v1/me/installed'); } // off: the list at the library is emptied too (best effort)
}
if (typeof setTimeout === 'function' && typeof document !== 'undefined') { const t = setTimeout(() => { try { lacctPush(false); } catch (e) { /* later */ } }, 30000); if (t && t.unref) t.unref(); }

/* ---------- the screens ---------- */
const laSay = (el, t, bad) => { if (!el) return; el.textContent = t || ''; el.classList.toggle('bad', !!bad); el.setAttribute('role', bad ? 'alert' : 'status'); };
// the consent screen: from a link (code and site given) or from Settings (the person types the code)
function lacctOffer(given, back) {
  const own = given && given.site ? laHost(given.site) : '', fromLink = !!(given && given.code);
  if (laCfg()) { toast('This device is already linked to the library'); return; }
  openModal(`<h3>${ic('user', 18)} Link this device to the library</h3>`
    + `<p class="hint">${fromLink ? 'The library website asked to link this device' + (own ? ' (<b>' + esc(own) + '</b>)' : '') + '.' : 'Type the code the library website shows when you press <b>Sign in</b>.'} Linking lets you <b>rate packs on the website</b> and, only if you turn it on afterwards, lets the website show which library packs you already have.</p>`
    + `<label class="fld" style="display:block;margin:6px 0"><span class="hint">Code from the website</span><input id="la-c" class="pkl-in" value="${esc(given && given.code ? given.code : '')}" placeholder="XXXX-XXXX" maxlength="14" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="Code from the website"></label>`
    + `<label class="fld" style="display:block;margin:6px 0"><span class="hint">Name of this device (shown on the website)</span><input id="la-n" style="width:100%" value="${esc(laDefaultName())}" maxlength="30" autocomplete="off" aria-label="Name of this device"></label>`
    + `<details class="pkst-d"><summary>Exactly what happens</summary><div class="hint"><p style="margin-top:6px">This device makes a <b>key</b>. Its private half stays on this device, cannot be read back out, and is never synced or backed up. OpenTick sends the code, the public half of the key, and the device name above, and proves it holds the key by signing the code.</p><p>The website then knows a random account id, your name if you give one there, this device’s name and its public key. <b>Not</b> your tasks, notes, sync account, passphrase, encryption keys or anything you wrote. There is no password and no e-mail address. You can unlink here at any time, and delete the account on the website.</p><p>OpenTick only links to the service the library itself publishes. A code for any other address is refused.</p></div></details>`
    + `<p class="pkl-msg" id="la-e" role="status"></p>`
    + `<div class="mact"><button type="button" data-m="no">Cancel</button><button type="button" class="pri" data-m="ok" id="la-ok">Link this device</button></div>`, m => {
    const e = $('#la-e', m), ok = $('#la-ok', m), cin = $('#la-c', m); let busy = false;
    const go = async () => {
      if (busy) return; busy = true; ok.disabled = true; laSay(e, 'Linking…');
      try {
        const r = await lacctLink({ code: cin.value, site: given && given.site, name: $('#la-n', m).value }); if (!m.isConnected) return;
        if (!r.ok) return laSay(e, r.error, true);
        closeModal(); toast('This device is linked to the library'); if (typeof back === 'function') back();
      } finally { busy = false; ok.disabled = false; }
    };
    m.onclick = ev => { const b = ev.target.closest('[data-m]'); if (!b) { if (ev.target.classList.contains('mback')) { closeModal(); if (typeof back === 'function') back(); } return; } if (b.dataset.m === 'ok') go(); else { closeModal(); if (typeof back === 'function') back(); } };
    cin.onkeydown = ev => { if (ev.key === 'Enter') { ev.preventDefault(); go(); } };
    (fromLink ? ok : cin).focus();
  });
}

/* ---------- Settings → Sections & packs ---------- */
function lacctSettingsHtml() {
  const c = laCfg(), can = laCan();
  const head = `<h4 class="mh">Library account</h4><p class="hint" style="margin-top:0">Optional. Linking this device lets you <b>rate and review packs on the library website</b> and see there which packs you already have. You never need it to browse, add or update packs. Nothing is sent until you link a device, and your tasks, notes, sync account and passphrase are never involved.</p>`;
  if (!c) return head + `<div class="pk-r pkst-r"><span class="pk-ic">${ic('user', 18)}</span><span class="pk-n"><b>Not linked</b><small>${can ? 'Press <b>Sign in</b> on the library website, then type the code here or open its link.' : 'This device cannot make the key that linking needs.'}</small></span><button type="button" class="btn sm${can ? ' pri' : ''}" data-m="lalink"${can ? '' : ' disabled'}>Link this device…</button></div>`;
  const s = c.sent, line = c.share ? (s ? (s.ok ? `Last sent ${esc(fmtStamp(s.at, { year: true }))}: ${plural(s.n, 'pack')}.` : `Could not send: ${esc(s.why)} It is tried again later.`) : 'Not sent yet.') : 'Not shared. The website cannot see which packs you have.';
  return head + `<div class="pk-r pkst-r"><span class="pk-ic">${ic('user', 18)}</span><span class="pk-n"><b>Linked</b><small>${esc(c.label || 'This device')} · the library service at ${esc(laHost(c.site))}${c.at ? ' · since ' + esc(new Date(c.at).toLocaleDateString()) : ''}</small></span><button type="button" class="btn sm" data-m="launlink">Unlink</button></div>`
    + `<label class="chkl"><input type="checkbox" data-lacct="share"${c.share ? ' checked' : ''}> Share installed packs with my library account</label><p class="hint">${line} Off by default. When on, OpenTick sends the <b>library id and version</b> of each pack from the library that is on this device (for example <code>reading-tracker</code> 1.2.0), and nothing a pack holds or that you wrote. It works the same with encryption on, and nothing is sent while the app is locked. Turning it off empties the list at the library.</p>`
    + `<details class="pkst-d"><summary>Exactly what is kept at the library</summary><div class="hint"><p style="margin-top:6px">A random account id, your name if you chose one on the website, this device’s name and the public half of its key, your reviews, and (only if the box above is ticked) the list of library packs and versions. No e-mail, no password, no IP address, no tasks or notes. Unlinking here deletes the key from this device and removes this device at the library. <b>Delete my account</b> on the website removes everything at once.</p></div></details>`;
}
function lacctAct(a, b, m, back) {
  if (a === 'lalink') { closeModal(); lacctOffer(null, back); return true; }
  if (a === 'launlink') {
    (async () => { if (!(await askConfirm('Unlink this device from the library account? Your ratings stay on the website until you delete your account there.', 'Unlink'))) return; const r = await lacctUnlink(); toast(r.told ? 'This device is unlinked' : 'Unlinked here. The library could not be reached, so remove this device on the website too'); if (typeof back === 'function') back(); })(); return true;
  }
  return false;
}
function lacctChange(el, m) {
  if (!el || !el.dataset || el.dataset.lacct !== 'share') return false;
  laSetShare(!!el.checked).then(() => { if (typeof openSettings === 'function') openSettings('sections'); }); return true;
}

/* ---------- report a problem with a library pack or bundle ---------- */
// the two small links on a pack or bundle that came from the library (a screen for a pack that came from a file has neither: there is nobody to report it to)
function lacctLinksHtml(entry) { return entry && entry.code ? `<p class="hint pkl-links"><button type="button" class="btn sm" data-m="pkweb">${ic('external-link', 12)} Open on the website</button> <button type="button" class="btn sm" data-m="pkreport">${ic('flag', 12)} Report a problem</button></p>` : ''; }
// a click on one of them (true if it was one). The website page of a pack is the library's address with the pack's code after a #; a report closes this screen and comes back to it.
function lacctLinkClick(b, entry, o, reopen) {
  const a = b && b.dataset ? b.dataset.m : ''; if (!entry || !entry.code) return false;
  if (a === 'pkweb') { if (typeof openExternal === 'function' && typeof PKL !== 'undefined') openExternal(typeof pklSiteUrl === 'function' ? pklSiteUrl(entry.code) : PKL.base + '#' + encodeURIComponent(entry.code)); return true; }
  if (a === 'pkreport') { closeModal(); lacctReport(o, reopen); return true; }
  return false;
}
// The sending part of a report, without a screen (so it can be tested): o = { kind: 'pack' | 'bundle', id, version, name, format?, warnings? }, f = { category, description, details }.
// Resolves to { msg, bad, done, fallback }: the sentence to show, whether it is an error, whether it was sent, and whether GitHub's own form should open instead.
// Nothing about the person or their data is sent: what they wrote, and (only if they left it ticked) the OpenTick version, the platform, the pack format and the pack's own warnings.
async function lacctSendReport(o, f) {
  if (!o || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(o.id || '')) return { msg: 'That pack cannot be reported from here.', bad: true };
  const site = await laLibrarySite();
  if (!site) return { msg: 'The library has no report service right now, so GitHub’s own form will open instead.', fallback: true };
  const warnings = (Array.isArray(o.warnings) ? o.warnings : []).map(w => laClean(w, 120)).filter(Boolean).slice(0, 10), plat = laPlatform(), cat = LA_CATS.some(c => c[0] === f.category) ? f.category : 'other', text = String(f.description || '').trim().slice(0, 2000);
  const diag = f.details ? { app: APP_VERSION, platform: plat, ...(o.format ? { format: +o.format || 1 } : {}), ...(warnings.length ? { warnings } : {}) } : undefined;
  const body = { kind: o.kind === 'bundle' ? 'bundle' : 'pack', id: o.id, version: /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(o.version || '') ? o.version : 'unknown', category: cat, ...(text ? { description: text } : {}), ...(diag ? { diagnostics: diag } : {}) };
  const r = await laCall(site, 'POST', '/v1/issues', { body: JSON.stringify(body) }), d = r.data || {};
  if (r.status === 0) return { msg: 'The library could not be reached. Try again later.', bad: true };
  if (r.status === 429) return { msg: 'You have sent a few reports just now. Please try again later.', bad: true };
  if (r.status !== 200 && r.status !== 202) return { msg: laErr(r) || 'The report was not accepted.', bad: true };
  logI('library', 'problem report sent', { kind: body.kind, category: body.category, private: d.private === true });
  return { done: true, msg: d.private ? 'Thank you. This report was kept private.' : d.duplicate ? 'This was already reported today. Thank you.' : d.queued ? 'Thank you. The report is saved and will be passed on shortly.' : 'Thank you. The report is public on GitHub' + (Number.isInteger(d.issue) ? ' as issue #' + d.issue : '') + '.' };
}
// the screen. o as above
function lacctReport(o, back) {
  if (!o || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(o.id || '')) return;
  const warnings = (Array.isArray(o.warnings) ? o.warnings : []).map(w => laClean(w, 120)).filter(Boolean).slice(0, 10), plat = laPlatform();
  openModal(`<h3>${ic('flag', 18)} Report a problem with ${esc(o.name || o.id)}</h3>`
    + `<p class="hint">Reports other than security ones become <b>public issues</b> on the library’s GitHub, so the author and the maintainers can see and answer them. <b>Write nothing private.</b></p>`
    + `<label class="fld" style="display:block;margin:6px 0"><span class="hint">What kind of problem?</span><select id="lr-c" style="width:100%">${LA_CATS.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join('')}</select></label>`
    + `<p class="hint" id="lr-s" hidden>A security report is <b>not made public</b>. It is kept privately for the maintainers. Please also use GitHub’s private vulnerability reporting, which lets us reply to you.</p>`
    + `<label class="fld" style="display:block;margin:6px 0"><span class="hint">Tell us more (optional)</span><textarea id="lr-d" rows="4" maxlength="2000" aria-label="Tell us more" placeholder="What happened, and what did you expect?"></textarea></label>`
    + `<label class="chkl"><input type="checkbox" id="lr-x" checked> Include technical details</label><p class="hint">OpenTick ${esc(APP_VERSION)}, ${esc(LA_PLAT[plat])}${o.format ? ', pack format ' + esc(o.format) : ''}${warnings.length ? ', and ' + plural(warnings.length, 'warning') + ' OpenTick shows for this pack' : ''}. Nothing from your data is ever sent.</p>`
    + `<p class="pkl-msg" id="lr-e" role="status"></p>`
    + `<div class="mact"><button type="button" data-m="no">Close</button><button type="button" class="pri" data-m="ok" id="lr-ok">Send the report</button></div>`, m => {
    const e = $('#lr-e', m), ok = $('#lr-ok', m); let busy = false;
    $('#lr-c', m).onchange = ev => { $('#lr-s', m).hidden = ev.target.value !== 'security'; };
    const fallback = () => { const u = 'https://github.com/' + (typeof PKL !== 'undefined' ? PKL.repo : 'JebbyCodes/OpenTick-Packs') + '/issues/new?template=pack-problem.yml&title=' + encodeURIComponent('[' + o.id + '] '); if (typeof openExternal === 'function') openExternal(u); };
    const go = async () => {
      if (busy) return; busy = true; ok.disabled = true; laSay(e, 'Sending…');
      try {
        const r = await lacctSendReport(o, { category: $('#lr-c', m).value, description: $('#lr-d', m).value, details: $('#lr-x', m).checked }); if (!m.isConnected) return;
        laSay(e, r.msg, r.bad); if (r.fallback) fallback(); if (r.done) ok.hidden = true;
      } finally { busy = false; ok.disabled = false; }
    };
    m.onclick = ev => { const b = ev.target.closest('[data-m]'); if (!b) { if (ev.target.classList.contains('mback')) { closeModal(); if (typeof back === 'function') back(); } return; } if (b.dataset.m === 'ok') go(); else { closeModal(); if (typeof back === 'function') back(); } };
  });
}
