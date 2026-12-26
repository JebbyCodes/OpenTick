/* OpenTick automatic backups (0.10.1).
   A copy of ALL your data, in the format "Export backup" has always made, saved on a schedule to a destination you chose: a folder on this device (this file),
   or Google Drive / OneDrive / Dropbox (cloudbk.js registers those into BK_DEST). Nothing here is new data: it is the export, made automatically.

   What is guaranteed (test/backup.mjs):
   • Existing format, existing encryption. With "Backups" encryption on, the file is sealed exactly like an exported one (vFile) and opens with the passphrase anywhere.
     If it should be sealed and cannot be (locked, key not here) NOTHING is written: never a silent plain copy. Plain files are made only when encryption is off.
   • Atomic. A file is written under a temporary name and renamed (desktop); the browser's own writer commits on close. A crash, a full disk or a lost drive leaves
     the earlier backups exactly as they were, never a half file with a good name. A write is checked (size) before it counts.
   • Retention. After a SUCCESSFUL write only, the oldest files beyond 10 / 30 / 50 are deleted, and only files that match our own name pattern.
     Anything else in the folder is never touched. An empty data set (after "delete everything") is not backed up over good ones.
   • Names: opentick-backup-YYYY-MM-DD_HHMMSS.json, UTC, so they sort by name; "-encrypted" before .json when sealed.
   • Overdue: if OpenTick was closed at the scheduled time, one backup is made shortly after the next launch (not one per missed slot).
   • Everything about WHERE (folder, account, last/next time, errors) is this device's own: localStorage 'opentick.backup.v1' (and a folder handle in IndexedDB in a
     browser). It is never in S, never in an export, never synced. Only how often and how many (S.settings.backup: freq, keep) follow you between devices, and
     a new device never starts writing files by itself: it stays off until somebody switches it on there.

   0.12.0, on EVERY platform: "Inside OpenTick" keeps the backups in the app's own storage on this device (IndexedDB), so a phone, a tablet, Firefox and Safari get scheduled
   local backups too. It needs no permission and nothing native, is written atomically (one transaction) and is read back and checked against its SHA-256 before it counts.
   Its honest limit is that it lives INSIDE the app: it survives a crash, a bad edit and "delete everything", but not uninstalling OpenTick or clearing its data, and it is not
   a folder you can open (so "Save a copy…" puts the newest one in a place you choose). A folder you choose yourself on Android (Storage Access Framework) and iOS (a security-
   scoped bookmark) needs native code that is not in this build: the panel says so, and the cloud / WebDAV / S3 destinations cover those phones. A restore TEST opens the newest
   backup, checks it against its checksum, decrypts it when it can without asking, and reports what is in it, changing nothing; it also runs by itself about once a week.

   Honest limits (shown in Settings, docs/BACKUPS.md): it only runs while OpenTick is running (or open in a browser tab; no operating system lets a web page or this app wake
   itself on a schedule while closed, so a backup that came due while it was closed is made shortly after the next launch); a browser needs a click to allow the folder again
   after a restart; Firefox and Safari cannot save to a folder (they use "Inside OpenTick"); phones and tablets use "Inside OpenTick" or a cloud destination. */

// This one must stay a FUNCTION DECLARATION that touches nothing else of this file: migrate() calls it while core.js is still loading.
// Synced preferences only (PREF_SYNC.backup): how often and how many. Where it goes, and whether it is on, are device-only (bkLocal).
function backupNorm(b) {
  const o = b && typeof b === 'object' ? b : {};
  return { freq: ['hourly', '6h', 'daily', 'weekly'].includes(o.freq) ? o.freq : 'daily', keep: [10, 30, 50].includes(o.keep) ? o.keep : 30, encrypt: 'auto' };
}

/* ---------- names and numbers ---------- */
const BK_RE = /^opentick-backup-(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})(\d{2})(-encrypted)?\.json$/;
const BK_PART = /^opentick-backup-\d{4}-\d{2}-\d{2}_\d{6}(-encrypted)?\.json\.part$/;
const BK_EVERY = { hourly: 3600e3, '6h': 6 * 3600e3, daily: 86400e3, weekly: 7 * 86400e3 };
const BK_FREQ = [['hourly', 'Every hour'], ['6h', 'Every 6 hours'], ['daily', 'Every day'], ['weekly', 'Every week']];
const BK_KEEP = [[10, 'the last 10 backups'], [30, 'the last 30 backups'], [50, 'the last 50 backups']];
const BKL_KEY = 'opentick.backup.v1', BK_LOCK = 'opentick.backup.lock';
const BK = { busy: false, timer: 0, asked: false, adding: '' }; // adding: a place being set up as an EXTRA copy (plan321.js); its connect buttons act on it, not on the main place
const bkEditing = () => BK.adding || bkLocal().dest;
const bkErr = (kind, msg) => Object.assign(new Error(msg), { bk: kind });
const bkPad = n => String(n).padStart(2, '0');
// 2026-12-02_174500, UTC, so a plain sort by name is a sort by time
function backupName(t, sealed) { const i = new Date(t).toISOString(); return `opentick-backup-${i.slice(0, 10)}_${i.slice(11, 19).replace(/:/g, '')}${sealed ? '-encrypted' : ''}.json`; }
function backupNameTime(name) { const m = BK_RE.exec(String(name)); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : null; }

/* ---------- this device's own state ---------- */
function bkLocalNorm(o) {
  o = o && typeof o === 'object' ? o : {};
  const num = (v, max = 8.64e15) => (Number.isFinite(+v) && +v > 0 && +v < max ? Math.floor(+v) : 0), str = (v, k) => (typeof v === 'string' ? v.slice(0, k) : '');
  const dest = ['folder', 'app', 'gdrive', 'onedrive', 'dropbox', 'webdav', 's3', 'none'].includes(o.dest) ? o.dest : 'none';
  return { on: o.on === true && dest !== 'none', dest, last: num(o.last), next: num(o.next), checked: num(o.checked), err: str(o.err, 400), errKind: ['locked', 'perm', 'nodir', 'io', 'cfg', 'auth'].includes(o.errKind) ? o.errKind : '', fails: num(o.fails, 1e4),
    fp: /^[0-9a-f]{8,64}$/.test(o.fp) ? o.fp : '', file: str(o.file, 100), size: num(o.size, 2 ** 40), sealed: o.sealed === true, hash: /^[0-9a-f]{64}$/.test(o.hash) ? o.hash : '', tested: num(o.tested), testOk: o.testOk === true, testMsg: str(o.testMsg, 300), items: num(o.items, 1e9), dir: str(o.dir, 1000), dirName: str(o.dirName, 200), plainOk: o.plainOk === true, warn: str(o.warn, 300) };
}
function bkLocal() { try { return bkLocalNorm(JSON.parse(localStorage.getItem(BKL_KEY))); } catch (e) { return bkLocalNorm(null); } }
function bkPut(patch) { const c = { ...bkLocal(), ...patch }; try { localStorage.setItem(BKL_KEY, JSON.stringify(bkLocalNorm(c))); } catch (e) { /* storage full: the next run will say so */ } return bkLocalNorm(c); }
const bkCfg = () => ({ ...backupNorm(S.settings && S.settings.backup), ...bkLocal() });
const bkEvery = () => BK_EVERY[bkCfg().freq] || BK_EVERY.daily;
function bkLock() { try { const t = +localStorage.getItem(BK_LOCK) || 0, now = Date.now(); if (t && now - t < 120000) return false; localStorage.setItem(BK_LOCK, String(now)); } catch (e) { /* no storage: nothing to lock */ } return true; }
const bkUnlock = () => { try { localStorage.removeItem(BK_LOCK); } catch (e) { /* nothing */ } };
const bkItems = () => { const c = dataCounts(); return c.tasks + c.notes + c.habits + c.projects + c.contacts + c.countdowns + c.entries + c.templates + c.boards + c.slots + c.school; };

/* ---------- what the platform can do (shown to the person, not hidden) ---------- */
const bkMobile = () => /Android|iPhone|iPad|iPod/i.test((typeof navigator !== 'undefined' && navigator.userAgent) || '');
function backupSupport() {
  const T = TAURI();
  if (T) {
    if (bkMobile()) return { ok: false, kind: 'mobile', why: 'Phones and tablets do not let an app write to a folder of your choice in the background, so folder backups are not offered here. Use Google Drive, OneDrive or Dropbox below, or “Export backup”.' };
    return T.fs && T.dialog ? { ok: true, kind: 'desktop' } : { ok: false, kind: 'desktop', why: 'This build cannot reach the file system.' };
  }
  return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function' ? { ok: true, kind: 'web' }
    : { ok: false, kind: 'web', why: 'This browser cannot save to a folder by itself (only Chrome, Edge and other Chromium-based browsers can). Use the OpenTick desktop app, a cloud destination, or “Export backup”.' };
}

/* ---------- destinations ----------
   A destination is { label, support(), where(), connected(), pick(interactive), ready(interactive), put(name, text) -> {size}, list() -> [{ name, id? }], get(item) -> text, del(item), reveal?(), forget() }.
   put() must be atomic (a name appears only when the whole file is there) and must throw if what it wrote is not the size it was given. */
const BK_DEST = {};
const bkSep = p => (/\\/.test(p) || /^[A-Za-z]:/.test(p) ? '\\' : '/');
const bkJoin = (d, n) => d.replace(/[\\/]+$/, '') + bkSep(d) + n;
const bkBytes = s => new TextEncoder().encode(s);
const bkWebDir = () => idb('readonly', s => s.get('backup-dir'));
BK_DEST.folder = {
  label: 'A folder on this device', local: true,
  support: backupSupport,
  where() { const c = bkLocal(); return c.dir || c.dirName || ''; },
  connected() { return !!this.where(); },
  async pick() {
    const T = TAURI();
    if (T) {
      const r = await T.dialog.open({ directory: true, multiple: false, recursive: false, title: 'Choose a folder for OpenTick backups' }), p = pathOf(r); if (!p) return false;
      bkPut({ dir: String(p), dirName: String(p).split(/[\\/]/).filter(Boolean).pop() || String(p) }); return true;
    }
    let h; try { h = await window.showDirectoryPicker({ id: 'opentick-backups', mode: 'readwrite' }); } catch (e) { if (e && e.name === 'AbortError') return false; throw bkErr('io', 'The folder could not be opened: ' + ((e && e.message) || e)); }
    await idb('readwrite', s => s.put(h, 'backup-dir')); bkPut({ dir: '', dirName: h.name || 'chosen folder' }); return true;
  },
  async ready(interactive) {
    const T = TAURI(), c = bkLocal();
    if (T) {
      if (!c.dir) throw bkErr('nodir', 'No backup folder is chosen yet.');
      try { const st = await T.fs.stat(c.dir); if (st && st.isDirectory === false) throw new Error('not a folder'); }
      catch (e) { throw bkErr('nodir', `The backup folder cannot be reached (${c.dir}). Is the drive connected, or was the folder moved or deleted? Nothing was written.`); }
      return c.dir;
    }
    const h = await bkWebDir(); if (!h) throw bkErr('nodir', 'No backup folder is chosen yet.');
    const o = { mode: 'readwrite' }; let p = 'prompt';
    try { p = await h.queryPermission(o); if (p !== 'granted' && interactive) p = await h.requestPermission(o); } catch (e) { throw bkErr('nodir', 'The backup folder cannot be reached any more. Choose it again.'); }
    if (p !== 'granted') throw bkErr('perm', 'The browser needs your permission to use the backup folder again. Press “Allow access”.');
    return h;
  },
  async put(name, text) {
    const T = TAURI(), d = await this.ready(false), bytes = bkBytes(text);
    if (T) {
      const tmp = bkJoin(d, name + '.part'), fin = bkJoin(d, name);
      try {
        await T.fs.writeFile(tmp, bytes);
        const st = await T.fs.stat(tmp); if (!st || Number(st.size) !== bytes.length) throw bkErr('io', 'The file written was not the size expected (is the disk full?).');
        await T.fs.rename(tmp, fin);
      } catch (e) { try { await T.fs.remove(tmp); } catch (x) { /* it may not exist */ } throw e && e.bk ? e : bkErr('io', 'Could not write the backup: ' + ((e && e.message) || e)); }
      return { size: bytes.length };
    }
    try {
      const fh = await d.getFileHandle(name, { create: true }), w = await fh.createWritable(); await w.write(text); await w.close(); // the browser commits the whole file on close
      const f = await fh.getFile(); if (f.size !== bytes.length) { try { await d.removeEntry(name); } catch (x) { /* gone */ } throw bkErr('io', 'The file written was not the size expected (is the disk full?).'); }
    } catch (e) { throw e && e.bk ? e : bkErr('io', 'Could not write the backup: ' + ((e && e.message) || e)); }
    return { size: bytes.length };
  },
  async list() {
    const T = TAURI(), d = await this.ready(false), out = [];
    if (T) { for (const e of await T.fs.readDir(d)) if (e && e.name && e.isDirectory !== true) out.push({ name: e.name }); return out; }
    for await (const [name, h] of d.entries()) if (h.kind === 'file') out.push({ name }); return out;
  },
  async get(it) { const T = TAURI(), d = await this.ready(false); return T ? T.fs.readTextFile(bkJoin(d, it.name)) : (await (await d.getFileHandle(it.name)).getFile()).text(); },
  async del(it) { const T = TAURI(), d = await this.ready(false); if (T) await T.fs.remove(bkJoin(d, it.name)); else await d.removeEntry(it.name); },
  async reveal(newest) { const T = TAURI(), c = bkLocal(); if (!T || !T.opener || !T.opener.revealItemInDir || !c.dir) return false; await T.opener.revealItemInDir(newest ? bkJoin(c.dir, newest) : c.dir); return true; },
  async forget() { try { await idb('readwrite', s => s.delete('backup-dir')); } catch (e) { /* none */ } bkPut({ dir: '', dirName: '' }); },
};

// 0.12.0: inside the app (IndexedDB 'kv', keys 'bk:<file name>'). Works wherever OpenTick runs. One transaction per file, so a name only ever holds a whole file.
const BK_APP = 'bk:';
BK_DEST.app = {
  label: 'Inside OpenTick (this device)', local: true,
  support() { return typeof indexedDB !== 'undefined' ? { ok: true, kind: 'app' } : { ok: false, kind: 'app', why: TAURI() ? 'This device does not let OpenTick keep files inside the app.' : 'This browser does not let OpenTick keep files inside the app.' }; },
  where() { return 'Inside OpenTick on this device'; },
  connected() { return this.support().ok; },
  async pick() { try { if (!TAURI() && navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (e) { /* the browser decides */ } return this.support().ok; }, // asks the browser not to clear it when space runs low
  async ready() { if (!this.support().ok) throw bkErr('io', this.support().why); return true; },
  async put(name, text) {
    const bytes = bkBytes(text).length;
    try { await idb('readwrite', s => s.put({ text, size: bytes, at: Date.now() }, BK_APP + name)); } catch (e) { throw bkErr('io', 'Could not store the backup inside OpenTick (is the device out of space?): ' + ((e && e.message) || e)); }
    return { size: bytes };
  },
  async list() { const keys = (await idb('readonly', s => s.getAllKeys())) || []; return keys.filter(k => typeof k === 'string' && k.startsWith(BK_APP)).map(k => ({ name: k.slice(BK_APP.length) })); },
  async get(it) { const r = await idb('readonly', s => s.get(BK_APP + it.name)); if (!r || typeof r.text !== 'string') throw bkErr('io', 'That backup is not there any more.'); return r.text; },
  async del(it) { await idb('readwrite', s => s.delete(BK_APP + it.name)); },
  async forget() { for (const f of await this.list()) { try { await this.del(f); } catch (e) { /* ignore */ } } }, // (only called when the person asks: Disconnect → delete these copies)
  async persisted() { try { return !!(navigator.storage && navigator.storage.persisted && await navigator.storage.persisted()); } catch (e) { return false; } },
};

/* ---------- the engine ---------- */
// the file as "Export backup" makes it (main.js exportBody), sealed or not
async function bkBuild() {
  flush(); const body = exportBody(), sealed = vaultScope('backup');
  if (sealed) {
    if (Vault.locked || !(Vault.key || (await vaultEnsureKey(false)))) throw bkErr('locked', 'Backups are encrypted, and the passphrase has not been entered since OpenTick opened. Unlock encryption to back up. Nothing was written, and nothing is ever written unencrypted when encryption is on.');
    const text = await vFile(body, 'backup', syncSchemaFor(S));
    if (!/^\{"app":"opentick","kind":"backup","schema":\d+,"enc":1,/.test(text.slice(0, 80))) throw bkErr('cfg', 'The encrypted copy could not be made, so nothing was written.');
    return { text, sealed: true, fp: await sha256hex('e|' + body.replace(/"exported": "[^"]*"/, '')) };
  }
  return { text: body, sealed: false, fp: await sha256hex('p|' + body.replace(/"exported": "[^"]*"/, '')) };
}
const bkBackoff = n => Math.min(3600e3, 15 * 60e3 * Math.pow(2, Math.max(0, n - 1))); // 15 min, 30, 60, then hourly
// one run. opts.manual: pressed by the person (always writes, may ask for the passphrase / the folder permission). Returns { ok, file?, skipped?, error? }
async function backupRun(opts = {}) {
  if (BK.busy || (typeof WIDGET !== 'undefined' && WIDGET)) return { ok: false, skipped: 'busy' };
  const c0 = bkCfg(), P = BK_DEST[c0.dest];
  if (!P) return { ok: false, error: 'Choose where backups go first.' };
  if (!bkLock()) return { ok: false, skipped: 'busy' };
  BK.busy = true; bkPaint();
  const now = Date.now();
  try {
    if (typeof nfEmit === 'function' && opts.manual !== true) nfEmit('backup-started', { key: 'run' }); // (does nothing unless notifications are on and wanted)
    if (!P.connected()) throw bkErr('nodir', c0.dest === 'folder' ? 'No backup folder is chosen yet.' : 'Not connected yet.');
    if (opts.manual && vaultScope('backup') && !Vault.key) await vaultEnsureKey(true);
    const built = await bkBuild(), c = bkCfg();
    if (!opts.manual && c.fp && built.fp === c.fp) { bkPut({ checked: now, next: now + bkEvery(), err: '', errKind: '', fails: 0 }); logD('backup', 'backup skipped: nothing changed since the last one', { dest: c.dest }); if (typeof planCatchUp === 'function') await planCatchUp(P, c); return { ok: true, skipped: 'unchanged' }; } // nothing new to keep
    const items = bkItems();
    if (!opts.manual && items === 0 && c.items > 0) { bkPut({ checked: now, next: now + bkEvery(), warn: 'There is no data right now, so this backup was skipped to keep your earlier ones. Back up now still makes one.' }); logW('backup', 'backup skipped: there is no data right now (earlier backups are kept)', { dest: c.dest }); return { ok: true, skipped: 'empty' }; }
    if (built.sealed === false && P.needsEncryption && !c.plainOk) throw bkErr('cfg', 'Backups to this service must be encrypted before they leave your device. Turn on encryption for Backups, or confirm that you want unencrypted backups here.');
    await P.ready(!!opts.manual);
    const have = await P.list(), names = new Set(have.map(x => x.name)); let t = now, name = backupName(t, built.sealed);
    for (let i = 0; names.has(name) && i < 60; i++) { t += 1000; name = backupName(t, built.sealed); } // two backups in one second: the later one is a second later
    const r = await P.put(name, built.text), written = Date.now(), hash = await sha256hex(built.text);
    if (P.local) { // read it back: what is stored must be what was made (a short write, a full disk or a bad sector shows here, before anything old is deleted)
      let back = ''; try { back = await P.get({ name }); } catch (e) { back = ''; }
      if (await sha256hex(back) !== hash) { try { await P.del({ name }); } catch (e) { /* nothing to remove */ } throw bkErr('io', 'The copy that was saved did not match what was written (its checksum differs), so it was removed. Your earlier backups are untouched.'); }
    }
    bkPut({ last: written, checked: written, next: written + bkEvery(), err: '', errKind: '', fails: 0, fp: built.fp, file: name, size: r && r.size || built.text.length, sealed: built.sealed, hash: P.local || (r && r.verified) ? hash : '', items, warn: '' });
    const warn = await bkPrune(P, [...have, { name }], c.keep);
    if (warn) bkPut({ warn });
    let plan = null; if (typeof planFanOut === 'function') { try { plan = await planFanOut({ P, name, built, items, have: [...have, { name }], hash }); } catch (e) { logW('backup', 'the extra copies could not be made', { err: e }); } } // the 3-2-1 plan (plan321.js): the same file, to every other place
    logI('backup', 'backup written', { dest: c.dest, manual: !!opts.manual, sealed: built.sealed, bytes: r && r.size || built.text.length, items, kept: c.keep, verified: !!(P.local || (r && r.verified)), copies: plan ? plan.ok + 1 : 1 });
    if ((P.local || (r && r.verified)) && !opts.noDrill && Date.now() - bkLocal().tested > 7 * 86400e3) { try { await backupRestoreTest({ silent: true, P, ...(P.local ? { files: [...have, { name }] } : {}) }); } catch (e) { /* the drill reports its own result */ } } // a restore drill about once a week
    if (warn) logW('backup', 'old backups could not all be deleted', { dest: c.dest });
    if (typeof nfEmit === 'function') nfEmit('backup-ok', { key: 'run', detail: plan && plan.total ? `Saved to ${plan.ok + 1} of ${plan.total + 1} places.` : '' });
    return { ok: true, file: name, plan };
  } catch (e) {
    const kind = e && e.bk ? e.bk : 'io', msg = String((e && e.message) || e).slice(0, 380), c = bkLocal(), fails = c.fails + 1;
    // a missing permission or a locked vault is not a fault that more retries fix: the person has to act, so retry only occasionally and say what to do
    bkPut({ err: msg, errKind: kind, fails, checked: now, next: now + (kind === 'perm' || kind === 'locked' ? 15 * 60e3 : bkBackoff(fails)) });
    (kind === 'io' ? logE : logW)('backup', 'backup failed', { dest: bkLocal().dest, kind, fails, manual: !!opts.manual, reason: kind === 'io' ? '' : msg, err: kind === 'io' ? e : null });
    if (typeof nfEmit === 'function') nfEmit('backup-failed', { key: 'run:' + kind, detail: msg });
    if (!opts.manual && fails === 1 && typeof toast === 'function') toast('The automatic backup did not run: ' + msg.slice(0, 110) + ' (Settings → Backups)');
    return { ok: false, error: msg, kind };
  } finally { BK.busy = false; bkUnlock(); bkPaint(); }
}
// retention: only after a good write, only files of ours, newest kept. Returns a warning text when a delete failed (the backup itself still counts)
async function bkPrune(P, files, keep) {
  const mine = files.filter(f => BK_RE.test(f.name)).sort((a, b) => (a.name < b.name ? 1 : a.name > b.name ? -1 : 0)), now = Date.now();
  let fail = 0;
  for (const f of mine.slice(Math.max(1, keep))) { try { await P.del(f); } catch (e) { fail++; } }
  for (const f of files) if (BK_PART.test(f.name)) { const t = backupNameTime(f.name.replace(/\.part$/, '')); if (t != null && now - t > 3600e3) { try { await P.del(f); } catch (e) { /* later */ } } } // a leftover of a crashed write
  return fail ? `${fail} old backup${fail === 1 ? '' : 's'} could not be deleted (the folder may be read-only). New backups are still being made.` : '';
}
/* ---------- a restore TEST: is the newest backup really one that can be restored? (changes nothing) ---------- */
// → { ok, msg }. Silent (the weekly drill) never asks for a passphrase: an encrypted file is opened only with the key already in memory. By hand it may ask.
async function backupRestoreTest(o = {}) {
  const c = bkCfg(), P = o.P || BK_DEST[c.dest]; let res;
  try {
    if (!P || !P.connected()) throw bkErr('cfg', 'Choose where backups go first.');
    const files = (o.files || await P.list()).filter(f => BK_RE.test(f.name)).sort((a, b) => (a.name < b.name ? 1 : -1)); if (!files.length) throw bkErr('cfg', 'There is no backup to test yet.');
    const name = files[0].name, text = await P.get(files[0]), hash = await sha256hex(text); // (the listed item itself: a cloud service finds a file by its id, not its name)
    const exp = o.expect || { file: c.file, hash: c.hash };
    if (exp.file === name && exp.hash && exp.hash !== hash) throw bkErr('io', `“${name}” has changed since it was saved (its checksum no longer matches). Make a new backup.`);
    let d; try { d = JSON.parse(text); } catch (e) { throw bkErr('io', `“${name}” is not readable as an OpenTick backup.`); }
    if (d && d.app === 'opentick' && d.enc) {
      if (o.silent && !Vault.key) { res = { ok: true, partial: true, msg: `“${name}” is encrypted and its checksum is fine; it was not opened because the passphrase is not in memory. Press “Test restore” to open it too.` }; }
      else { if (!Vault.key) await vaultEnsureKey(true); d = await backupParse(text); if (d === null) throw bkErr('locked', 'The passphrase was not entered, so the backup was not opened.'); }
    }
    if (!res) {
      if (!d || !Array.isArray(d.tasks) || !Array.isArray(d.lists)) throw bkErr('io', `“${name}” opened, but it is not a complete OpenTick backup.`);
      const n = d.tasks.filter(t => !t.deleted && !t.log).length; res = { ok: true, msg: `“${name}” (${bkWhen(backupNameTime(name))}) can be restored: checksum fine, opened, ${plural(n, 'task')}${(d.notes || []).length ? `, ${plural(d.notes.length, 'note')}` : ''}. Nothing was changed.` };
    }
  } catch (e) { res = { ok: false, msg: String((e && e.message) || e).slice(0, 280) }; }
  if (o.record !== false) bkPut({ tested: Date.now(), testOk: res.ok && !res.partial, testMsg: res.msg }); // (a test of another place in the plan keeps its own result: plan321.js)
  if (typeof nfEmit === 'function') nfEmit(res.ok ? 'restore-ok' : 'restore-failed', { key: 'test:' + (o.destKey || c.dest), detail: res.ok ? '' : String(res.msg || '').slice(0, 140) });
  (res.ok ? logI : logW)('backup', res.ok ? 'restore test passed' : 'restore test failed', { dest: o.destKey || c.dest, silent: !!o.silent, partial: !!res.partial, reason: res.ok ? '' : res.msg });
  if (!res.ok && o.silent && o.record !== false && typeof toast === 'function') toast('The automatic restore check found a problem: ' + res.msg.slice(0, 110) + ' (Settings → Backups)');
  bkPaint(); return res;
}
const backupDue = (now = Date.now()) => { const c = bkCfg(), P = BK_DEST[c.dest]; return c.on && !!P && P.connected() && c.next <= now; }; // not connected yet: nothing to retry, the page says what to do
async function backupTick() {
  if ((typeof WIDGET !== 'undefined' && WIDGET) || BK.busy || Vault.locked) return;
  if (!backupDue()) { if (typeof planTick === 'function') planTick(); return; } // nothing is due: a place added to the plan, or one that failed, may still be waiting for its copy
  const c = bkCfg(), r = await backupRun({});
  if (r && !r.ok && r.kind === 'perm' && !BK.asked && typeof toast === 'function' && c.dest === 'folder') { BK.asked = true; toast('OpenTick needs access to the backup folder again', { label: 'Allow', fn: () => { backupRun({ manual: true, force: true }).then(bkPaint); } }); }
}
// once per run. The first look is a little after launch, so an overdue backup (the app was closed at the scheduled time) is made then, once.
function backupStart() {
  if (BK.timer || (typeof WIDGET !== 'undefined' && WIDGET)) return;
  setTimeout(() => { backupTick(); }, 20000);
  BK.timer = setInterval(() => { backupTick(); }, 60000) || 1;
  if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(backupTick, 1500); }); // after the computer slept
}

/* ---------- Settings → Backups ---------- */
const bkWhen = t => fmtStamp(t, { year: true });
const bkSize = n => (n < 1024 ? n + ' B' : n < 1048576 ? Math.round(n / 1024) + ' KB' : (n / 1048576).toFixed(1) + ' MB');
function bkEncLine(c) {
  if (!vaultAvail()) return 'Not encrypted: encryption needs https or the OpenTick app.';
  if (!vaultOn()) return 'Not encrypted. Turn on <b>Encryption</b> (Data &amp; sync) and your backups are encrypted with your passphrase.';
  if (!vaultScope('backup')) return 'Not encrypted: encryption is on, but its <b>Backups</b> switch is off (Data &amp; sync → Encryption).';
  return Vault.key ? 'Encrypted with your passphrase. Open a file with the same passphrase on any device.' : '<b>Locked.</b> Backups are encrypted, so none is made until you unlock encryption. Nothing is ever saved unencrypted while this is on.';
}
function bkStatusHtml() {
  const c = bkCfg(), P = BK_DEST[c.dest], out = [];
  if (!c.on || !P) return '<p class="hint bk-st" role="status" aria-live="polite">Automatic backups are <b>off</b>. Nothing is saved anywhere by itself.</p>';
  if (BK.busy) return '<p class="hint bk-st" role="status" aria-live="polite">Backing up…</p>';
  if (c.last) out.push(`Last backup: <b>${esc(bkWhen(c.last))}</b> · ${esc(c.file)} · ${esc(bkSize(c.size))}${c.sealed ? ' · encrypted' : ''}${c.hash ? ' · checksum verified' : ''}`); else out.push('No backup has been made yet.');
  if (c.tested) out.push(`Restore test ${c.testOk ? '<b>passed</b>' : 'did not pass'} (${esc(bkWhen(c.tested))}): ${esc(c.testMsg)}`);
  out.push(!P.connected() ? 'Choose where to save first.' : c.err ? `Next try: ${esc(bkWhen(c.next))}` : c.next <= Date.now() ? 'Next: due now (made when OpenTick is open)' : `Next: ${esc(bkWhen(c.next))}`);
  return `<p class="hint bk-st" role="status" aria-live="polite">${out.join('<br>')}</p>${c.err ? `<p class="bk-err" role="alert">${esc(c.err)}${c.errKind === 'perm' ? ' <button class="btn sm" data-m="bk-now">Allow access</button>' : ''}</p>` : ''}${c.warn ? `<p class="hint bk-warn">${esc(c.warn)}</p>` : ''}`;
}
function bkPanelHtml() {
  const c = bkCfg(), sup = backupSupport(), P = BK_DEST[c.dest], dests = [['none', 'Off'], ['app', BK_DEST.app.label + (BK_DEST.app.support().ok ? '' : ' (not available here)')], ['folder', BK_DEST.folder.label + (sup.ok ? '' : ' (not available here)')], ...['gdrive', 'onedrive', 'dropbox', 'webdav', 's3'].filter(k => BK_DEST[k]).map(k => [k, BK_DEST[k].label])];
  const where = P && P.where ? P.where() : '', plat = c.dest === 'folder' && !sup.ok ? `<p class="hint">${esc(sup.why)}</p>` : '';
  const inApp = c.dest === 'app' ? `<p class="hint bk-app">These copies are kept <b>inside OpenTick</b> on this device. They protect you from a mistake, a bad edit or “delete everything”, but not from uninstalling OpenTick or clearing its data, and you cannot open them in a file manager. For a copy outside the app, use <b>Save a copy…</b> below or a folder / cloud destination.${BK.persisted === false ? ' This device has not promised to keep them when space runs low.' : ''}</p>` : '';
  return `<div id="bkp"><div class="mrow"><label>Save backups to<select data-bk="dest" aria-label="Where automatic backups are saved">${opts(dests, c.dest)}</select></label></div>${plat}${inApp}`
    + (c.dest === 'folder' && sup.ok ? `<div class="mrow tight"><span class="hint bk-where">${where ? 'Folder: <b>' + esc(where) + '</b>' : 'No folder chosen yet.'}</span><button class="btn sm" data-m="bk-pick">${ic('folder', 13)} ${where ? 'Change folder…' : 'Choose folder…'}</button>${where && TAURI() ? `<button class="btn sm" data-m="bk-open">Show in folder</button>` : ''}${where ? '<button class="btn sm" data-m="bk-forget">Forget folder</button>' : ''}</div>` : '')
    + (P && c.dest !== 'folder' && P.settingsHtml ? P.settingsHtml(c) : '')
    + (c.on ? `<div class="mrow"><label>How often<select data-bk="freq" aria-label="How often">${opts(BK_FREQ, c.freq)}</select></label><label>Keep<select data-bk="keep" aria-label="How many backups to keep">${opts(BK_KEEP, c.keep)}</select></label></div>` : '')
    + (c.on ? `<p class="hint bk-enc">${bkEncLine(c)}</p>` : '')
    + bkStatusHtml()
    + (c.on ? `<div class="mrow tight"><button class="btn pri sm" data-m="bk-now"${BK.busy || !(P && P.connected()) ? ' disabled' : ''}>${ic('download', 13)} Back up now</button><button class="btn sm" data-m="bk-list"${P && P.connected() ? '' : ' disabled'}>Restore from a backup…</button><button class="btn sm" data-m="bk-test"${P && P.connected() && c.last ? '' : ' disabled'}>Test restore</button><button class="btn sm" data-m="bk-copy"${P && P.connected() && c.last ? '' : ' disabled'}>Save a copy…</button></div><div id="bk-files"></div>` : '')
    + (typeof planHtml === 'function' ? planHtml(c) : '')
    + `<details class="bk-limits"><summary>What this can and cannot do</summary><ul class="hint">`
    + '<li>It runs only while OpenTick is running (or open in a browser tab). If OpenTick was closed at the scheduled time, one backup is made shortly after you next open it.</li>'
    + '<li>A scheduled backup is skipped when nothing has changed since the last one. “Back up now” always makes one.</li>'
    + '<li>Files are named <code>opentick-backup-YYYY-MM-DD_HHMMSS.json</code> in UTC, so they sort by time. Only files with that name are ever deleted, and only after a newer backup was saved.</li>'
    + '<li>Desktop app: any folder, including one a sync app keeps (Dropbox, OneDrive, a network drive). If the drive is not connected, nothing is written and this page says so.</li>'
    + '<li>Browser: Chrome, Edge and other Chromium browsers only, and the browser may ask you to allow the folder again after a restart. Firefox and Safari cannot do this.</li>'
    + '<li>Inside OpenTick (every device, also phones, tablets, Firefox and Safari): kept in the app’s own storage. It needs no permission. It does not survive uninstalling OpenTick or clearing its data, so also use “Save a copy…”, a folder or a cloud destination.</li>'
    + '<li>Phones and tablets: a folder of your choice would need native code that this version does not have (Android’s folder access, iOS’s security-scoped bookmarks), so use Inside OpenTick plus a cloud or server destination, or “Save a copy…”.</li>'
    + '<li>Every backup that is kept on this device is read back and checked against its checksum before it counts, and about once a week the newest one is opened as a restore test. “Test restore” does it now. Neither changes your data.</li>'
    + '<li>Where the backups go, the schedule state and any error are this device’s own. They are not synced and are not in your backup files. A new device never starts backing up until you switch it on there.</li>'
    + '<li>These are separate from the “restore points” OpenTick keeps inside the app (Data &amp; sync), which stay on this device.</li></ul></details></div>';
}
const backupSettingsHtml = () => `<h4 class="mh">Automatic backups</h4><p class="hint">A copy of all your data as a file, saved on a schedule, in the same format as “Export backup”. Off until you choose where.</p>${bkPanelHtml()}`;
BK.persisted = null; if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.persisted) navigator.storage.persisted().then(v => { BK.persisted = !!v; }).catch(() => {});
// the sentence for a toast after a backup was made by hand
const bkDoneText = r => (r && r.ok ? (r.plan && r.plan.failed ? `Backup saved, but ${r.plan.failed} of ${r.plan.total + 1} copies failed (Settings → Backups)` : r && r.plan && r.plan.ok ? `Backup saved to ${r.plan.ok + 1} places` : 'Backup saved') : 'Backup failed: ' + String((r && r.error) || '').slice(0, 100));
function bkPaint() { const el = typeof $ === 'function' ? $('#bkp') : null; if (el && el.outerHTML != null) { try { el.outerHTML = bkPanelHtml(); } catch (e) { /* the dialog was closed */ } } }
async function bkListFiles(m) {
  const box = $('#bk-files', m || document); if (!box) return; box.innerHTML = '<p class="hint">Looking…</p>';
  try {
    const P = BK_DEST[bkCfg().dest], files = (await P.list()).filter(f => BK_RE.test(f.name)).sort((a, b) => (a.name < b.name ? 1 : -1)).slice(0, 12);
    box.innerHTML = files.length ? `<div class="snaps">${files.map(f => `<div class="snap"><span><b>${esc(bkWhen(backupNameTime(f.name)))}</b><small>${esc(f.name)}${/-encrypted\.json$/.test(f.name) ? ' · encrypted' : ''}</small></span><button data-m="bk-restore" data-name="${esc(f.name)}">Restore</button></div>`).join('')}</div>` : '<p class="hint">No backups here yet.</p>';
  } catch (e) { box.innerHTML = `<p class="bk-err">${esc(String((e && e.message) || e).slice(0, 300))}</p>`; }
}
// a change in a select of the panel
function backupSettingsChange(el, m) {
  if (el.dataset && el.dataset.cl && typeof cloudChange === 'function') return cloudChange(el, m);
  if (el.dataset && el.dataset.bks && typeof bksChange === 'function') return bksChange(el, m);
  if (el.dataset && el.dataset.plan && typeof planChange === 'function') return planChange(el, m);
  const k = el.dataset && el.dataset.bk; if (!k) return false;
  if (k === 'freq' || k === 'keep') {
    S.settings.backup = backupNorm({ ...S.settings.backup, [k]: k === 'keep' ? +el.value : el.value }); save();
    const c = bkLocal(); if (c.on && k === 'freq') bkPut({ next: c.last ? c.last + bkEvery() : 0 }); // the next backup is one interval after the last one: a shorter interval brings it forward, a longer one pushes it back
    bkPaint(); return true;
  }
  if (k === 'dest') {
    const d = ['folder', 'app', 'gdrive', 'onedrive', 'dropbox', 'webdav', 's3'].includes(el.value) && BK_DEST[el.value] ? el.value : 'none';
    bkPut({ dest: d, on: d !== 'none', next: 0, err: '', errKind: '', fails: 0, warn: '' }); bkPaint();
    const P = BK_DEST[d]; if (P && (d === 'app' || !P.connected()) && (d !== 'folder' || backupSupport().ok)) bkConnect(P, d); else if (P && P.connected()) setTimeout(() => backupTick(), 300);
    return true;
  }
  return false;
}
async function bkConnect(P, d) {
  const extra = BK.adding === d; // an extra place of the plan: no backup of its own is made; the newest one is copied there
  try {
    const ok = await P.pick(true, { extra }); bkPaint();
    if (ok === 'form') return; // a server: the form is on the page now
    if (ok === 'pending') { toast('Finish signing in in your browser. OpenTick continues when you come back.'); return; } // a cloud account: the sign-in completes elsewhere (cloudbk.js oaFinish)
    if (ok && extra) { const r = await planAdopt(d); toast(r); return; }
    if (ok) { toast('Making the first backup…'); const r = await backupRun({ manual: true }); toast(bkDoneText(r)); } else if (!P.connected() && !extra) { bkPut({ on: false, dest: 'none' }); bkPaint(); } }
  catch (e) { toast(String((e && e.message) || e).slice(0, 160)); bkPaint(); }
}
function backupSettingsAct(a, b, m) {
  if (!/^bk-/.test(a)) return false;
  if ((a === 'bk-connect' || a === 'bk-disconnect') && typeof cloudAct === 'function') return cloudAct(a, b, m);
  if (typeof bksAct === 'function' && bksAct(a, b, m)) return true;
  if (typeof planAct === 'function' && planAct(a, b, m)) return true;
  const c = bkCfg(), P = BK_DEST[c.dest];
  if (a === 'bk-pick') { const ed = bkEditing(), E = BK_DEST[ed]; if (E) { bkConnect(E, ed); return true; } }
  if (a === 'bk-now') { (async () => { const r = await backupRun({ manual: true }); toast(bkDoneText(r)); })(); return true; }
  if (a === 'bk-open') { BK_DEST.folder.reveal(c.file || '').then(ok => { if (!ok) toast('Your system cannot open that folder from here: ' + (c.dir || c.dirName)); }).catch(() => toast('Could not open the folder')); return true; }
  if (a === 'bk-forget' && P) { (async () => { if (await askConfirm('Forget this folder? Backups stop until you choose one again. The files in it stay where they are.', 'Forget')) { await P.forget(); bkPut({ on: false, dest: 'none', last: 0, next: 0, err: '', errKind: '', fp: '' }); bkPaint(); } })(); return true; }
  if (a === 'bk-list') { bkListFiles(m); return true; }
  if (a === 'bk-test') { (async () => { toast('Testing the newest backup…'); const r = await backupRestoreTest({}); toast(r.ok ? 'The newest backup can be restored' : 'Restore test failed: ' + r.msg.slice(0, 100)); })(); return true; }
  if (a === 'bk-copy' && P) { (async () => { try { const files = (await P.list()).filter(f => BK_RE.test(f.name)).sort((x, y) => (x.name < y.name ? 1 : -1)); if (!files.length) { toast('There is no backup yet'); return; } const text = await P.get(files[0]); if (await saveText(files[0].name, text, 'application/json')) toast('Saved a copy of the newest backup'); } catch (e) { toast('Could not save a copy: ' + String((e && e.message) || e).slice(0, 120)); } })(); return true; }
  if (a === 'bk-restore' && P) { (async () => { try { const it = (await P.list()).find(f => f.name === b.dataset.name) /* the listed item: a cloud service finds a file by its id, not its name */; if (!it) throw new Error('that backup is not there any more'); const text = await P.get(it); closeModal(); await importData(text); } catch (e) { toast('Could not open that backup: ' + String((e && e.message) || e).slice(0, 120)); } })(); return true; }
  return false;
}
