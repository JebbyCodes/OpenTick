/* Backup servers (0.12.0): a WebDAV server or S3-compatible storage as a place for automatic backups.
   They plug into the same engine as a folder or a cloud account (BK_DEST in backup.js): put / list / get / del, with the same retention, the same encryption rule
   and the same "a write only counts when it checks out" rule. What each one covers:
   • WebDAV   Nextcloud, ownCloud, Synology / QNAP / other NAS, Box, pCloud, Koofr, Yandex Disk, Apache / nginx dav… (PUT, GET, DELETE, MKCOL, PROPFIND depth 1)
   • S3 API   AWS S3, Cloudflare R2, Backblaze B2, Wasabi, DigitalOcean Spaces, Linode, Scaleway, Hetzner, Storj, MinIO, Ceph… (SigV4: PUT, GET, DELETE, ListObjectsV2)
   Those two speak the protocols most other storage products also offer, which is how a long list of services is covered without one adapter each (docs/BACKUPS.md).
   SFTP, FTP and rclone need a program on the device and are not in this build; the panel says so.

   What is guaranteed (test/bkserver.mjs):
   • Verified on write. After a backup is uploaded it is downloaded again and its SHA-256 is compared; a copy that does not match is removed and the backup counts as failed,
     so an earlier backup is never pruned on the strength of a bad upload. A server that cannot give a file back never gets a backup that "counts".
   • Capabilities are tested, not assumed. "Save and test connection" writes, reads, lists and deletes one tiny file and records which of those the server allows
     (caps). A server that cannot delete still works (retention then says it cannot clean up); one that cannot list or read back is refused with the reason.
   • The login (password, or the S3 secret key) is kept by secret.js (credPut): the operating system's secure store where this device has one, else this device's storage,
     sealed when device encryption is on. It is never in the data, an export, a sync file, a backup, the log or a diagnostics report. The address, user, folder / bucket
     and the capabilities are this device's own (localStorage), without any secret.
   • https is required, except for a server on your own network (localhost, 192.168.x, 10.x, 172.16-31.x, *.local, a bare name like "nas").
   • Only files with OpenTick's backup name are ever listed or deleted there. Backups to a server must be encrypted first, as for a cloud account, unless you confirm otherwise. */
const BKS_KEY = 'opentick.bkserver.v1';
const BKS = { sec: {}, draft: { webdav: {}, s3: {}, pass: {} }, busy: false, note: '' };
const BKS_TEST_FILE = 'opentick-connection-test.txt';
const BKS_S3 = [['', 'Other S3-compatible service', ''], ['aws', 'Amazon S3', 'https://s3.REGION.amazonaws.com'], ['r2', 'Cloudflare R2', 'https://ACCOUNT_ID.r2.cloudflarestorage.com'], ['b2', 'Backblaze B2', 'https://s3.REGION.backblazeb2.com'], ['wasabi', 'Wasabi', 'https://s3.REGION.wasabisys.com'], ['do', 'DigitalOcean Spaces', 'https://REGION.digitaloceanspaces.com'], ['linode', 'Linode / Akamai Object Storage', 'https://REGION.linodeobjects.com'], ['scw', 'Scaleway', 'https://s3.REGION.scw.cloud'], ['hetzner', 'Hetzner Object Storage', 'https://REGION.your-objectstorage.com'], ['storj', 'Storj (S3 gateway)', 'https://gateway.storjshare.io'], ['filebase', 'Filebase', 'https://s3.filebase.com'], ['yandex', 'Yandex Object Storage', 'https://storage.yandexcloud.net'], ['minio', 'MinIO, Ceph or your own', 'https://YOUR-HOST:9000']];
const bksBlank = () => ({ webdav: { url: '', user: '', folder: 'OpenTick backups', ok: false, caps: null, tested: 0, store: '' }, s3: { endpoint: '', region: '', bucket: '', access: '', prefix: 'opentick-backups/', ok: false, caps: null, tested: 0, store: '' } });
function bksNorm(o) {
  const b = bksBlank(), d = o && typeof o === 'object' ? o : {}, str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
  const caps = v => (v && typeof v === 'object' ? { put: !!v.put, get: !!v.get, list: !!v.list, del: !!v.del } : null);
  const w = d.webdav || {}, s = d.s3 || {};
  return {
    webdav: { url: str(w.url, 300), user: str(w.user, 120), folder: str(w.folder, 200) || b.webdav.folder, ok: !!w.ok, caps: caps(w.caps), tested: +w.tested || 0, store: w.store === 'os' || w.store === 'local' ? w.store : '' },
    s3: { endpoint: str(s.endpoint, 300), region: str(s.region, 60), bucket: str(s.bucket, 100), access: str(s.access, 120), prefix: str(s.prefix, 200) || b.s3.prefix, ok: !!s.ok, caps: caps(s.caps), tested: +s.tested || 0, store: s.store === 'os' || s.store === 'local' ? s.store : '' },
  };
}
function bksCfg() { try { return bksNorm(JSON.parse(localStorage.getItem(BKS_KEY))); } catch (e) { return bksNorm(null); } }
function bksPut(kind, patch) { const c = bksCfg(); c[kind] = { ...c[kind], ...patch }; try { localStorage.setItem(BKS_KEY, JSON.stringify(bksNorm(c))); } catch (e) { /* storage full: the next run says so */ } return bksCfg()[kind]; }

/* ---------- small pure helpers (tested) ---------- */
const bksPrivateHost = h => /^(localhost|\[::1\]|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(h) || /\.(local|lan|home|internal)$/i.test(h) || /^[^.]+$/.test(h);
// '' when the address is fine
function bksUrlCheck(u) {
  const s = String(u || '').trim(); if (!s) return 'Enter the server address.';
  if (/YOUR-|REGION|ACCOUNT_ID|USERNAME/.test(s)) return 'Replace the capital-letter parts of the address (for example REGION or YOUR-HOST) with yours.';
  let x; try { x = new URL(s); } catch (e) { return 'That is not a web address. It should start with https://'; }
  if (x.protocol === 'https:') return '';
  if (x.protocol === 'http:' && bksPrivateHost(x.hostname)) return '';
  return x.protocol === 'http:' ? 'That address is not encrypted (http://) and is not on your own network, so your login and backups would travel in the open. Use https://.' : 'Use an address that starts with https://';
}
const bksXml = s => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&');
// a WebDAV multistatus → [{ name }] for the files (not the folder itself, not sub-folders)
function bksDavParse(xml) {
  const out = [];
  for (const blk of String(xml).split(/<(?:[\w-]+:)?response[\s>]/i).slice(1)) {
    const h = /<(?:[\w-]+:)?href[^>]*>([^<]*)</i.exec(blk); if (!h || /<(?:[\w-]+:)?collection\b/i.test(blk)) continue;
    let p = bksXml(h[1].trim()); try { p = decodeURIComponent(p); } catch (e) { /* keep as is */ }
    const name = p.replace(/\/+$/, '').split('/').pop(); if (name) out.push({ name });
  }
  return out;
}
// an S3 ListObjectsV2 page → { files: [{ name, size }], next }. Only direct children of the prefix.
function bksS3Parse(xml, prefix) {
  const files = [], re = /<Contents>([\s\S]*?)<\/Contents>/g; let m;
  while ((m = re.exec(xml))) {
    const k = /<Key>([^<]*)<\/Key>/.exec(m[1]); if (!k) continue; const key = bksXml(k[1]);
    if (!key.startsWith(prefix)) continue; const name = key.slice(prefix.length); if (!name || name.includes('/')) continue;
    const z = /<Size>(\d+)<\/Size>/.exec(m[1]); files.push({ name, size: z ? +z[1] : 0 });
  }
  const t = /<IsTruncated>true<\/IsTruncated>/.test(xml) && /<NextContinuationToken>([^<]*)<\/NextContinuationToken>/.exec(xml);
  return { files, next: t ? bksXml(t[1]) : '' };
}
const bksS3Prefix = p => { const s = String(p || '').trim().replace(/^\/+/, ''); return s && !s.endsWith('/') ? s + '/' : s; };

/* ---------- the login ---------- */
const bksCredId = kind => 'bk-' + kind;
async function bksSecret(kind) { // → the password / secret key, or null when none is stored (or it is sealed and locked)
  if (BKS.sec[kind] !== undefined) return BKS.sec[kind];
  const v = await credGet(bksCredId(kind)); if (v && typeof (kind === 'webdav' ? v.pass : v.secret) === 'string') BKS.sec[kind] = kind === 'webdav' ? v.pass : v.secret; else return null;
  return BKS.sec[kind];
}
async function bksNeed(kind) {
  const c = bksCfg()[kind], s = await bksSecret(kind);
  if (s != null) return s;
  if (typeof vaultLocalOn === 'function' && vaultLocalOn() && Vault.locked) throw bkErr('locked', 'The login for this server is stored encrypted. Unlock encryption to back up.');
  if (kind === 'webdav' && !c.user) return ''; // a server that needs no login
  throw bkErr('nodir', 'The saved login for this server is missing. Enter it again under Settings → Backups.');
}
const bksNet = async (method, url, headers, body) => { try { return await httpx(method, url, headers, body); } catch (e) { throw bkErr('io', String((e && e.message) || e).slice(0, 300)); } };
const bksFail = (r, what, kind) => {
  if (r.status === 401 || r.status === 403) return Object.assign(bkErr('cfg', `The server rejected the login (${r.status}). Check the ${kind === 'webdav' ? 'username and (app) password' : 'access key and secret key'}, and that this account may write there.`), { login: true });
  return bkErr('io', `${what}: the server answered ${r.status} ${r.statusText || ''}`.trim());
};

/* ---------- WebDAV ---------- */
const bksDav = {
  dir(c) { return [c.url.trim().replace(/\/+$/, ''), ...c.folder.split('/').map(x => x.trim()).filter(Boolean).map(encodeURIComponent)].join('/'); },
  hdr(c, pass, extra) { return { ...(c.user || pass ? { Authorization: 'Basic ' + b64(c.user + ':' + pass) } : {}), ...extra }; },
  async mkdirs(c, pass) { let p = c.url.trim().replace(/\/+$/, ''); for (const s of c.folder.split('/').map(x => x.trim()).filter(Boolean).map(encodeURIComponent)) { p += '/' + s; await bksNet('MKCOL', p, bksDav.hdr(c, pass)); } },
  async put(c, pass, name, text, overwrite) {
    const url = bksDav.dir(c) + '/' + encodeURIComponent(name), h = bksDav.hdr(c, pass, { 'Content-Type': 'application/json; charset=utf-8', ...(overwrite ? {} : { 'If-None-Match': '*' }) });
    let r = await bksNet('PUT', url, h, text);
    if (r.status === 404 || r.status === 409) { await bksDav.mkdirs(c, pass); r = await bksNet('PUT', url, h, text); }
    if (r.status === 412) throw bkErr('io', `A file named ${name} is already there, so it was not overwritten.`);
    if (!r.ok) throw bksFail(r, 'Upload failed', 'webdav');
  },
  async get(c, pass, name) { const r = await bksNet('GET', bksDav.dir(c) + '/' + encodeURIComponent(name), bksDav.hdr(c, pass)); if (r.status === 404) throw bkErr('io', 'That file is not there.'); if (!r.ok) throw bksFail(r, 'Download failed', 'webdav'); return r.text(); },
  async del(c, pass, name) { const r = await bksNet('DELETE', bksDav.dir(c) + '/' + encodeURIComponent(name), bksDav.hdr(c, pass)); if (!r.ok && r.status !== 404) throw bksFail(r, 'Delete failed', 'webdav'); },
  async list(c, pass) {
    const r = await bksNet('PROPFIND', bksDav.dir(c) + '/', bksDav.hdr(c, pass, { Depth: '1', 'Content-Type': 'application/xml; charset=utf-8' }), '<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/><d:getcontentlength/></d:prop></d:propfind>');
    if (r.status === 404) return [];
    if (r.status !== 207 && !r.ok) throw bksFail(r, 'Listing failed', 'webdav');
    return bksDavParse(await r.text());
  },
};

/* ---------- S3 API ---------- */
const bksS3 = {
  base: c => c.endpoint.trim().replace(/\/+$/, '') + '/' + encodeURIComponent(c.bucket.trim()),
  url: (c, name) => bksS3.base(c) + '/' + (bksS3Prefix(c.prefix) + name).split('/').map(encodeURIComponent).join('/'),
  async call(c, secret, method, url, headers, body) {
    if (!(typeof crypto !== 'undefined' && crypto.subtle)) throw bkErr('cfg', 'This browser context cannot sign requests (Web Crypto needs https). Use the desktop or mobile app, or open OpenTick over https.');
    const h = await sigV4({ method, url, headers, payloadHash: await sha256hex(body == null ? '' : body), access: c.access.trim(), secret: secret.trim(), region: c.region.trim() || 'us-east-1' });
    return bksNet(method, url, h, body);
  },
  async fail(r, what) { // the service's own error code is the most useful thing to show; a refused LOGIN is told apart from a key that may not do this
    let code = ''; try { const t = await r.text(), m = /<Code>([^<]{1,60})<\/Code>/.exec(t); code = m ? m[1] : ''; } catch (e) { /* no body */ }
    if (r.status === 401 || /^(InvalidAccessKeyId|SignatureDoesNotMatch|AuthorizationHeaderMalformed|InvalidToken|ExpiredToken|AccessKeyIdNotFound)$/.test(code)) return Object.assign(bksFail({ status: r.status === 401 ? 401 : 403 }, what, 's3'), { login: true });
    if (r.status === 403) return bkErr('cfg', `${what}: the storage service does not allow this key to do that (${code || '403'}). Check the key’s permissions on the bucket.`);
    return bkErr('io', `${what}: the storage service answered ${r.status}${code ? ' (' + code + ')' : ''}`);
  },
  async put(c, secret, name, text) { const r = await bksS3.call(c, secret, 'PUT', bksS3.url(c, name), { 'Content-Type': 'application/json' }, text); if (!r.ok) throw await bksS3.fail(r, 'Upload failed'); },
  async get(c, secret, name) { const r = await bksS3.call(c, secret, 'GET', bksS3.url(c, name), {}); if (r.status === 404) throw bkErr('io', 'That file is not there.'); if (!r.ok) throw await bksS3.fail(r, 'Download failed'); return r.text(); },
  async del(c, secret, name) { const r = await bksS3.call(c, secret, 'DELETE', bksS3.url(c, name), {}); if (!r.ok && r.status !== 404) throw await bksS3.fail(r, 'Delete failed'); },
  async list(c, secret) {
    const pre = bksS3Prefix(c.prefix), out = []; let tok = '';
    for (let i = 0; i < 40; i++) {
      const r = await bksS3.call(c, secret, 'GET', `${bksS3.base(c)}?list-type=2&prefix=${encodeURIComponent(pre)}${tok ? '&continuation-token=' + encodeURIComponent(tok) : ''}`, {});
      if (!r.ok) throw await bksS3.fail(r, 'Listing failed');
      const p = bksS3Parse(await r.text(), pre); out.push(...p.files); tok = p.next; if (!tok) break;
    }
    return out;
  },
};
const BKS_OPS = { webdav: bksDav, s3: bksS3 };

/* ---------- connection test: what can this server do? ---------- */
// → { ok, caps, msg }. Writes one tiny file, reads it back, lists, deletes it. Needs write + read + list; delete is optional (retention then cannot clean up).
async function bksProbe(kind, c, secret) {
  const O = BKS_OPS[kind], caps = { put: false, get: false, list: false, del: false }, body = 'OpenTick connection test ' + new Date().toISOString(), say = [];
  try { await O.list(c, secret); caps.list = true; } catch (e) { say.push('It could not be listed: ' + ((e && e.message) || e)); if (e && e.login) return { ok: false, caps, msg: e.message }; }
  try { if (kind === 'webdav') { try { await O.del(c, secret, BKS_TEST_FILE); } catch (x) { /* nothing left over */ } await O.put(c, secret, BKS_TEST_FILE, body, true); } else await O.put(c, secret, BKS_TEST_FILE, body); caps.put = true; } catch (e) { say.push('It could not be written to: ' + ((e && e.message) || e)); }
  if (caps.put) { try { caps.get = (await O.get(c, secret, BKS_TEST_FILE)) === body; if (!caps.get) say.push('What was written did not come back identical.'); } catch (e) { say.push('It could not be read back: ' + ((e && e.message) || e)); } }
  if (caps.put) { try { await O.del(c, secret, BKS_TEST_FILE); caps.del = true; } catch (e) { say.push('Files cannot be deleted there (' + String((e && e.message) || e).slice(0, 120) + '), so old backups cannot be cleaned up automatically.'); } }
  if (caps.put && caps.get && caps.list) return { ok: true, caps, msg: caps.del ? 'Connected. It can write, read back, list and delete files.' : 'Connected, but ' + say.join(' ') };
  return { ok: false, caps, msg: say.join(' ') || 'The server did not behave like the storage it was set up as.' };
}

/* ---------- the destinations ---------- */
function bksDest(kind) {
  const dav = kind === 'webdav';
  return {
    label: dav ? 'A WebDAV server (Nextcloud, NAS…)' : 'S3-compatible storage (R2, B2, Wasabi…)', server: true, needsEncryption: true,
    support() { return dav || (typeof crypto !== 'undefined' && crypto.subtle) ? { ok: true, kind } : { ok: false, kind, why: 'This browser context cannot sign storage requests (Web Crypto needs https). Use the desktop or mobile app, or open OpenTick over https.' }; },
    where() { const c = bksCfg()[kind]; if (dav) { if (!c.url) return ''; let h = c.url; try { h = new URL(c.url).host; } catch (e) { /* as typed */ } return h + ' / ' + c.folder; } return c.bucket ? `${c.bucket} (${c.endpoint.replace(/^https?:\/\//, '')})` : ''; },
    connected() { const c = bksCfg()[kind]; return !!(c.ok && (dav ? c.url : c.endpoint && c.bucket && c.access)); },
    async pick() { return 'form'; }, // the panel shows the form; there is no sign-in to wait for
    async ready() {
      if (!this.support().ok) throw bkErr('cfg', this.support().why);
      if (!this.connected()) throw bkErr('nodir', 'This server is not set up yet. Fill in its details under Settings → Backups and press “Save and test connection”.');
      const w = bksUrlCheck(dav ? bksCfg().webdav.url : bksCfg().s3.endpoint); if (w) throw bkErr('cfg', w);
      await bksNeed(kind); return true;
    },
    async put(name, text) {
      await this.ready(); const c = bksCfg()[kind], s = await bksNeed(kind), O = BKS_OPS[kind], hash = await sha256hex(text), size = bkBytes(text).length;
      await O.put(c, s, name, text);
      let back = null; try { back = await O.get(c, s, name); } catch (e) { back = null; }
      if (back == null || await sha256hex(back) !== hash) { try { await O.del(c, s, name); } catch (e) { /* it may not exist */ } throw bkErr('io', 'The copy on the server did not match what was sent (its checksum differs, or it could not be read back), so it was removed. Your earlier backups are untouched.'); }
      return { size, verified: true };
    },
    async list() { await this.ready(); const c = bksCfg()[kind]; return (await BKS_OPS[kind].list(c, await bksNeed(kind))).map(f => ({ name: f.name })); },
    async get(it) { await this.ready(); return BKS_OPS[kind].get(bksCfg()[kind], await bksNeed(kind), it.name); },
    async del(it) { await this.ready(); const c = bksCfg()[kind]; if (c.caps && c.caps.del === false) throw bkErr('io', 'This server does not allow deleting files.'); return BKS_OPS[kind].del(c, await bksNeed(kind), it.name); },
    async forget() { try { await credDrop(bksCredId(kind)); } catch (e) { /* none */ } delete BKS.sec[kind]; BKS.draft[kind] = {}; BKS.draft.pass[kind] = ''; bksPut(kind, { ok: false, caps: null, tested: 0, store: '' }); logI('backup', 'backup server forgotten', { kind }); },
    settingsHtml(c) { return bksFormHtml(kind, c); },
  };
}
BK_DEST.webdav = bksDest('webdav'); BK_DEST.s3 = bksDest('s3');

/* ---------- the form (Settings → Backups) ---------- */
const bksCapsLine = caps => (!caps ? '' : `Checked: ${[['put', 'write'], ['get', 'read back'], ['list', 'list'], ['del', 'delete']].map(([k, n]) => (caps[k] ? '✓ ' : '✗ ') + n).join(' · ')}`);
function bksFormHtml(kind, c) {
  const dav = kind === 'webdav', cur = bksCfg()[kind], dr = BKS.draft[kind] || {}, v = k => esc(dr[k] != null ? dr[k] : cur[k] || ''), conn = BK_DEST[kind].connected(), sealed = vaultScope('backup'), sup = BK_DEST[kind].support();
  const fld = (label, k, type, ph, extra = '') => `<label>${label}<input type="${type}" data-bks="${k}" data-kind="${kind}" value="${type === 'password' ? '' : v(k)}" placeholder="${esc(ph)}" autocomplete="${type === 'password' ? 'new-password' : 'off'}" spellcheck="false" autocapitalize="off"${extra}></label>`;
  const stored = !cur.store ? '' : typeof vaultLocalOn === 'function' && vaultLocalOn() ? 'this device’s storage, sealed with your device passphrase' : cur.store === 'os' ? 'the operating system’s secure store' : 'this device’s storage' + (loginSealable() ? ', encrypted' : '');
  const presets = dav ? DAV_PRESETS : BKS_S3;
  return `<div class="bk-srv"><div class="mrow tight"><span class="hint">${conn ? `Connected to <b>${esc(BK_DEST[kind].where())}</b>` : dav ? 'Not set up yet.' : 'Not set up yet.'}</span>${conn ? '<button class="btn sm" data-m="bk-srv-forget">Disconnect</button>' : ''}</div>`
    + (sup.ok ? '' : `<p class="hint">${esc(sup.why)}</p>`)
    + `<div class="form one"><label>Service<select data-bks="preset" data-kind="${kind}">${presets.map(([k, n]) => `<option value="${esc(k)}"${(dr.preset || '') === k ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>`
    + (dav ? fld('Server address', 'url', 'url', 'https://cloud.example.com/remote.php/dav/files/me/') + fld('Folder', 'folder', 'text', 'OpenTick backups') + fld('Username', 'user', 'text', '') + fld('Password (use an app password)', 'pass', 'password', stored && conn ? 'saved in ' + stored : '')
      : fld('Endpoint', 'endpoint', 'url', 'https://s3.example.com') + fld('Region', 'region', 'text', 'us-east-1 (R2: auto)') + fld('Bucket', 'bucket', 'text', 'my-backups') + fld('Folder in the bucket', 'prefix', 'text', 'opentick-backups/') + fld('Access key ID', 'access', 'text', '') + fld('Secret access key', 'pass', 'password', stored && conn ? 'saved in ' + stored : ''))
    + `</div><div class="mrow tight"><button class="btn sm pri" data-m="bk-srv-save"${BKS.busy || !sup.ok ? ' disabled' : ''}>${BKS.busy ? 'Testing…' : 'Save and test connection'}</button></div>`
    + (BKS.note && BKS.noteKind === kind ? `<p class="${BKS.noteOk ? 'hint' : 'bk-err'}" role="${BKS.noteOk ? 'status' : 'alert'}">${esc(BKS.note)}</p>` : '')
    + (cur.caps ? `<p class="hint">${esc(bksCapsLine(cur.caps))}</p>` : '')
    + `<p class="hint">${dav ? 'Nextcloud, ownCloud, Synology, QNAP, Box, pCloud, Koofr, Yandex Disk, and most NAS boxes speak WebDAV.' : 'Works with any service that offers the S3 API.'} The ${dav ? 'password' : 'secret key'} is kept in ${esc(stored || (secretWhere ? secretWhere() : 'this device’s storage'))}, never in your data, a backup or the log.${TAURI() ? '' : ' In a browser the server must allow CORS for OpenTick’s address; the desktop and mobile apps do not need that.'}</p>`
    + (sealed ? `<p class="hint">Each backup is <b>encrypted on this device</b> before it is uploaded: the server stores a file it cannot read.</p>`
      : `<p class="bk-err" role="alert">Encryption for Backups is off, so this server could read your backups. Turn on <b>Encryption</b> (Data &amp; sync) first, or:</p><label class="chkl"><input type="checkbox" data-bks="plainok" data-kind="${kind}"${c.plainOk ? ' checked' : ''}> Upload unencrypted backups here anyway</label>`)
    + '</div>';
}
function bksChange(el) {
  const k = el.dataset.bks, kind = el.dataset.kind === 's3' ? 's3' : 'webdav'; if (!k) return false;
  if (k === 'plainok') { bkPut({ plainOk: el.checked }); bkPaint(); return true; }
  const dr = BKS.draft[kind] = BKS.draft[kind] || {};
  if (k === 'pass') { BKS.draft.pass[kind] = el.value; return true; } // held in memory until Save; never painted back into the page
  if (k === 'preset') { dr.preset = el.value; const pr = (kind === 'webdav' ? DAV_PRESETS : BKS_S3).find(x => x[0] === el.value); if (pr && pr[2]) dr[kind === 'webdav' ? 'url' : 'endpoint'] = pr[2]; if (kind === 's3' && el.value === 'r2') dr.region = 'auto'; bkPaint(); return true; }
  dr[k] = el.value; return true;
}
async function bksSave(kind) {
  if (BKS.busy) return; const dav = kind === 'webdav', dr = BKS.draft[kind] || {}, cur = bksCfg()[kind], pass = BKS.draft.pass[kind];
  const val = k => String(dr[k] != null ? dr[k] : cur[k] || '').trim();
  const next = dav ? { url: val('url'), user: val('user'), folder: val('folder') || 'OpenTick backups' } : { endpoint: val('endpoint'), region: val('region'), bucket: val('bucket'), access: val('access'), prefix: val('prefix') || 'opentick-backups/' };
  const note = (ok, msg) => { BKS.note = msg; BKS.noteOk = ok; BKS.noteKind = kind; bkPaint(); return ok; };
  const bad = bksUrlCheck(dav ? next.url : next.endpoint); if (bad) return note(false, bad);
  if (!dav && (!next.bucket || !next.access)) return note(false, 'Enter the bucket and the access key ID.');
  let secret = pass != null && pass !== '' ? pass : await bksSecret(kind);
  if (secret == null) { if (dav && !next.user) secret = ''; else return note(false, dav ? 'Enter the password.' : 'Enter the secret access key.'); }
  BKS.busy = true; BKS.note = ''; bkPaint();
  try {
    const res = await bksProbe(kind, { ...cur, ...next }, secret);
    if (!res.ok) { bksPut(kind, { ...next, ok: false, caps: res.caps, tested: Date.now() }); return note(false, 'Not saved as a backup place: ' + res.msg); }
    let where = cur.store || ''; if (pass != null && pass !== '' || BKS.sec[kind] === undefined) { where = await credPut(bksCredId(kind), dav ? { pass: secret } : { secret }); BKS.sec[kind] = secret; }
    bksPut(kind, { ...next, ok: true, caps: res.caps, tested: Date.now(), store: where });
    BKS.draft.pass[kind] = ''; BKS.draft[kind] = {}; logI('backup', 'backup server connected', { kind, caps: res.caps, store: where });
    note(true, res.msg);
    return true;
  } catch (e) { return note(false, String((e && e.message) || e).slice(0, 300)); }
  finally { BKS.busy = false; bkPaint(); }
}
function bksAct(a, b, m) {
  const ed = bkEditing(), kind = ed === 's3' ? 's3' : ed === 'webdav' ? 'webdav' : '', extra = BK.adding === kind;
  if (a === 'bk-srv-save' && kind) { (async () => { const was = BK_DEST[kind].connected(); if (await bksSave(kind)) { if (extra) toast(await planAdopt(kind)); else if (!was) { toast('Making the first backup…'); const r = await backupRun({ manual: true }); toast(bkDoneText(r)); } } })(); return true; }
  if (a === 'bk-srv-forget' && kind) { (async () => { if (await askConfirm('Disconnect this server? OpenTick stops backing up there and forgets the login. The backups already on the server stay where they are.', 'Disconnect')) { await BK_DEST[kind].forget(); if (typeof planRemove === 'function') planRemove(kind); if (bkLocal().dest === kind) bkPut({ on: false, dest: 'none', last: 0, next: 0, err: '', errKind: '', fp: '' }); bkPaint(); toast('Disconnected'); } })(); return true; }
  return false;
}
