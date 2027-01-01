/* OpenTick cloud backups (0.10.1): Google Drive, OneDrive and Dropbox as destinations of the automatic backups (backup.js). Each is a small provider with the same
   shape as the folder: connected / ready / put / list / get / del / forget. The engine (schedule, retention, atomic naming, the encryption guard) is shared.

   What this is, and is not:
   • The backup is ENCRYPTED ON THIS DEVICE BEFORE IT IS UPLOADED (backup.js seals it exactly like an exported file). The provider stores a file it cannot read. If
     Backups encryption is off, the file would be readable by the provider, so nothing is uploaded until you tick "Upload unencrypted backups" for that account.
   • Sign-in is OAuth 2.0 with PKCE (S256) and a random `state`, in your own browser. OpenTick never sees your password. No secret is built into the app: a client
     ID is a public identifier (set when the app is built, or pasted by you under "Use your own app registration"). Google still asks for a client secret on the token
     call even with PKCE, which it says is not confidential: if you use Google you paste yours; none is shipped.
   • Permission is the narrowest each service has: Google "drive.file" (only files OpenTick made), OneDrive "approot" (one app folder), Dropbox "app folder".
     OpenTick cannot see the rest of your cloud storage. Disconnect revokes the access where the service allows it, and deletes the tokens here.
   • Tokens live outside your data: localStorage 'opentick.cloud.v1' (names only) and 'opentick.cloud.v1.sec'. The tokens are never written there as readable text:
     the entry is sealed with the device passphrase when device encryption is on; where the OS has a secure store the tokens go into it and the entry is only a marker;
     otherwise it is sealed with a key made on this device (secret.js). They are not in S, not in an export, not in the sync file, and nothing a pack can call reaches them.
   • Interruption-safe: every service makes an uploaded file appear only when the whole file arrived (single upload / upload session), a refresh is single-flight,
     a half-finished sign-in expires after 10 minutes, and a lost connection is reported with a Reconnect button, never retried forever.
   Not verified here: a live sign-in with each service (that needs a registered client ID). The protocol, the requests and the failure handling are tested against
   local mock servers (test/cloudbk.mjs). docs/CLOUD-BACKUPS.md says how to register the client IDs. */
const CLOUD_KEY = 'opentick.cloud.v1', CLOUD_SEC = CLOUD_KEY + '.sec', CLOUD_PEND = 'opentick.cloud.pending';
const CL = { cfg: null, tok: {}, secOk: true, refreshing: {}, busy: {}, fresh: {} }; // fresh: sign-ins made while the stored ones could not be read
const CL_P = {
  gdrive: { label: 'Google Drive', service: 'Google', auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', revoke: 'https://oauth2.googleapis.com/revoke', scope: 'https://www.googleapis.com/auth/drive.file', authExtra: { access_type: 'offline', prompt: 'consent' }, secret: true, scheme: false, api: 'https://www.googleapis.com', where: 'a folder named “OpenTick backups” in your Drive (OpenTick can only see files it made)' },
  onedrive: { label: 'OneDrive', service: 'Microsoft', auth: 'https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize', token: 'https://login.microsoftonline.com/consumers/oauth2/v2.0/token', scope: 'Files.ReadWrite.AppFolder offline_access', authExtra: {}, secret: false, scheme: true, api: 'https://graph.microsoft.com/v1.0', where: 'the app folder “Apps/OpenTick” in your OneDrive (OpenTick can only see that folder)' },
  /* 0.12.0 calendars (calint.js) use the same sign-in, token storage, renewal and revocation as the three storage services above. They are NOT backup destinations (cal: true).
     They share the app registration of the same company (Google Drive's client ID and secret; OneDrive's client ID), so there is nothing more to register; the account must have the Calendar API / Calendars permission switched on. */
  gcal: { cal: true, shareWith: 'gdrive', label: 'Google Calendar', service: 'Google', auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', revoke: 'https://oauth2.googleapis.com/revoke', scope: 'https://www.googleapis.com/auth/calendar.app.created', authExtra: { access_type: 'offline', prompt: 'consent' }, secret: true, scheme: false, api: 'https://www.googleapis.com/calendar/v3' },
  mscal: { cal: true, shareWith: 'onedrive', label: 'Microsoft calendar', service: 'Microsoft', auth: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize', token: 'https://login.microsoftonline.com/common/oauth2/v2.0/token', scope: 'Calendars.Read offline_access', authExtra: {}, secret: false, scheme: true, api: 'https://graph.microsoft.com/v1.0' },
  dropbox: { label: 'Dropbox', service: 'Dropbox', auth: 'https://www.dropbox.com/oauth2/authorize', token: 'https://api.dropboxapi.com/oauth2/token', revoke: 'https://api.dropboxapi.com/2/auth/token/revoke', scope: 'files.content.write files.content.read', authExtra: { token_access_type: 'offline' }, secret: false, scheme: true, api: 'https://api.dropboxapi.com', content: 'https://content.dropboxapi.com', where: 'the app folder “Apps/OpenTick” in your Dropbox (OpenTick can only see that folder)' },
};
const clErr = (kind, msg) => bkErr(kind, msg);

/* ---------- this device's accounts: names in one entry, tokens in a sealed one ---------- */
function clCfgLoad() { try { const o = JSON.parse(localStorage.getItem(CLOUD_KEY)); CL.cfg = o && typeof o === 'object' ? o : {}; } catch (e) { CL.cfg = {}; } for (const id of Object.keys(CL_P)) { const c = CL.cfg[id] && typeof CL.cfg[id] === 'object' ? CL.cfg[id] : {}; CL.cfg[id] = { cid: /^[\w.~:@/-]{6,200}$/.test(c.cid || '') ? c.cid : '', acct: typeof c.acct === 'string' ? c.acct.slice(0, 120) : '', folder: typeof c.folder === 'string' ? c.folder.slice(0, 200) : '', on: c.on === true }; } return CL.cfg; }
const clCfg = id => (CL.cfg || clCfgLoad())[id] || {};
function clSecLoadPlain() { try { const raw = localStorage.getItem(CLOUD_SEC); if (!raw) { CL.secOk = true; return; } const o = JSON.parse(raw); if (o && o.plain && typeof o.plain === 'object') { CL.tok = o.plain; CL.secOk = true; } else CL.secOk = false; /* sealed: wait for the key */ } catch (e) { CL.secOk = true; } }
const CL_OS = 'opentick.cloud.tokens', clOsMarked = () => { try { return localStorage.getItem(CLOUD_SEC) === '{"os":1}'; } catch (e) { return false; } };
const clEntry = () => { try { return JSON.parse(localStorage.getItem(CLOUD_SEC) || 'null') || {}; } catch (e) { return {}; } };
async function cloudSecretsLoad() { // at startup, after the key is back (vaultAdoptKey), or after the OS store answered
  await clSecRead();
  if (CL.secOk && Object.keys(CL.fresh).length) { Object.assign(CL.tok, CL.fresh); CL.fresh = {}; cloudSave(); } // they join the others, and are stored with them
}
async function clSecRead() {
  await clSecBusy; // a write still on its way is newer than what is in storage now
  let raw = null; try { raw = localStorage.getItem(CLOUD_SEC); } catch (e) { /* none */ }
  if (!raw) { CL.secOk = true; return; }
  if (raw === '{"os":1}') { await secretInit(); if (!secretOs()) return; try { CL.tok = JSON.parse(await secretGet(CL_OS)) || {}; CL.secOk = true; } catch (e) { /* stays unread: nothing overwrites what the store has */ } return; }
  try {
    const o = JSON.parse(raw);
    if (o.plain && typeof o.plain === 'object') CL.tok = o.plain;
    else if (o.dev) {
      const body = await devOpen(o, 'cloud');
      if (body === null) logW('cloud', 'the saved sign-ins cannot be read with the key of this device: connect again');
      CL.tok = body === null ? {} : JSON.parse(body) || {};
    } else CL.tok = JSON.parse(await vOpen(o, 'cred'));
    CL.secOk = true;
  } catch (e) { /* stays unread: the stored tokens are not overwritten */ }
}
let clSecBusy = Promise.resolve(), clSecGen = 0; // the generation says whether a write still waiting in the queue is the latest word
const cloudDrain = () => clSecBusy; // (a test, or a caller that must know the sealed write has landed)
// the one writer, called from saveSyncCfg() so every vault change that re-seals the sync logins re-seals these as well
function cloudSave() {
  if (!CL.cfg || Vault.locked) return;
  try {
    localStorage.setItem(CLOUD_KEY, JSON.stringify(CL.cfg));
    if (!CL.secOk) return; // sealed tokens not read back yet: never overwrite them
    const gen = ++clSecGen;
    const body = JSON.stringify(CL.tok), any = Object.keys(CL.tok).length > 0;
    if (!any) { localStorage.removeItem(CLOUD_SEC); return; }
    clSecBusy = clSecBusy.then(() => clSecWrite(body, gen)).catch(() => { /* the previous entry is still right */ });
  } catch (e) { /* storage full: the next save tries again */ }
}
// Never as readable text: sealed with the passphrase where device encryption is on; in the OS store where there is one; otherwise sealed with the key of this device.
// A newer save or a sign-out made while this one was waiting has the last word (stale()).
let clWarned = false;
async function clSecWrite(body, gen) {
  const stale = () => gen !== clSecGen, store = v => localStorage.setItem(CLOUD_SEC, typeof v === 'string' ? v : JSON.stringify(v));
  if (stale()) return;
  const os = typeof secretOs === 'function' && secretOs();
  if (vaultLocalOn()) { const env = await vSeal(body, 'cred'); if (stale()) return; store(env); if (os) await secretDrop(CL_OS); return; }
  // Tokens that were never in the OS store are written here first (sealed), so that a store that does not answer does not lose a new sign-in. Once the store
  // holds them (and reads back identical) the entry becomes a marker, and from then on a store that does not answer leaves the previous entry as it is.
  let kept = false;
  if (!os || !clOsMarked()) {
    try { const env = await devSeal(body, 'cloud'); if (stale() || vaultLocalOn()) return; store(env); kept = true; } catch (e) { logW('cloud', 'this device could not seal the sign-in for storage', { err: e }); }
  }
  if (os) { if (!stale() && await secretPut(CL_OS, body) && !stale()) store('{"os":1}'); return; }
  if (!kept && !stale() && !clWarned) { clWarned = true; if (typeof toast === 'function') toast('This device cannot store the sign-in safely, so it is only remembered until OpenTick is closed.'); }
}
const clWipeAll = () => { clSecGen++; CL.tok = {}; CL.fresh = {}; CL.cfg = null; if (typeof secretDrop === 'function') secretDrop(CL_OS); try { localStorage.removeItem(CLOUD_KEY); localStorage.removeItem(CLOUD_SEC); localStorage.removeItem(CLOUD_PEND); } catch (e) { /* none */ } };
clCfgLoad(); clSecLoadPlain();
// At startup: read an entry sealed with the key of this device, and seal the readable one that 0.12.0 and earlier left on the web and on Android.
const clBoot = (async () => { if (clEntry().dev) await cloudSecretsLoad(); else if (clEntry().plain) cloudSave(); })().catch(() => { /* stays as it is; tried again when needed */ });
// whoever needs the tokens waits here: for the read made at startup, and once more if that one failed
async function clReady() { await clBoot; if (!CL.secOk && clEntry().dev) await cloudSecretsLoad(); }

/* ---------- what each platform can do ---------- */
const clClientId = id => (clCfg(id).cid || ((typeof OTMETA !== 'undefined' && OTMETA.oauth) || {})[id] || (CL_P[id] && CL_P[id].shareWith ? clClientId(CL_P[id].shareWith) : ''));
const clSecret = id => (CL.tok[id] && CL.tok[id].secret) || (CL_P[id] && CL_P[id].shareWith && CL.tok[CL_P[id].shareWith] && CL.tok[CL_P[id].shareWith].secret) || '';
function clRedirect(id) {
  const P = CL_P[id], T = TAURI(), L = typeof location !== 'undefined' ? location : null;
  if (!T && L && /^https?:$/.test(L.protocol)) return L.origin + L.pathname; // the page itself: it finishes the sign-in when the service sends the browser back
  if (T && P.scheme) return 'opentick://oauth/' + id; // the app's own link scheme (registered on this computer while an account is connected)
  return '';
}
function clSupport(id) {
  const P = CL_P[id];
  if (typeof crypto === 'undefined' || !crypto.subtle || (typeof isSecureContext !== 'undefined' && isSecureContext === false)) return { ok: false, why: 'Signing in needs https or the OpenTick app.' };
  if (!clRedirect(id)) return { ok: false, why: TAURI() ? `${P.service} only lets a website sign in this way, so ${P.label} works in the web version of OpenTick. In the app, choose Dropbox or OneDrive, or a folder.` : 'Signing in needs the OpenTick app, or OpenTick opened from a web address (https), not from a file on disk.' };
  if (!clClientId(id)) return { ok: false, setup: true, why: P.cal ? `Calendar sign-in uses the ${P.service} app registration from Backups (${CL_P[P.shareWith].label}). This build has none: register your own (docs/CLOUD-BACKUPS.md), paste its client ID under Backups → ${CL_P[P.shareWith].label} → “Use your own app registration”, and switch the Calendar API / Calendars permission on for it.` : `This build of OpenTick has no ${P.service} app registered. You can register your own (free) and paste its client ID below; docs/CLOUD-BACKUPS.md shows how.` };
  return { ok: true };
}
// whether the system should send opentick:// links to this app (desktop: the scheme is only registered while it is needed)
function clSchemeWanted() { try { if (Object.keys(CL_P).some(id => clCfg(id).on)) return true; const p = JSON.parse(localStorage.getItem(CLOUD_PEND) || 'null'); return !!(p && Date.now() - p.at < 600000); } catch (e) { return false; } }

/* ---------- OAuth 2.0 with PKCE ---------- */
const clB64u = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const clRand = n => clB64u(crypto.getRandomValues(new Uint8Array(n)));
async function clForm(url, body) { // a token call (form-encoded)
  const r = await httpx('POST', url, { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, new URLSearchParams(body).toString());
  let j = null; try { j = await r.json(); } catch (e) { /* not JSON */ }
  if (!r.ok) throw Object.assign(clErr(j && /invalid_grant|invalid_client|unauthorized/.test(j.error || '') ? 'auth' : 'io', `${(j && (j.error_description || j.error)) || 'The sign-in was refused'} (${r.status})`), { oauth: j && j.error });
  return j || {};
}
// only a short standard OAuth error code (invalid_grant …) may reach the log; anything else becomes 'other'
const clCode = c => typeof c === 'string' && /^[a-z_]{3,40}$/.test(c) ? c : 'other';
// begin: remember the secrets of this attempt, return the address to open in the browser
async function oaStart(id, o) {
  const P = CL_P[id], s = clSupport(id); if (!s.ok) throw clErr('cfg', s.why);
  const verifier = clRand(48), state = clRand(24), challenge = clB64u(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))), redirect = clRedirect(id);
  try { localStorage.setItem(CLOUD_PEND, JSON.stringify({ id, verifier, state, redirect, at: Date.now(), extra: !!(o && o.extra), cal: (o && o.cal) || undefined, scope: (o && o.scope) || undefined })); } catch (e) { throw clErr('io', 'Could not start the sign-in: storage is full.'); }
  logI('cloud', 'sign-in started', { provider: id }); // never the verifier, state or address
  const u = new URL(P.auth); const q = { client_id: clClientId(id), response_type: 'code', redirect_uri: redirect, scope: (o && o.scope) || P.scope, state, code_challenge: challenge, code_challenge_method: 'S256', ...P.authExtra };
  for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v);
  return { url: u.toString(), state, challenge };
}
// finish: the browser came back with ?code=…&state=… (or ?error=…)
async function oaFinish(params) {
  let p = null; try { p = JSON.parse(localStorage.getItem(CLOUD_PEND) || 'null'); } catch (e) { /* none */ }
  if (!p || !p.state || params.state !== p.state) { logW('cloud', 'a sign-in link was ignored (this app did not start it)'); return { ok: false, ignored: true }; } // not ours (or a forged link): ignored, nothing is stored
  try { localStorage.removeItem(CLOUD_PEND); } catch (e) { /* none */ }
  if (Date.now() - p.at > 600000) { logW('cloud', 'sign-in failed: it took too long', { provider: p.id }); return { ok: false, id: p.id, error: 'The sign-in took too long. Start again.' }; }
  if (params.error) { logW('cloud', 'sign-in failed: the service returned an error', { provider: p.id, reason: params.error === 'access_denied' ? 'access_denied' : clCode(params.error) }); return { ok: false, id: p.id, error: params.error === 'access_denied' ? 'You did not allow access.' : String(params.error_description || params.error).slice(0, 200) }; }
  if (!params.code) { logW('cloud', 'sign-in failed: no code came back', { provider: p.id }); return { ok: false, id: p.id, error: 'The service did not send a code.' }; }
  const P = CL_P[p.id]; if (!P) return { ok: false, ignored: true };
  await clReady(); // an entry nothing can ever read is already treated as empty; one that cannot be read just now is never overwritten
  const body = { grant_type: 'authorization_code', code: params.code, redirect_uri: p.redirect, client_id: clClientId(p.id), code_verifier: p.verifier };
  if (P.secret && clSecret(p.id)) body.client_secret = clSecret(p.id);
  try {
    const j = await clForm(P.token, body); if (!j.access_token) throw clErr('auth', 'No access token came back.');
    const old = CL.tok[p.id] || {};
    CL.tok[p.id] = { access: String(j.access_token), refresh: String(j.refresh_token || ''), exp: Date.now() + Math.max(60, +j.expires_in || 3600) * 1000, ...(old.secret ? { secret: old.secret } : {}), ...(p.scope ? { scope: p.scope } : {}) };
    CL.cfg[p.id] = { ...clCfg(p.id), on: true, acct: '', folder: '' }; if (!CL.secOk) CL.fresh[p.id] = CL.tok[p.id]; cloudSave();
    logI('cloud', 'signed in', { provider: p.id });
    return { ok: true, id: p.id, extra: !!p.extra, cal: p.cal };
  } catch (e) { logW('cloud', 'sign-in failed: the token call was refused', { provider: p.id, kind: (e && e.bk) || 'error', reason: clCode(e && e.oauth) }); return { ok: false, id: p.id, error: String((e && e.message) || e).slice(0, 220) }; }
}
// a link that came back to the app: opentick://oauth/<provider>?code=…&state=…
function oaHandleUrl(raw) {
  let u; try { u = new URL(String(raw)); } catch (e) { return false; }
  if (u.protocol !== 'opentick:' || u.host !== 'oauth') return false;
  const q = u.searchParams; oaDone(oaFinish({ state: q.get('state') || '', code: q.get('code') || '', error: q.get('error') || '', error_description: q.get('error_description') || '' }));
  return true;
}
// the browser came back to the page itself
function oaResumeWeb() {
  if (typeof location === 'undefined' || !/^https?:$/.test(location.protocol)) return false;
  let pend = null; try { pend = localStorage.getItem(CLOUD_PEND); } catch (e) { /* none */ } if (!pend) return false; // only a sign-in this app started
  const q = new URLSearchParams(location.search); if (!q.get('state') || !(q.get('code') || q.get('error'))) return false;
  const params = { state: q.get('state'), code: q.get('code') || '', error: q.get('error') || '', error_description: q.get('error_description') || '' };
  try { history.replaceState(null, '', location.pathname + location.hash); } catch (e) { /* cannot clean the address */ } // the code is single-use, but it should not stay in the history
  oaDone(oaFinish(params)); return true;
}
async function oaDone(pr) {
  const r = await pr; if (r.ignored) return r;
  if (CL_P[r.id] && CL_P[r.id].cal) { if (typeof ciSignedIn === 'function') await ciSignedIn(r); return r; } // (a calendar, not a backup place)
  if (r.ok && r.extra && typeof planAdopt === 'function') { const t = await planAdopt(r.id); if (typeof toast === 'function') toast(t); if (typeof bridgeNative === 'function') bridgeNative(); } // an extra place of the 3-2-1 plan: the main place is left as it is
  else if (r.ok) { if (typeof toast === 'function') toast(`Connected to ${CL_P[r.id].label}. Making the first backup…`); bkPut({ dest: r.id, on: true, next: 0, err: '', errKind: '', fails: 0 }); if (typeof bridgeNative === 'function') bridgeNative(); const b = await backupRun({ manual: true }); if (typeof toast === 'function') toast(b.ok ? 'Backup saved' : 'Backup failed: ' + String(b.error || '').slice(0, 100)); }
  else if (typeof toast === 'function') toast('Sign-in failed: ' + r.error);
  bkPaint(); return r;
}
// the access token, refreshed when it is about to run out (one refresh at a time)
async function clToken(id) {
  await clReady();
  const P = CL_P[id], t = CL.tok[id]; if (!t || !t.access) throw clErr('auth', `Not connected to ${P.label}. Press Connect.`);
  if (t.exp - Date.now() > 60000) return t.access;
  if (!t.refresh) throw clErr('auth', `The ${P.label} sign-in ran out. Press Reconnect.`);
  if (!CL.refreshing[id]) CL.refreshing[id] = (async () => {
    try {
      const body = { grant_type: 'refresh_token', refresh_token: t.refresh, client_id: clClientId(id) }; if (P.secret && clSecret(id)) body.client_secret = clSecret(id);
      const j = await clForm(P.token, body);
      CL.tok[id] = { ...CL.tok[id], access: String(j.access_token), exp: Date.now() + Math.max(60, +j.expires_in || 3600) * 1000, ...(j.refresh_token ? { refresh: String(j.refresh_token) } : {}) }; cloudSave();
      logD('cloud', 'sign-in renewed', { provider: id });
    } catch (e) { logW('cloud', 'the sign-in could not be renewed', { provider: id, kind: (e && e.bk) || 'error', reason: clCode(e && e.oauth) }); if (e && e.bk === 'auth') throw clErr('auth', `${P.label} no longer accepts this sign-in (it was revoked or expired). Press Reconnect. Your backups there are untouched.`); throw e; }
    finally { delete CL.refreshing[id]; }
  })();
  await CL.refreshing[id]; return CL.tok[id].access;
}
const clNiceHttp = (P, r, j) => {
  const t = JSON.stringify(j || {});
  if (r.status === 401) return clErr('auth', `${P.label} rejected the sign-in. Press Reconnect.`);
  if (r.status === 507 || /storageQuotaExceeded|quotaLimitReached|insufficient_space|quota/i.test(t)) return clErr('io', `${P.label} is out of space. Free some space or choose another place. Nothing was uploaded.`);
  if (r.status === 429) return clErr('io', `${P.label} says too many requests. OpenTick will try again later.`);
  return clErr('io', `${P.label} refused the request (${r.status}).`);
};
// one authorised call; a 401 gets one refresh and one retry
async function clCall(id, method, url, headers = {}, body, want = 'json') {
  for (let attempt = 0; attempt < 2; attempt++) {
    const tok = await clToken(id), r = await httpx(method, url, { Authorization: 'Bearer ' + tok, ...headers }, body);
    if (r.status === 401 && attempt === 0) { CL.tok[id] = { ...CL.tok[id], exp: 0 }; logD('cloud', 'the service said 401; renewing the sign-in and trying once more', { provider: id }); continue; }
    if (!r.ok) { logW('cloud', 'the service refused a request', { provider: id, status: r.status, method }); let j = null; try { j = await r.json(); } catch (e) { /* none */ } throw clNiceHttp(CL_P[id], r, j); }
    return want === 'text' ? r.text() : want === 'none' ? null : r.status === 204 ? {} : r.json();
  }
  throw clErr('auth', `${CL_P[id].label} rejected the sign-in. Press Reconnect.`);
}

/* ---------- the three services ---------- */
const clQ = s => encodeURIComponent(s);
const CL_API = {
  async gdrive() {
    const P = CL_P.gdrive, A = P.api;
    const folder = async () => {
      const c = clCfg('gdrive'); if (c.folder) return c.folder;
      const f = await clCall('gdrive', 'GET', `${A}/drive/v3/files?q=${clQ("name='OpenTick backups' and mimeType='application/vnd.google-apps.folder' and trashed=false")}&fields=files(id)&spaces=drive`);
      let id = f.files && f.files[0] && f.files[0].id;
      if (!id) id = (await clCall('gdrive', 'POST', `${A}/drive/v3/files?fields=id`, { 'Content-Type': 'application/json' }, JSON.stringify({ name: 'OpenTick backups', mimeType: 'application/vnd.google-apps.folder' }))).id;
      CL.cfg.gdrive.folder = id; cloudSave(); return id;
    };
    return {
      async list() { const f = await folder(), out = []; let pg = ''; for (let i = 0; i < 20; i++) { const j = await clCall('gdrive', 'GET', `${A}/drive/v3/files?q=${clQ(`'${f}' in parents and trashed=false`)}&fields=nextPageToken,files(id,name,size)&pageSize=1000${pg ? '&pageToken=' + clQ(pg) : ''}`); for (const x of j.files || []) out.push({ name: x.name, id: x.id, size: +x.size || 0 }); pg = j.nextPageToken; if (!pg) break; } return out; },
      async put(name, text) {
        const f = await folder(), bytes = bkBytes(text), b = 'ot' + clRand(12), meta = JSON.stringify({ name, parents: [f], mimeType: 'application/json' });
        const body = `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${b}\r\nContent-Type: application/json\r\n\r\n${text}\r\n--${b}--`;
        const j = await clCall('gdrive', 'POST', `${A}/upload/drive/v3/files?uploadType=multipart&fields=id,size`, { 'Content-Type': `multipart/related; boundary=${b}` }, body);
        if (+j.size !== bytes.length) { try { await clCall('gdrive', 'DELETE', `${A}/drive/v3/files/${j.id}`, {}, undefined, 'none'); } catch (e) { /* later */ } throw bkErr('io', 'The file Google Drive stored was not the size expected. Nothing was kept.'); }
        return { size: bytes.length };
      },
      get: it => clCall('gdrive', 'GET', `${A}/drive/v3/files/${it.id}?alt=media`, {}, undefined, 'text'),
      del: it => clCall('gdrive', 'DELETE', `${A}/drive/v3/files/${it.id}`, {}, undefined, 'none'),
    };
  },
  async onedrive() {
    const P = CL_P.onedrive, A = P.api + '/me/drive', root = A + '/special/approot';
    return {
      async list() { const out = []; let url = `${root}/children?$select=id,name,size&$top=200`; for (let i = 0; i < 20 && url; i++) { const j = await clCall('onedrive', 'GET', url); for (const x of j.value || []) if (x.name) out.push({ name: x.name, id: x.id, size: +x.size || 0 }); url = j['@odata.nextLink'] || ''; } return out; },
      async put(name, text) {
        const bytes = bkBytes(text); let j;
        if (bytes.length <= 3.5 * 1048576) j = await clCall('onedrive', 'PUT', `${root}:/${clQ(name)}:/content?@microsoft.graph.conflictBehavior=fail`, { 'Content-Type': 'application/json' }, bytes);
        else { // an upload session: the file appears only when the last (here: the only) fragment has arrived
          const s = await clCall('onedrive', 'POST', `${root}:/${clQ(name)}:/createUploadSession`, { 'Content-Type': 'application/json' }, JSON.stringify({ item: { '@microsoft.graph.conflictBehavior': 'fail' } }));
          const r = await httpx('PUT', s.uploadUrl, { 'Content-Length': String(bytes.length), 'Content-Range': `bytes 0-${bytes.length - 1}/${bytes.length}` }, bytes); if (!r.ok) throw clNiceHttp(P, r, null); j = await r.json();
        }
        if (+j.size !== bytes.length) { try { await clCall('onedrive', 'DELETE', `${A}/items/${j.id}`, {}, undefined, 'none'); } catch (e) { /* later */ } throw bkErr('io', 'The file OneDrive stored was not the size expected. Nothing was kept.'); }
        return { size: bytes.length };
      },
      get: it => clCall('onedrive', 'GET', `${A}/items/${it.id}/content`, {}, undefined, 'text'),
      del: it => clCall('onedrive', 'DELETE', `${A}/items/${it.id}`, {}, undefined, 'none'),
    };
  },
  async dropbox() {
    const P = CL_P.dropbox, A = P.api, C = P.content, arg = o => JSON.stringify(o).replace(/[\u007f-￿]/g, c => '\\u' + ('0000' + c.charCodeAt(0).toString(16)).slice(-4));
    return {
      async list() { const out = []; let j = await clCall('dropbox', 'POST', `${A}/2/files/list_folder`, { 'Content-Type': 'application/json' }, JSON.stringify({ path: '', limit: 2000 })); for (let i = 0; i < 20; i++) { for (const x of j.entries || []) if (x['.tag'] === 'file') out.push({ name: x.name, id: x.path_lower || '/' + x.name, size: +x.size || 0 }); if (!j.has_more) break; j = await clCall('dropbox', 'POST', `${A}/2/files/list_folder/continue`, { 'Content-Type': 'application/json' }, JSON.stringify({ cursor: j.cursor })); } return out; },
      async put(name, text) {
        const bytes = bkBytes(text), j = await clCall('dropbox', 'POST', `${C}/2/files/upload`, { 'Content-Type': 'application/octet-stream', 'Dropbox-API-Arg': arg({ path: '/' + name, mode: 'add', autorename: false, mute: true }) }, bytes);
        if (+j.size !== bytes.length) { try { await clCall('dropbox', 'POST', `${A}/2/files/delete_v2`, { 'Content-Type': 'application/json' }, JSON.stringify({ path: '/' + name })); } catch (e) { /* later */ } throw bkErr('io', 'The file Dropbox stored was not the size expected. Nothing was kept.'); }
        return { size: bytes.length };
      },
      get: it => clCall('dropbox', 'POST', `${C}/2/files/download`, { 'Dropbox-API-Arg': arg({ path: it.id }) }, undefined, 'text'),
      del: it => clCall('dropbox', 'POST', `${A}/2/files/delete_v2`, { 'Content-Type': 'application/json' }, JSON.stringify({ path: it.id }), 'none'),
    };
  },
};

/* ---------- the destinations the engine uses ---------- */
function clProvider(id) {
  const P = CL_P[id];
  return {
    label: P.label, cloud: true, needsEncryption: true,
    support: () => clSupport(id),
    where() { const c = clCfg(id); return c.acct || (CL.tok[id] ? P.label : ''); },
    connected() { return !!(CL.tok[id] && (CL.tok[id].access || CL.tok[id].refresh)) || (!CL.secOk && clCfg(id).on); }, // sealed tokens not read yet (locked) still count as connected
    async pick(_i, o) { // Connect: opens the sign-in in the browser; the result comes back through oaFinish
      const s = clSupport(id); if (!s.ok) throw clErr('cfg', s.why);
      const { url } = await oaStart(id, o), T = TAURI();
      if (T && T.core && T.core.invoke && typeof desktopApp === 'function' && desktopApp()) { try { await T.core.invoke('link_scheme', { on: true }); } catch (e) { /* an older shell: the link may not come back */ } }
      if (!T && typeof location !== 'undefined') { await cloudDrain(); location.assign(url); return 'pending'; } // the page leaves (once a client secret just typed is stored) and comes back; oaResumeWeb finishes
      openExternal(url); return 'pending';
    },
    async ready() { await clReady(); if (!CL.secOk) throw clErr('locked', 'The sign-in for this account is stored encrypted. Unlock encryption to back up.'); if (!this.connected()) throw clErr('nodir', `Not connected to ${P.label}. Press Connect.`); return true; },
    async put(name, text) { await this.ready(); return (await CL_API[id]()).put(name, text); },
    async list() { await this.ready(); return (await CL_API[id]()).list(); },
    async get(it) { await this.ready(); return (await CL_API[id]()).get(it); },
    async del(it) { await this.ready(); return (await CL_API[id]()).del(it); },
    async forget() { // Disconnect: revoke where the service allows it, always delete the tokens here
      await clReady();
      const t = CL.tok[id]; delete CL.tok[id]; delete CL.fresh[id]; CL.cfg[id] = { ...clCfg(id), on: false, acct: '', folder: '' }; cloudSave();
      if (t && P.revoke) { try { await (id === 'gdrive' ? httpx('POST', `${P.revoke}?token=${clQ(t.refresh || t.access)}`, { 'Content-Type': 'application/x-www-form-urlencoded' }, '') : httpx('POST', P.revoke, { Authorization: 'Bearer ' + t.access }, undefined)); } catch (e) { logW('cloud', 'could not tell the service to revoke the sign-in (offline?); it was deleted here', { provider: id }); /* the tokens are gone here; they can be revoked in the account's security page */ } }
      logI('cloud', 'disconnected', { provider: id });
      if (typeof bridgeNative === 'function') bridgeNative();
    },
    settingsHtml(c) {
      const s = clSupport(id), conn = this.connected(), cc = clCfg(id), sealed = vaultScope('backup');
      return `<div class="bk-cloud"><div class="mrow tight"><span class="hint">${conn ? `Connected to <b>${esc(P.label)}</b>${cc.acct ? ' as ' + esc(cc.acct) : ''}` : `Not connected to ${esc(P.label)}.`}</span>`
        + (conn ? `<button class="btn sm" data-m="bk-connect">Reconnect</button><button class="btn sm" data-m="bk-disconnect">Disconnect</button>` : `<button class="btn sm pri" data-m="bk-connect"${s.ok ? '' : ' disabled'}>Connect to ${esc(P.label)}…</button>`) + '</div>'
        + (s.ok ? '' : `<p class="hint">${esc(s.why)}</p>`)
        + `<p class="hint">Backups go to ${esc(P.where)}. Signing in happens in your own browser; OpenTick never sees your password.</p>`
        + (sealed ? '<p class="hint">Each backup is <b>encrypted on this device</b> before it is uploaded: ' + esc(P.service) + ' stores a file it cannot read.</p>'
          : `<p class="bk-err" role="alert">Encryption for Backups is off, so a backup would be readable by ${esc(P.service)}. Turn on <b>Encryption</b> (Data &amp; sync) first, or:</p><label class="chkl"><input type="checkbox" data-cl="plainok"${c.plainOk ? ' checked' : ''}> Upload unencrypted backups to ${esc(P.label)}</label>`)
        + `<details class="bk-limits"><summary>Use your own app registration</summary><p class="hint">A client ID is a public name, not a secret. Register a free ${esc(P.service)} app (see docs/CLOUD-BACKUPS.md) and paste its ID here. It stays on this device.</p>`
        + `<div class="mrow"><label>Client ID<input type="text" data-cl="cid" value="${esc(cc.cid || '')}" placeholder="${esc(((typeof OTMETA !== 'undefined' && OTMETA.oauth) || {})[id] ? 'Using the one built into this app' : 'not set')}" autocomplete="off" spellcheck="false"></label></div>`
        + (P.secret ? `<div class="mrow"><label>Client secret<input type="password" data-cl="secret" value="" placeholder="${CL.tok[id] && CL.tok[id].secret ? 'saved on this device' : 'not set'}" autocomplete="off" spellcheck="false"></label></div><p class="hint">Google asks for this on the sign-in call even though it calls it non-confidential. It is kept sealed with your tokens and never sent anywhere but Google.</p>` : '')
        + '</details></div>';
    },
  };
}
for (const id of Object.keys(CL_P)) if (!CL_P[id].cal) BK_DEST[id] = clProvider(id);

/* ---------- the settings controls ---------- */
function cloudChange(el, m) {
  const k = el.dataset.cl, c = bkLocal(), id = bkEditing(), P = BK_DEST[id]; if (!P || !CL_P[id]) return true;
  if (k === 'plainok') { bkPut({ plainOk: el.checked }); bkPaint(); return true; }
  if (k === 'cid') { const v = String(el.value || '').trim(); if (v && !/^[\w.~:@/-]{6,200}$/.test(v)) { toast('That does not look like a client ID'); return true; } CL.cfg[id] = { ...clCfg(id), cid: v }; cloudSave(); bkPaint(); return true; }
  if (k === 'secret') { const v = String(el.value || '').trim(); if (v) { CL.tok[id] = { ...(CL.tok[id] || {}), secret: v }; } else if (CL.tok[id]) { const { secret, ...rest } = CL.tok[id]; CL.tok[id] = rest; if (!Object.keys(rest).length) delete CL.tok[id]; } cloudSave(); bkPaint(); toast(v ? 'Saved on this device' : 'Removed'); return true; }
  return true;
}
function cloudAct(a, b, m) {
  const id = bkEditing(), P = BK_DEST[id]; if (!P || !CL_P[id]) return false;
  if (a === 'bk-connect') { bkConnect(P, id); return true; }
  if (a === 'bk-disconnect') { (async () => { if (await askConfirm(`Disconnect ${CL_P[id].label}? OpenTick stops backing up there and forgets the sign-in. The backups already in ${CL_P[id].label} stay where they are.` + (CL_P[id].revoke ? '' : ` ${CL_P[id].service} gives apps no way to cancel their own access, so OpenTick can only forget it here. To cancel it for good, remove OpenTick under the apps that can use your ${CL_P[id].service} account (in your ${CL_P[id].service} account settings).`), 'Disconnect')) await cloudDisconnect(id); })(); return true; }
  return false;
}
async function cloudDisconnect(id) { await BK_DEST[id].forget(); if (typeof planRemove === 'function') planRemove(id); if (bkLocal().dest === id) bkPut({ on: false, dest: 'none', last: 0, next: 0, err: '', errKind: '', fp: '' }); bkPaint(); if (typeof toast === 'function') toast('Disconnected'); }
// the page itself may be the place a sign-in comes back to
if (typeof setTimeout === 'function') setTimeout(() => { try { if (!(typeof WIDGET !== 'undefined' && WIDGET)) oaResumeWeb(); } catch (e) { /* no sign-in to finish */ } }, 700);
