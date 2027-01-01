/* OpenTick sync.
   One JSON file (opentick.json) lives on the provider. Each sync = download it, MERGE it with local data
   (see mergeData in core.js: last-writer-wins per record + tombstones), then upload the result if it differs.
   Uploads are conditional (If-Match / If-None-Match), so if another device wrote in between we just re-merge.
   A provider is { label, read(cfg, rev), write(cfg, text, rev, isNew) }, so adding S3, Dropbox etc. means adding one object.
     read  → { status: 'ok'|'nochange'|'missing', text?, rev? }
     write → { rev } or { conflict: true }
   Device-local and never synced: the device's own settings (layout, services, bridge, update checks, e-ink and watch layouts, sounds, view state: PREF_SYNC in core.js is the allow-list
   of the preferences that DO sync), the History list, which reminders have fired here, and the credentials below. */
const SYNC_KEY = 'opentick.sync.v1', SYNC_FILE = 'opentick.json', SYNC_V = 9; // the newest schema this app reads. What it WRITES is syncSchemaFor(snapshot): 9 only when the data holds something a 0.10.0 app would lose or flatten (reference fields, slot bindings, links to custom sections), otherwise 8 — so an older app on the same account keeps working until the person actually uses the new things, and refuses (instead of damaging anything) afterwards. 9: adds record references and pack slots; 8: adds installed packs, pack permissions, pack activity, pack reminders and keyboard shortcuts; 7: adds contacts, custom sections and their entries (and task.contactIds, note.contactIds, teacher.contactId); 6: adds countdowns, saved time zones and boards (and task.kb, task.tz); 5: adds templates, repeat end dates and exceptions; 2: adds tag colours + timetable slots; 3: adds notes; 4: encrypted files + classes in the planner (older apps refuse the file instead of silently dropping or exposing anything)
const syncErr = msg => Object.assign(new Error(msg), { sync: true });

/* ---------- config (kept out of S so credentials never end up in backups or on the server) ---------- */
const syncDefaults = () => ({ provider: '', auto: true, device: uid(), rev: null, fp: null, last: 0, webdav: { url: '', folder: 'OpenTick', user: '', pass: '' }, file: { path: '', name: '' }, git: { base: 'https://api.github.com', repo: '', path: 'opentick.json', branch: '', token: '' }, s3: { endpoint: '', region: 'us-east-1', bucket: '', key: 'opentick.json', access: '', secret: '' } });
const SYNC_SEC = SYNC_KEY + '.sec';
let SYNC_SEC_OK = true; // false while the (encrypted) logins have not been read back yet: nothing may overwrite them
function loadSyncCfg() {
  try { SYNC_SEC_OK = !localStorage.getItem(SYNC_SEC); } catch (e) { SYNC_SEC_OK = true; }
  try {
    const c = JSON.parse(localStorage.getItem(SYNC_KEY)), d = syncDefaults();
    if (c && typeof c === 'object') return { ...d, ...c, webdav: { ...d.webdav, ...c.webdav }, file: { ...d.file, ...c.file }, git: { ...d.git, ...c.git }, s3: { ...d.s3, ...c.s3 } };
  } catch (e) { /* fall through */ }
  return syncDefaults();
}
/* The logins (WebDAV password, Git token, S3 secret) are the one secret in here. They are not written into the settings entry: they go into their own entry, protected by the
   rule in secret.js (the device passphrase, else the OS store, else this device's key), and are read back at start and at unlock. Only where nothing on the device can protect
   them (a page opened over plain http from another machine) do they stay in the settings entry as before, or syncing could not start by itself. */
const syncSecrets = c => ({ webdav: { pass: c.webdav.pass }, git: { token: c.git.token }, s3: { secret: c.s3.secret } });
const syncAny = c => !!(c.webdav.pass || c.git.token || c.s3.secret);
const SYNC_OS = 'opentick.sync.logins', syncOsMarked = () => { try { return localStorage.getItem(SYNC_SEC) === '{"os":1}'; } catch (e) { return false; } };
const syncBlank = c => ({ ...c, webdav: { ...c.webdav, pass: '' }, git: { ...c.git, token: '' }, s3: { ...c.s3, secret: '' } });
// the settings entry with its logins taken out. Done only once their protected copy is written: until then, what an earlier version left there stays.
function syncStrip() { try { const o = JSON.parse(localStorage.getItem(SYNC_KEY)); if (o && typeof o === 'object') localStorage.setItem(SYNC_KEY, JSON.stringify(syncBlank(o))); } catch (e) { /* the next save tries again */ } }
const SYNC_LOGINS = [['webdav', 'pass'], ['git', 'token'], ['s3', 'secret']]; // where the three logins sit in the settings
// The settings with blank logins, except any the stored entry already holds readable: those stay where they are until a sealed copy exists, so a failed or interrupted seal loses nothing.
function syncStillReadable() {
  const out = syncBlank(Sync.cfg);
  try { const o = JSON.parse(localStorage.getItem(SYNC_KEY)); for (const [box, field] of SYNC_LOGINS) out[box][field] = (o[box] || {})[field] || ''; } catch (e) { /* none */ }
  return out;
}
let secBusy = Promise.resolve(), secGen = 0, secKnown = null; // the logins as last read from, written to, or reported as missing from protected storage
const syncSecretsDrain = () => secBusy;
const syncVaultSealed = () => { try { return !!JSON.parse(localStorage.getItem(SYNC_SEC)).vid; } catch (e) { return false; } };
function syncSecretsStore() {
  const text = JSON.stringify(syncSecrets(Sync.cfg)), any = syncAny(Sync.cfg), gen = ++secGen, stale = () => gen !== secGen; // stale: newer logins are queued behind these
  secBusy = secBusy.then(async () => {
    try {
      if (stale()) return;
      if (!any) { if (syncOsMarked()) await secretDrop(SYNC_OS); if (stale()) return; localStorage.removeItem(SYNC_SEC); syncStrip(); return; }
      const sealed = await loginSeal(SYNC_OS, text, 'login:sync');
      if (stale()) return;
      // It could not be protected just now: what is stored stays. (Except while encryption is being turned off: the entry sealed with the passphrase is about to become
      // unreadable, so it is written back readable, as turning encryption off says, and sealed at the next save.)
      if (sealed === null && !syncVaultSealed()) { if (text !== secKnown) { secKnown = text; toast('The sync login could not be stored safely just now, so it is kept only until OpenTick is closed.'); } return; }
      if (!sealed) { localStorage.removeItem(SYNC_SEC); localStorage.setItem(SYNC_KEY, JSON.stringify(Sync.cfg)); return; }
      localStorage.setItem(SYNC_SEC, sealed); secKnown = text; syncStrip(); if (sealed !== '{"os":1}') await secretDrop(SYNC_OS);
    } catch (e) { /* what is stored is still right */ }
  });
}
async function syncSecretsLoad() {
  await secBusy; if (SYNC_SEC_OK) return; // nothing is waiting to be read: what is in memory may be newer
  let raw = null; try { raw = localStorage.getItem(SYNC_SEC); } catch (e) { /* none */ }
  if (!raw) { SYNC_SEC_OK = true; return; }
  try {
    const text = await loginOpen(SYNC_OS, JSON.parse(raw), 'login:sync'), c = Sync.cfg;
    if (SYNC_SEC_OK) return; // another caller read it while this one waited
    if (text != null) { secKnown = text; const b = JSON.parse(text); c.webdav.pass = (b.webdav || {}).pass || ''; c.git.token = (b.git || {}).token || ''; c.s3.secret = (b.s3 || {}).secret || ''; }
    SYNC_SEC_OK = true; // (null: the key it was sealed with is gone, so nothing can ever read it and a new login may take its place)
  } catch (e) { /* stays locked: the logins are kept as they are */ }
}
const syncReady = async () => { if (!SYNC_SEC_OK) await syncSecretsLoad(); };
function syncSecretsWipe() { const c = Sync.cfg; if (c && vaultOn()) { c.webdav.pass = ''; c.git.token = ''; c.s3.secret = ''; SYNC_SEC_OK = false; } }
function syncStore() {
  if (Vault.locked) return;
  try {
    if (!loginSealable() && !secretOs()) { if (SYNC_SEC_OK) { secGen++; localStorage.setItem(SYNC_KEY, JSON.stringify(Sync.cfg)); localStorage.removeItem(SYNC_SEC); } return; }
    localStorage.setItem(SYNC_KEY, JSON.stringify(syncStillReadable()));
    if (SYNC_SEC_OK) syncSecretsStore();
  } catch (e) { /* ignore */ }
}
function saveSyncCfg() {
  if (Vault.locked) return;
  syncStore();
  if (typeof cloudSave === 'function') cloudSave(); // the cloud-backup sign-ins (cloudbk.js) are kept by their own writer, which follows every change of the encryption setting too
}
// at start: the logins are read from where they are kept, and one that an earlier version left readable is sealed (or moved into the OS store)
async function syncSecretsBoot() {
  await syncSecretsLoad();
  if (SYNC_SEC_OK && (syncAny(Sync.cfg) || syncOsMarked())) { syncStore(); await secBusy; }
}

/* ---------- transport: Tauri's HTTP plugin (no CORS) on desktop/mobile, plain fetch on the web ---------- */
async function httpx(method, url, headers, body) {
  const T = TAURI(), native = !!(T && T.http && T.http.fetch);
  try { return await (native ? T.http.fetch : fetch)(url, { method, headers, body, cache: 'no-store' }); }
  catch (e) {
    throw syncErr(native ? `Could not reach the server (${(e && e.message) || e})`
      : 'Could not reach the server: it may be offline, the URL may be wrong, or the server does not allow browser (CORS) requests. The desktop and mobile apps are not affected by CORS — see the README.');
  }
}
const b64 = s => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
const authFail = r => { if (r.status === 401 || r.status === 403) throw syncErr(`The server rejected the login (${r.status}) — check username and (app) password`); };

/* ---------- provider: WebDAV (Nextcloud, ownCloud, Synology, Apache/nginx dav, Box, …) ---------- */
const dav = {
  label: 'WebDAV',
  where(c) {
    const base = c.url.trim().replace(/\/+$/, ''), segs = c.folder.split('/').map(x => x.trim()).filter(Boolean).map(encodeURIComponent);
    return { base, segs, file: [base, ...segs, SYNC_FILE].join('/') };
  },
  auth: c => (c.user || c.pass ? { Authorization: 'Basic ' + b64(c.user + ':' + c.pass) } : {}),
  async read(c, rev) {
    const h = dav.auth(c); if (rev) h['If-None-Match'] = rev;
    const r = await httpx('GET', dav.where(c).file, h);
    if (r.status === 304) return { status: 'nochange' };
    if (r.status === 404) return { status: 'missing' };
    authFail(r);
    if (!r.ok) throw syncErr(`The server answered ${r.status} ${r.statusText || ''}`.trim());
    return { status: 'ok', text: await r.text(), rev: r.headers.get('etag') };
  },
  async write(c, text, rev, isNew) {
    const { base, segs, file } = dav.where(c), h = { ...dav.auth(c), 'Content-Type': 'application/json; charset=utf-8' };
    if (isNew) h['If-None-Match'] = '*'; else if (rev && !/^W\//.test(rev)) h['If-Match'] = rev; // weak etags can't be used with If-Match
    let r = await httpx('PUT', file, h, text);
    if (r.status === 404 || r.status === 409) { // folder missing: create each level, then retry once
      let p = base;
      for (const s of segs) { p += '/' + s; await httpx('MKCOL', p, dav.auth(c)); }
      r = await httpx('PUT', file, h, text);
    }
    if (r.status === 412) return { conflict: true };
    authFail(r);
    if (!r.ok) throw syncErr(`Upload failed: the server answered ${r.status} ${r.statusText || ''}`.trim());
    return { rev: r.headers.get('etag') };
  },
};

/* ---------- provider: a file in a folder another tool syncs (Syncthing, Dropbox, OneDrive, iCloud Drive, Nextcloud client, …) ---------- */
const idb = (mode, fn) => new Promise((res, rej) => {
  const o = indexedDB.open('opentick', 1);
  o.onupgradeneeded = () => o.result.createObjectStore('kv');
  o.onerror = () => rej(o.error);
  o.onsuccess = () => { const tx = o.result.transaction('kv', mode), r = fn(tx.objectStore('kv')); tx.oncomplete = () => res(r && r.result); tx.onerror = () => rej(tx.error); };
});
const fileSupported = () => { const T = TAURI(), mobile = /Android|iPhone|iPad/i.test(navigator.userAgent || ''); return !!(T && T.fs && T.dialog && !mobile) || (!T && !!window.showSaveFilePicker); };
async function filePerm(h) {
  const o = { mode: 'readwrite' };
  if ((await h.queryPermission(o)) === 'granted') return;
  try { if ((await h.requestPermission(o)) === 'granted') return; } catch (e) { /* needs a click */ }
  throw syncErr('Permission to use the sync file is needed — press “Sync now”.');
}
async function fileRead(c) {
  const T = TAURI();
  let txt;
  if (T && T.fs) { try { txt = await T.fs.readTextFile(c.path); } catch (e) { if (/not found|no such file|os error 2|cannot find/i.test(String(e))) return null; throw syncErr('Could not read the sync file: ' + e); } }
  else {
    const h = await idb('readonly', s => s.get('file-handle')); if (!h) throw syncErr('No sync file chosen');
    await filePerm(h);
    try { txt = await (await h.getFile()).text(); } catch (e) { if (e.name === 'NotFoundError') return null; throw e; }
  }
  return txt.trim() ? txt : null; // a freshly created, empty file counts as "no data yet"
}
const filep = {
  label: 'File or synced folder',
  async read(c, rev) {
    const txt = await fileRead(c); if (txt == null) return { status: 'missing' };
    const r = cyrb53(txt); return rev && r === rev ? { status: 'nochange' } : { status: 'ok', text: txt, rev: r };
  },
  async write(c, text, rev, isNew) {
    const cur = await fileRead(c), curRev = cur == null ? null : cyrb53(cur); // re-check right before writing
    if (isNew ? curRev !== null : rev && curRev !== rev) return { conflict: true };
    const T = TAURI();
    if (T && T.fs) await T.fs.writeTextFile(c.path, text);
    else { const h = await idb('readonly', s => s.get('file-handle')), w = await h.createWritable(); await w.write(text); await w.close(); }
    return { rev: cyrb53(text) };
  },
};
/* ---------- provider: a Git repository file (GitHub, GitHub Enterprise, Gitea, Forgejo, Codeberg) ----------
   Uses the "contents" API. The file's blob SHA is the revision, and a write that names an outdated SHA is refused, which is
   exactly the conditional write sync needs. Use a private repository that exists just for this; every sync that changes
   something is one commit. The token needs read and write access to that repository's contents. Files up to 1 MB. */
const bytesToB64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
const b64ToText = b => new TextDecoder().decode(Uint8Array.from(atob(String(b).replace(/\s/g, '')), c => c.charCodeAt(0)));
const gitp = {
  label: 'Git repository',
  url(c) {
    const base = c.base.trim().replace(/\/+$/, ''), path = c.path.split('/').map(x => x.trim()).filter(Boolean).map(encodeURIComponent).join('/');
    return `${base}/repos/${c.repo.trim().replace(/^\/+|\/+$/g, '')}/contents/${path}${c.branch.trim() ? '?ref=' + encodeURIComponent(c.branch.trim()) : ''}`;
  },
  headers: c => ({ Authorization: 'token ' + c.token.trim(), Accept: 'application/vnd.github+json' }),
  async read(c, rev) {
    const r = await httpx('GET', gitp.url(c), gitp.headers(c));
    if (r.status === 404) return { status: 'missing' }; // no file yet (a wrong repository name shows up on the first upload)
    authFail(r);
    if (!r.ok) throw syncErr(`The server answered ${r.status} ${r.statusText || ''}`.trim());
    const j = await r.json();
    if (rev && j.sha === rev) return { status: 'nochange' };
    if (!j.content && j.size > 0) throw syncErr('The sync file is larger than 1 MB, which the contents API cannot read');
    return { status: 'ok', text: b64ToText(j.content || ''), rev: j.sha };
  },
  async write(c, text, rev, isNew) {
    const body = { message: 'OpenTick sync', content: bytesToB64(new TextEncoder().encode(text)) };
    if (!isNew && rev) body.sha = rev; if (c.branch.trim()) body.branch = c.branch.trim();
    const r = await httpx('PUT', gitp.url(c).replace(/\?ref=.*$/, ''), { ...gitp.headers(c), 'Content-Type': 'application/json' }, JSON.stringify(body));
    if (r.status === 409 || r.status === 422) { const j = await r.json().catch(() => ({})); if (r.status === 409 || /sha|exist|conflict/i.test(j.message || '')) return { conflict: true }; throw syncErr('The repository refused the upload: ' + (j.message || r.status)); }
    if (r.status === 404) throw syncErr('Repository not found, or the token is not allowed to write to it');
    authFail(r);
    if (!r.ok) throw syncErr(`Upload failed: the server answered ${r.status} ${r.statusText || ''}`.trim());
    const j = await r.json(); return { rev: (j.content && j.content.sha) || null };
  },
};

/* ---------- provider: S3-compatible object storage (AWS S3, Cloudflare R2, Backblaze B2, Wasabi, MinIO, …) ----------
   Requests are signed with AWS Signature V4 in the browser (Web Crypto). The ETag is the revision and writes are
   conditional (If-Match / If-None-Match). A browser needs CORS on the bucket (allow GET, PUT, the headers
   authorization, content-type, if-match, if-none-match, x-amz-*, and expose ETag); the desktop and mobile apps do not. */
const hexOf = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const utf8 = s => (typeof s === 'string' ? new TextEncoder().encode(s) : s);
const sha256hex = async d => hexOf(await crypto.subtle.digest('SHA-256', utf8(d)));
async function hmac256(key, data) { const k = await crypto.subtle.importKey('raw', utf8(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']); return new Uint8Array(await crypto.subtle.sign('HMAC', k, utf8(data))); }
// -> request headers including Authorization (pure apart from `date`, so it can be checked against AWS's published examples)
async function sigV4({ method, url, headers = {}, payloadHash, access, secret, region, service = 's3', date = new Date() }) {
  const u = new URL(url), amz = date.toISOString().replace(/[:-]|\.\d{3}/g, ''), day = amz.slice(0, 8), h = {};
  for (const [k, v] of Object.entries(headers)) h[k.toLowerCase()] = String(v).trim().replace(/\s+/g, ' ');
  h.host = u.host; h['x-amz-date'] = amz; h['x-amz-content-sha256'] = payloadHash;
  const names = Object.keys(h).sort(), signed = names.join(';'), query = [...u.searchParams].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&');
  const canonical = [method, u.pathname, query, names.map(n => n + ':' + h[n] + '\n').join(''), signed, payloadHash].join('\n'), scope = `${day}/${region}/${service}/aws4_request`;
  const toSign = ['AWS4-HMAC-SHA256', amz, scope, await sha256hex(canonical)].join('\n');
  let k = await hmac256('AWS4' + secret, day); for (const part of [region, service, 'aws4_request']) k = await hmac256(k, part);
  const sig = hexOf(await hmac256(k, toSign)), out = { ...headers, 'x-amz-date': amz, 'x-amz-content-sha256': payloadHash, Authorization: `AWS4-HMAC-SHA256 Credential=${access}/${scope},SignedHeaders=${signed},Signature=${sig}` };
  return out;
}
const s3p = {
  label: 'S3-compatible storage',
  url: c => `${c.endpoint.trim().replace(/\/+$/, '')}/${encodeURIComponent(c.bucket.trim())}/${c.key.split('/').map(encodeURIComponent).join('/')}`,
  async call(c, method, headers, body) {
    if (!(typeof crypto !== 'undefined' && crypto.subtle)) throw syncErr('This browser context cannot sign requests (Web Crypto needs https). Use the desktop or mobile app, or open OpenTick over https.');
    const url = s3p.url(c), h = await sigV4({ method, url, headers, payloadHash: await sha256hex(body == null ? '' : body), access: c.access.trim(), secret: c.secret.trim(), region: c.region.trim() || 'us-east-1' });
    return httpx(method, url, h, body);
  },
  async read(c, rev) {
    const r = await s3p.call(c, 'GET', rev ? { 'If-None-Match': rev } : {});
    if (r.status === 304) return { status: 'nochange' };
    if (r.status === 404) return { status: 'missing' };
    authFail(r);
    if (!r.ok) throw syncErr(`The storage service answered ${r.status} ${r.statusText || ''}`.trim());
    return { status: 'ok', text: await r.text(), rev: r.headers.get('etag') };
  },
  async write(c, text, rev, isNew) {
    const cond = isNew ? { 'If-None-Match': '*' } : rev ? { 'If-Match': rev } : {};
    let r = await s3p.call(c, 'PUT', { ...cond, 'Content-Type': 'application/json' }, text);
    if (r.status === 501 && Object.keys(cond).length) r = await s3p.call(c, 'PUT', { 'Content-Type': 'application/json' }, text); // a service without conditional writes: sync still merges before it writes
    if (r.status === 412 || r.status === 409) return { conflict: true };
    authFail(r);
    if (!r.ok) throw syncErr(`Upload failed: the storage service answered ${r.status} ${r.statusText || ''}`.trim());
    return { rev: r.headers.get('etag') };
  },
};
const PROVIDERS = { webdav: dav, file: filep, git: gitp, s3: s3p };
const DAV_PRESETS = [['', 'Other WebDAV server', ''], ['nextcloud', 'Nextcloud / ownCloud', 'https://YOUR-SERVER/remote.php/dav/files/USERNAME/'], ['box', 'Box', 'https://dav.box.com/dav'], ['pcloud', 'pCloud (EU)', 'https://ewebdav.pcloud.com'], ['pcloudus', 'pCloud (US)', 'https://webdav.pcloud.com'], ['koofr', 'Koofr', 'https://app.koofr.net/dav/Koofr'], ['yandex', 'Yandex Disk', 'https://webdav.yandex.com'], ['synology', 'Synology NAS', 'https://YOUR-NAS:5006/']];

/* ---------- automatic local backups: one snapshot a day, the last 7 kept in this browser's IndexedDB ----------
   With "Backups" encryption on, a copy is stored sealed: the data in one envelope and its little summary (task count, fingerprint) in
   another, so the list can be drawn without opening every copy. Older plain copies stay readable and are sealed when encryption is turned on. */
const SNAP_KEEP = 7;
async function snapKeys() { try { return ((await idb('readonly', s => s.getAllKeys())) || []).filter(k => /^snap:/.test(k)).sort(); } catch (e) { return []; } }
const snapSealOn = () => vaultScope('backup') && !!Vault.key;
// -> the record to store
async function snapPack(at, tag, tasks, fp, data) {
  if (snapSealOn()) return { at, tag: tag || '', enc: 1, m: await vSeal(JSON.stringify({ tasks, fp }), 'snapm'), d: await vSeal(data, 'snap') };
  return { at, tasks, fp, tag: tag || '', data };
}
// a stored record -> { at, tag, tasks, fp, sealed, data? } (`data` only when asked: it is the big part). A sealed copy this device cannot open says tasks = -1.
async function snapUnpack(v, withData) {
  if (!v) return null;
  if (!v.enc) return { at: v.at, tag: v.tag || '', tasks: v.tasks, fp: v.fp, data: withData ? v.data : undefined, sealed: false };
  const o = { at: v.at, tag: v.tag || '', tasks: -1, fp: '', sealed: true };
  try { const m = JSON.parse(await vOpen(v.m, 'snapm')); o.tasks = m.tasks; o.fp = m.fp; if (withData) o.data = await vOpen(v.d, 'snap'); } catch (e) { if (withData) throw e; }
  return o;
}
async function snapList() {
  const out = [];
  for (const k of await snapKeys()) { try { const v = await snapUnpack(await idb('readonly', s => s.get(k))); if (v) out.push({ key: k, at: v.at, tasks: v.tasks, fp: v.fp, tag: v.tag || '', sealed: v.sealed }); } catch (e) { /* skip */ } }
  return out.reverse();
}
// `tag` makes a separate restore point ("Before deleting everything") that the daily copy cannot overwrite; returns the key, or false
async function snapSave(force, tag) {
  if (typeof WIDGET !== 'undefined' && WIDGET) return false;
  if (Vault.locked || (vaultScope('backup') && !Vault.key)) return false; // nothing is backed up in the clear when it should be sealed
  try {
    flush(); const key = 'snap:' + todayStr() + (tag ? '~' + tag + '-' + Date.now().toString(36) : ''), fp = fingerprint(snapshot()), cur = tag ? null : await snapUnpack(await idb('readonly', s => s.get(key)));
    if (cur && cur.fp === fp && !force) return false;
    const rec = await snapPack(Date.now(), tag, S.tasks.filter(t => !t.deleted).length, fp, JSON.stringify({ ...S, history: [], activity: undefined }));
    await idb('readwrite', s => s.put(rec, key));
    const keys = await snapKeys(); for (const k of keys.slice(0, Math.max(0, keys.length - SNAP_KEEP))) await idb('readwrite', s => s.delete(k));
    return key;
  } catch (e) { return false; }
}
// bring one stored copy in line with the current settings (sealed or plain) and the current key; used when encryption is turned on, off or re-keyed
async function snapReseal(key) {
  const v = await idb('readonly', s => s.get(key)); if (!v) return;
  const want = snapSealOn();
  if (want === !!v.enc && (!want || (v.d && v.d.vid === Vault.cfg.id))) return;
  const u = await snapUnpack(v, true); if (!u || u.data == null) return;
  const rec = await snapPack(u.at, u.tag, u.tasks, u.fp, u.data);
  await idb('readwrite', s => s.put(rec, key));
}
async function snapRestore(key) {
  const v = await snapUnpack(await idb('readonly', s => s.get(key)), true); if (!v) throw new Error('That backup is gone');
  await snapSave(true); replaceAll(JSON.parse(v.data)); histNote('import', 'Restored the automatic backup from ' + key.slice(5, 15), 'import'); save();
}
// the downloaded copy is a normal backup file: sealed (and openable with the passphrase anywhere) when Backups encryption is on
async function snapDownload(key) {
  const v = await snapUnpack(await idb('readonly', s => s.get(key)), true); if (!v) return;
  const sealed = snapSealOn(), text = sealed ? await vFile(v.data, 'backup', syncSchemaFor(JSON.parse(v.data))) : v.data;
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = `opentick-backup-${key.slice(5).replace(/[^\w-]+/g, '-')}${sealed ? '-encrypted' : ''}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/* ---------- engine ---------- */
const Sync = { cfg: loadSyncCfg(), state: 'off', msg: '', busy: false, queued: false, done: null, resolveDone: null, timer: 0, get on() { return !!(this.cfg.provider && PROVIDERS[this.cfg.provider]); } };
const ago = ts => { const m = Math.round((Date.now() - ts) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : new Date(ts).toLocaleDateString(); };

// the schema a snapshot needs. 8 is what OpenTick 0.10.0 reads and writes; it would turn a reference field into plain text and drop slot bindings, then sync that damage to every device,
// so data that uses them is written as 9, which older versions refuse to read ("update this app") rather than rewrite.
function syncSchemaFor(snap) {
  const secs = (snap && snap.csections) || [], packs = (snap && snap.packs) || [];
  if (secs.some(s => (s.fields || []).some(f => f && f.type === 'reference'))) return 9;
  if (packs.some(r => r && ((r.slots && Object.keys(r.slots).length) || (r.perms && (r.perms.slots || []).length)))) return 9;
  if (((snap && snap.pkperms) || []).some(r => r && r.caps && Object.keys(r.caps).some(k => k.startsWith('slot:')))) return 9;
  if (((snap && snap.centries) || []).some(e => e && (e.links || []).some(l => l && l.t !== 'tasks' && l.t !== 'notes'))) return 9;
  if (((snap && snap.drawings) || []).length) return 9; // 0.11: a drawing is data an older app would drop when it next wrote the file
  return 8;
}
function buildPayload() {
  const snap = snapshot(), schema = syncSchemaFor(snap);
  return { snap, fp: fingerprint(snap), schema, text: JSON.stringify({ app: 'opentick', schema, device: Sync.cfg.device, at: Date.now(), ...snap }) };
}
function parsePayload(text) {
  let d; try { d = JSON.parse(text); } catch (e) { throw syncErr('The remote file is not valid JSON — leaving it alone'); }
  if (!d || d.app !== 'opentick' || !Array.isArray(d.tasks) || !Array.isArray(d.lists)) throw syncErr('The remote file is not an OpenTick sync file — refusing to overwrite it');
  if ((d.schema || 1) > SYNC_V) throw syncErr('The remote data was written by a newer OpenTick — please update this app');
  d.pomo = d.pomo || []; d.tomb = d.tomb || {}; for (const c of COLL) d[c] = d[c] || [];
  return d;
}
/* ---------- encrypted sync ----------
   With "Sync" encryption on, the file on the server is { app, schema, enc, vault (the wrapped-key header), iv, ct }: only the header and the
   time are readable. Reading: an encrypted file is opened with the vault's key (a device that does not have the vault yet is asked for the
   passphrase and joins it). Writing: sealed whenever the vault says so, and always when the file there was already encrypted.
   A file that WAS encrypted and suddenly is not is refused (someone may have swapped it); turning encryption off here is the one exception. */
// -> { text (the plain sync JSON), enc, header }
async function openRemote(text, manual) {
  let d; try { d = JSON.parse(text); } catch (e) { throw syncErr('The remote file is not valid JSON — leaving it alone'); }
  const c = Sync.cfg;
  if (d && d.app === 'opentick' && d.enc) {
    if (!vIsEnv(d)) throw syncErr('The encrypted cloud file is damaged — leaving it alone');
    if ((d.schema || 1) > SYNC_V) throw syncErr('The remote data was written by a newer OpenTick — please update this app');
    if (!vaultAvail()) throw syncErr('The cloud copy is encrypted, but this browser cannot decrypt it (that needs https). Use the app, or open OpenTick over https.');
    await syncKeyFor(d, manual);
    let plain; try { plain = await vOpen(d, 'sync'); } catch (e) { throw syncErr('The cloud copy could not be decrypted — it is damaged, or it belongs to another vault. Leaving it alone.'); }
    c.encSeen = true;
    return { text: plain, enc: true, header: d.vault };
  }
  if (c.encSeen && !c.downgrade) {
    if (!(manual && typeof askConfirm === 'function' && await askConfirm('The cloud copy used to be encrypted but now it is not. If you turned encryption off on another device that is fine. If you did not, someone with access to your cloud storage may have replaced it. Use it anyway? (It is merged with your data and sealed again here.)', 'Use it'))) throw syncErr('The cloud copy is no longer encrypted — refusing to use it. Press “Sync now” to review.');
    c.encSeen = false;
  }
  return { text, enc: false, header: null };
}
// make sure this device holds the key the cloud copy needs (it may adopt the vault, which can ask for the passphrase)
async function syncKeyFor(d, manual) {
  const id = d.vid;
  if (Vault.cfg && Vault.cfg.id === id) {
    if (!Vault.key && !(await vaultEnsureKey(!!manual))) throw syncErr('Locked: enter your passphrase to sync');
    if (!Vault.cfg.scopes.sync && !Sync.cfg.downgrade) { Vault.cfg.scopes.sync = true; vaultSaveCfg(); } // the cloud copy is encrypted, so it stays that way
    vaultAdoptHeader(d.vault);
    return;
  }
  if (Sync.cfg.downgrade && Vault.keys.has(id)) return; // encryption was just turned off here: the key is still around to read the old copy once
  if (!manual) throw syncErr('The cloud copy is encrypted with a passphrase this device does not know yet. Open Settings → Sync and press “Save & sync”.');
  if (!(typeof vaultJoinPrompt === 'function' && await vaultJoinPrompt(d.vault))) throw syncErr('The cloud copy is encrypted and was not unlocked');
}
// what is uploaded
const syncSealOn = () => vaultScope('sync');
const syncSealTag = () => (vaultScope('sync') && Vault.cfg ? 'e' + Vault.cfg.id + ':' + (Vault.cfg.hv || 1) : 'p');
async function sealPayload(out) { return syncSealOn() ? vFile(out.text, 'sync', out.schema || syncSchemaFor(out.snap)) : out.text; }
/* ---------- the safety copy made just before another device's changes are applied (Settings → Undo last merge) ---------- */
const PREMERGE = KEY + '.premerge';
function premergeSave() {
  const json = JSON.stringify(S);
  if (vaultLocalOn()) { vSeal(json, 'premerge').then(env => { try { localStorage.setItem(PREMERGE, JSON.stringify({ enc: 1, ...env })); } catch (e) { /* best effort */ } }).catch(() => {}); return; }
  try { localStorage.setItem(PREMERGE, json); } catch (e) { /* best effort */ }
}
async function premergeLoad() {
  let raw = null; try { raw = localStorage.getItem(PREMERGE); } catch (e) { /* none */ }
  if (!raw) return null;
  try { const o = JSON.parse(raw); return o && o.enc === 1 && o.iv && o.ct ? await vOpen(o, 'premerge') : raw; } catch (e) { return null; }
}
async function premergeReseal() {
  const txt = await premergeLoad(); if (txt == null) return;
  try { if (vaultLocalOn()) localStorage.setItem(PREMERGE, JSON.stringify({ enc: 1, ...(await vSeal(txt, 'premerge')) })); else localStorage.setItem(PREMERGE, txt); } catch (e) { /* best effort */ }
}
function setSync(state, msg = '') { Sync.state = state; Sync.msg = msg; paintSync(); }
function scheduleSync(ms) { clearTimeout(Sync.timer); if (Sync.on && Sync.cfg.auto) Sync.timer = setTimeout(() => syncNow(), ms); }

async function syncNow(manual) {
  if (!Sync.on) return;
  if (Vault.locked) { if (manual) toast('Locked: unlock OpenTick to sync'); return; }
  if (Sync.busy) {
    Sync.queued = true;
    if (Sync.done) await Sync.done;
    return;
  }
  clearTimeout(Sync.timer);
  Sync.done = new Promise(resolve => { Sync.resolveDone = resolve; });
  Sync.busy = true; setSync('busy');
  const c = Sync.cfg, P = PROVIDERS[c.provider], pc = c[c.provider], t0 = Date.now();
  let changed = false;
  logD('sync', 'sync started', { provider: c.provider, manual: !!manual, encrypted: !!vaultScope('sync') });
  try {
    // sealed sync needs the key before anything is read or written; nothing is ever uploaded readable by mistake
    await syncReady(); // the login is read from where it is kept before anything is sent
    if (vaultScope('sync') && !Vault.key && !(await vaultEnsureKey(!!manual))) throw syncErr('Locked: enter your passphrase to sync');
    for (let n = 0; ; n++) {
      if (n >= 4) { if (typeof nfEmit === 'function') nfEmit('sync-conflict', { key: 'cas' }); throw syncErr('The server keeps changing underneath us — will try again shortly'); }
      flush();
      const r = await P.read(pc, c.rev);
      flush(); // anything typed while we were waiting on the network is stamped before we merge
      let pushRev = c.rev;
      if (r.status === 'ok') {
        const rm = await openRemote(r.text, manual), remote = parsePayload(rm.text), local = snapshot(), merged = mergeData(local, remote);
        if (fingerprint(merged) !== fingerprint(local)) { premergeSave(); applyMerged(merged); changed = true; logI('sync', 'received changes from another device', { attempt: n + 1, remoteEncrypted: !!rm.enc }); }
        const sameForm = rm.enc ? vaultScope('sync') && Vault.cfg && (rm.header.hv || 1) === (Vault.cfg.hv || 1) : !vaultScope('sync');
        if (fingerprint(merged) === fingerprint(remote) && sameForm) { c.rev = r.rev; c.fp = fingerprint(merged); c.seal = syncSealTag(); break; } // already identical, nothing to upload
        pushRev = r.rev;
      } else if (r.status === 'nochange' && c.fp === fingerprint(snapshot()) && (c.seal || 'p') === syncSealTag()) break; // nobody changed anything
      const out = buildPayload();
      const w = await P.write(pc, await sealPayload(out), pushRev, r.status === 'missing');
      if (w.conflict) { logD('sync', 'someone else wrote first: reading and merging again', { attempt: n + 1 }); continue; } // loop re-reads and re-merges
      c.rev = w.rev || null; c.fp = out.fp; c.seal = syncSealTag(); c.encSeen = vaultScope('sync'); if (!vaultScope('sync')) c.downgrade = false; break;
    }
    c.last = Date.now(); saveSyncCfg(); setSync('ok');
    logI('sync', 'sync finished', { provider: c.provider, changed, ms: Date.now() - t0 });
    if (changed) afterRemote();
    if (manual) toast(changed ? 'Synced — received changes from another device' : 'Synced');
  } catch (e) {
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    const msg = e && e.sync ? e.message : e && e.vault ? e.message : 'Sync failed: ' + ((e && e.message) || e);
    setSync(offline ? 'offline' : 'error', msg);
    if (!offline && typeof nfEmit === 'function') nfEmit('sync-failed', { key: String(msg).slice(0, 40), detail: String(msg).slice(0, 140) });
    (offline || (e && (e.sync || e.vault)) ? logW : logE)('sync', offline ? 'sync skipped: offline' : 'sync stopped', { provider: c.provider, manual: !!manual, reason: offline ? '' : e && (e.sync || e.vault) ? e.message : '', err: offline || (e && (e.sync || e.vault)) ? null : e, ms: Date.now() - t0 });
    if (manual) toast(msg);
    if (!offline && !(e && (e.sync || e.vault) && /rejected the login|refusing|Locked|not unlocked|passphrase this device/.test(e.message))) scheduleSync(60000);
  } finally {
    Sync.busy = false;
    const resolveDone = Sync.resolveDone;
    Sync.done = null;
    Sync.resolveDone = null;
    if (resolveDone) resolveDone();
    if (Sync.queued) { Sync.queued = false; scheduleSync(500); }
  }
}
// refresh the UI after remote data arrived, but never yank the screen out from under someone who is typing
function afterRemote() {
  if (U.sel && !getT(U.sel)) U.sel = null;
  const a = document.activeElement;
  if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.closest && a.closest('#main,#detail')) {
    // typing in a field: update the open note / task text in place (otherwise it stays an old version, and the next keystroke would save that over the new one)
    if (typeof liveRefresh === 'function' && liveRefresh(a)) { if (typeof taskExpandLive === 'function') taskExpandLive(); return; }
    if (document.activeElement === a) { setTimeout(afterRemote, 1500); return; } // (when what they were typing in is gone, it let go of the focus: redraw now)
  }
  if (typeof U.noteSel !== 'undefined' && U.noteSel && !noteById(U.noteSel)) U.noteSel = null;
  refresh(); if (typeof noteLive === 'function') noteLive(); if (typeof taskExpandLive === 'function') taskExpandLive();
}
function startSync() {
  if (typeof WIDGET !== 'undefined' && WIDGET) return;
  hooks.change = () => scheduleSync(5000); // 5 s after the last local edit
  // every 3 minutes, and every 45 seconds while a note is open (so an edit made on another device shows up while you read the note)
  setInterval(() => { if (Sync.cfg.auto && !document.hidden && Date.now() - (Sync.cfg.last || 0) >= (U.page === 'notes' && U.noteSel ? 45000 : 180000) - 2000) syncNow(); }, 15000);
  window.addEventListener('online', () => syncNow());
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Sync.cfg.auto && Date.now() - Sync.cfg.last > 30000) syncNow(); });
  if (Sync.on && Sync.cfg.auto) setTimeout(() => syncNow(), 600);
}

/* ---------- status badge (sidebar) ---------- */
function syncStatusText() {
  const s = Sync.state, last = Sync.cfg.last ? ` · last sync ${ago(Sync.cfg.last)}` : '', lock = vaultScope('sync') ? ' · encrypted' : '';
  if (!Sync.on) return 'Not connected';
  if (s === 'busy') return 'Syncing…';
  if (s === 'error' || s === 'offline') return `<span class="bad">${esc(Sync.msg || 'Offline')}</span>${last}`;
  return (Sync.cfg.last ? 'Up to date' : 'Connected') + last + lock;
}
/* the little padlock on the cloud: shown whenever encryption is on (closed = unlocked and working, open = the key is missing, so sync is paused) */
const encMark = () => (vaultOn() ? `<i class="encb${Vault.key ? '' : ' warn'}" aria-hidden="true">${ic(Vault.key ? 'lock' : 'unlock', 10)}</i>` : '');
const encTip = () => (!vaultOn() ? '' : !Vault.key ? ' · Encryption is on but locked' : vaultScope('sync') ? ' · Encrypted end to end' : vaultScope('local') ? ' · Encrypted on this device' : ' · Encryption is on');
function syncBadge() {
  if (!Sync.on) return '';
  const s = Sync.state, tip = (s === 'busy' ? 'Syncing…' : s === 'error' || s === 'offline' ? Sync.msg || 'Offline' : Sync.cfg.last ? 'Synced ' + ago(Sync.cfg.last) : 'Sync') + encTip();
  return `<button class="ib sync ${s}${vaultOn() ? ' enc' : ''}" id="syncb" data-act="syncnow" title="${esc(tip)}" aria-label="Sync now${esc(encTip())}">${ic(s === 'error' || s === 'offline' ? 'cloud-off' : s === 'busy' ? 'refresh' : 'cloud', 18)}${encMark()}</button>`;
}
function paintSync() {
  const b = $('#syncb'); if (b && b.outerHTML !== undefined) b.outerHTML = syncBadge();
  if (typeof paintDock === 'function') paintDock();
  const m = $('#sy-status'); if (m) m.innerHTML = syncStatusText();
  if (typeof watchOn === 'function' && watchOn() && WT.page === 'more') watchRender(); // the watch's More page shows the sync state
}

/* ---------- connect / disconnect / pick file ---------- */
async function connectSync(d) {
  const c = Sync.cfg;
  if (!d.provider) return disconnectSync();
  // A dialog opened before the logins had been read shows them blank. Blank when it opened and blank now means "leave it as it is", never "forget it".
  await syncReady();
  if (SYNC_SEC_OK) for (const [box, field] of SYNC_LOGINS) if (!d[box][field] && !((d.was || {})[box] || {})[field]) d[box][field] = c[box][field];
  if (d.provider === 'webdav') {
    d.webdav.url = d.webdav.url.trim();
    if (!/^https?:\/\/\S+$/i.test(d.webdav.url)) { toast('Enter the full server address, starting with https://'); return false; }
  }
  if (d.provider === 'file' && !d.file.path && !d.file.name) { toast('Choose a file first'); return false; }
  if (d.provider === 'git') {
    d.git.base = d.git.base.trim() || 'https://api.github.com';
    if (!/^[\w.-]+\/[\w.-]+$/.test(d.git.repo.trim())) { toast('Enter the repository as owner/name'); return false; }
    if (!d.git.token.trim()) { toast('Paste an access token that can write to the repository'); return false; }
    if (!d.git.path.trim()) d.git.path = 'opentick.json';
  }
  if (d.provider === 's3') {
    if (!/^https?:\/\/\S+$/i.test(d.s3.endpoint.trim())) { toast('Enter the service endpoint, starting with https://'); return false; }
    if (!d.s3.bucket.trim() || !d.s3.access.trim() || !d.s3.secret.trim()) { toast('Bucket, access key and secret key are all needed'); return false; }
    if (!d.s3.key.trim()) d.s3.key = 'opentick.json';
  }
  // still unreadable (a locked keychain, a database that does not answer): writing what was typed would drop the logins of the other providers with it
  if (!SYNC_SEC_OK && syncAny(d)) { toast('Your saved sync logins can’t be read just now, so nothing was changed. Try again, or press Disconnect to start afresh.'); return false; }
  Object.assign(c, { provider: d.provider, auto: d.auto, webdav: d.webdav, file: d.file, git: d.git, s3: d.s3, rev: null, fp: null, encSeen: false, downgrade: false, seal: '' });
  saveSyncCfg(); setSync('busy'); renderSide();
  await syncNow(true);
  return true;
}
function disconnectSync() {
  SYNC_SEC_OK = true; // forgetting the logins needs no reading of them first
  const c = Sync.cfg; c.provider = ''; c.rev = c.fp = null; c.encSeen = c.downgrade = false; c.seal = ''; c.webdav.pass = ''; c.git.token = ''; c.s3.secret = '';
  saveSyncCfg(); clearTimeout(Sync.timer); setSync('off'); renderSide();
  return true;
}
async function pickSyncFile(d) {
  const T = TAURI(), i = await askMenu('Sync file', [{ label: 'Use an existing file' }, { label: 'Create a new file' }]);
  if (i == null) return;
  const types = [{ description: 'JSON', accept: { 'application/json': ['.json'] } }];
  try {
    if (T && T.fs) {
      const filters = [{ name: 'JSON', extensions: ['json'] }];
      const p = pathOf(i === 0 ? await T.dialog.open({ multiple: false, filters }) : await T.dialog.save({ defaultPath: 'opentick-sync.json', filters }));
      if (p) d.file = { path: p, name: p.split(/[\\/]/).pop() };
    } else {
      const h = i === 0 ? (await window.showOpenFilePicker({ types }))[0] : await window.showSaveFilePicker({ suggestedName: 'opentick-sync.json', types });
      await idb('readwrite', s => s.put(h, 'file-handle'));
      d.file = { path: '', name: h.name };
    }
  } catch (e) { if (e.name !== 'AbortError') toast('Could not choose the file: ' + (e.message || e)); }
}
async function undoMerge() {
  const raw = await premergeLoad();
  if (!raw) { toast('Nothing to undo'); return; }
  if (!await askConfirm('Put your data back the way it was before the last sync brought in changes? Newer changes made since then are lost on this device and the other devices are updated to match.', 'Undo')) return;
  replaceAll(JSON.parse(raw)); histNote('import', 'Restored the data from before the last sync', 'import'); save(); U.sel = null; render(); toast('Restored'); syncNow();
}

/* ---------- dialog ---------- */
const SYNC_LOGIN_NAMES = { webdav: 'The password', git: 'The token', s3: 'The secret key' };
const syncFormGit = fld => fld('Repository (owner/name)', 'git.repo', 'text', 'me/opentick-data') + fld('Access token', 'git.token', 'password', 'ghp_… or a Gitea token') + fld('File in the repository', 'git.path', 'text', 'opentick.json') + fld('Branch (blank = default)', 'git.branch', 'text', 'main') + fld('API address', 'git.base', 'url', 'https://api.github.com')
  + '<p class="hint">Use a private repository made for this. GitHub: a fine-grained token with “Contents: read and write” on that repository. Gitea / Forgejo / Codeberg: set the API address to https://your-host/api/v1. Each sync that changes something is one commit.</p>';
const syncFormS3 = fld => fld('Endpoint', 's3.endpoint', 'url', 'https://s3.us-east-1.amazonaws.com') + fld('Region', 's3.region', 'text', 'us-east-1 (auto for R2)') + fld('Bucket', 's3.bucket') + fld('Object name', 's3.key', 'text', 'opentick.json') + fld('Access key ID', 's3.access') + fld('Secret access key', 's3.secret', 'password')
  + `<p class="hint">Works with AWS S3, Cloudflare R2 (endpoint https://ACCOUNT.r2.cloudflarestorage.com, region auto), Backblaze B2, Wasabi and MinIO. Use a key limited to this bucket.${TAURI() && TAURI().http ? '' : ' In a browser the bucket needs a CORS rule (allow GET and PUT, expose ETag); the desktop and mobile apps do not.'}</p>`;
function openSync() {
  const c = Sync.cfg, d = { provider: c.provider, auto: c.auto, webdav: { ...c.webdav }, file: { ...c.file }, git: { ...c.git }, s3: { ...c.s3 }, preset: '', was: syncSecrets(c) };
  const fld = (label, key, type = 'text', ph = '') => `<label>${label}<input type="${type}" data-sy="${key}" value="${esc(key.split('.').reduce((o, k) => o[k], d))}" placeholder="${esc(ph)}" autocomplete="${type === 'password' ? 'new-password' : 'off'}" spellcheck="false" autocapitalize="off"></label>`;
  const draw = () => {
    const web = !(TAURI() && TAURI().http);
    const body = d.provider === 'git' ? syncFormGit(fld) : d.provider === 's3' ? syncFormS3(fld) : d.provider === 'webdav'
      ? `<label>Service<select data-sy="preset">${DAV_PRESETS.map(([k, n]) => `<option value="${k}"${d.preset === k ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>` + fld('Server address', 'webdav.url', 'url', 'https://cloud.example.com/remote.php/dav/files/me/') + fld('Folder', 'webdav.folder', 'text', 'OpenTick') + fld('Username', 'webdav.user') + fld('Password (use an app password)', 'webdav.pass', 'password')
        + `<p class="hint">Works with Nextcloud, ownCloud, Synology, Apache/nginx WebDAV and more.${web ? ' In a browser the server must allow CORS (see the README); the desktop and mobile apps don’t need that.' : ''}</p>`
      : d.provider === 'file'
        ? `<label>File<div class="filerow"><span>${esc(d.file.path || d.file.name || 'None chosen')}</span><button data-m="pickfile">Choose…</button></div></label><p class="hint">Pick a file inside a folder that Syncthing, Dropbox, OneDrive, iCloud Drive or a Nextcloud client already keeps in sync.</p>`
        : '<p class="hint">Sync keeps your tasks, lists, tag colours, timetable, habits and focus history identical on all your devices. Changes made on different devices are merged; the most recent edit to a task wins.</p>';
    openModal(`<h3>Sync</h3><div class="form one"><label>Provider<select data-sy="provider">${opts([['', 'Off'], ['webdav', 'WebDAV (Nextcloud, Box, pCloud…)'], ['git', 'Git repository (GitHub, Gitea…)'], ['s3', 'S3 storage (AWS, R2, B2, MinIO…)'], ...(fileSupported() ? [['file', 'File or synced folder']] : [])], d.provider)}</select></label>${body}
${d.provider ? `<label class="inl"><input type="checkbox" data-sy="auto"${d.auto ? ' checked' : ''}> Sync automatically</label>` : ''}</div>
${SYNC_LOGIN_NAMES[d.provider] ? `<p class="hint">${SYNC_LOGIN_NAMES[d.provider]} is kept in ${esc(secretWhere())}. It is never part of the sync file.</p>` : ''}
<p class="hint" id="sy-status">${syncStatusText()}</p>
<div class="mrow"><button class="pri" data-m="save">${d.provider ? 'Save &amp; sync' : 'Save'}</button>${Sync.on ? '<button data-m="now">Sync now</button><button data-m="undo">Undo last merge</button><button class="danger" data-m="off">Disconnect</button>' : ''}</div>
<div class="mact"><button data-m="close">Close</button></div>`, m => {
      const upd = e => {
        const el = e.target, k = el.dataset.sy; if (!k) return;
        if (k === 'provider') { d.provider = el.value; draw(); }
        else if (k === 'preset') { d.preset = el.value; const pr = DAV_PRESETS.find(x => x[0] === el.value); if (pr && pr[2]) d.webdav.url = pr[2]; draw(); }
        else if (k === 'auto') d.auto = el.checked;
        else { const [g, f] = k.split('.'); d[g][f] = el.value; }
      };
      m.oninput = e => { if (e.target.tagName === 'INPUT' && e.target.type !== 'checkbox') upd(e); };
      m.onchange = upd;
      m.onclick = async e => {
        const b = e.target.closest('[data-m]');
        if (!b) { if (e.target.classList.contains('mback')) closeModal(); return; }
        const a = b.dataset.m;
        if (a === 'close') closeModal();
        else if (a === 'pickfile') { await pickSyncFile(d); draw(); }
        else if (a === 'save') { if (await connectSync(d)) { if (!d.provider) closeModal(); else draw(); } }
        else if (a === 'now') syncNow(true);
        else if (a === 'undo') { closeModal(); undoMerge(); }
        else if (a === 'off') { disconnectSync(); closeModal(); toast('Sync turned off'); }
      };
    }, 'wide');
  };
  draw();
}
