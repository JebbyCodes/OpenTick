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

   Honest limits (shown in Settings, docs/BACKUPS.md): it only runs while OpenTick is running (or open in a browser tab); a browser needs a click to allow the
   folder again after a restart; Firefox and Safari cannot save to a folder at all; phones and tablets do not get folder backups (use a cloud destination or
   Export backup). */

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
const BK = { busy: false, timer: 0, asked: false };
const bkErr = (kind, msg) => Object.assign(new Error(msg), { bk: kind });
const bkPad = n => String(n).padStart(2, '0');
// 2026-12-02_174500, UTC, so a plain sort by name is a sort by time
function backupName(t, sealed) { const i = new Date(t).toISOString(); return `opentick-backup-${i.slice(0, 10)}_${i.slice(11, 19).replace(/:/g, '')}${sealed ? '-encrypted' : ''}.json`; }
function backupNameTime(name) { const m = BK_RE.exec(String(name)); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : null; }

/* ---------- this device's own state ---------- */
function bkLocalNorm(o) {
  o = o && typeof o === 'object' ? o : {};
  const num = (v, max = 8.64e15) => (Number.isFinite(+v) && +v > 0 && +v < max ? Math.floor(+v) : 0), str = (v, k) => (typeof v === 'string' ? v.slice(0, k) : '');
  const dest = ['folder', 'gdrive', 'onedrive', 'dropbox', 'none'].includes(o.dest) ? o.dest : 'none';
  return { on: o.on === true && dest !== 'none', dest, last: num(o.last), next: num(o.next), checked: num(o.checked), err: str(o.err, 400), errKind: ['locked', 'perm', 'nodir', 'io', 'cfg', 'auth'].includes(o.errKind) ? o.errKind : '', fails: num(o.fails, 1e4),
    fp: /^[0-9a-f]{8,64}$/.test(o.fp) ? o.fp : '', file: str(o.file, 100), size: num(o.size, 2 ** 40), sealed: o.sealed === true, items: num(o.items, 1e9), dir: str(o.dir, 1000), dirName: str(o.dirName, 200), plainOk: o.plainOk === true, warn: str(o.warn, 300) };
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
  label: 'A folder on this device',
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
    if (!P.connected()) throw bkErr('nodir', c0.dest === 'folder' ? 'No backup folder is chosen yet.' : 'Not connected yet.');
    if (opts.manual && vaultScope('backup') && !Vault.key) await vaultEnsureKey(true);
    const built = await bkBuild(), c = bkCfg();
    if (!opts.manual && c.fp && built.fp === c.fp) { bkPut({ checked: now, next: now + bkEvery(), err: '', errKind: '', fails: 0 }); logD('backup', 'backup skipped: nothing changed since the last one', { dest: c.dest }); return { ok: true, skipped: 'unchanged' }; } // nothing new to keep
    const items = bkItems();
    if (!opts.manual && items === 0 && c.items > 0) { bkPut({ checked: now, next: now + bkEvery(), warn: 'There is no data right now, so this backup was skipped to keep your earlier ones. Back up now still makes one.' }); logW('backup', 'backup skipped: there is no data right now (earlier backups are kept)', { dest: c.dest }); return { ok: true, skipped: 'empty' }; }
    if (built.sealed === false && P.needsEncryption && !c.plainOk) throw bkErr('cfg', 'Backups to this service must be encrypted before they leave your device. Turn on encryption for Backups, or confirm that you want unencrypted backups here.');
    await P.ready(!!opts.manual);
    const have = await P.list(), names = new Set(have.map(x => x.name)); let t = now, name = backupName(t, built.sealed);
    for (let i = 0; names.has(name) && i < 60; i++) { t += 1000; name = backupName(t, built.sealed); } // two backups in one second: the later one is a second later
    const r = await P.put(name, built.text), written = Date.now();
    bkPut({ last: written, checked: written, next: written + bkEvery(), err: '', errKind: '', fails: 0, fp: built.fp, file: name, size: r && r.size || built.text.length, sealed: built.sealed, items, warn: '' });
    const warn = await bkPrune(P, [...have, { name }], c.keep);
    if (warn) bkPut({ warn });
    logI('backup', 'backup written', { dest: c.dest, manual: !!opts.manual, sealed: built.sealed, bytes: r && r.size || built.text.length, items, kept: c.keep });
    if (warn) logW('backup', 'old backups could not all be deleted', { dest: c.dest });
    return { ok: true, file: name };
  } catch (e) {
    const kind = e && e.bk ? e.bk : 'io', msg = String((e && e.message) || e).slice(0, 380), c = bkLocal(), fails = c.fails + 1;
    // a missing permission or a locked vault is not a fault that more retries fix: the person has to act, so retry only occasionally and say what to do
    bkPut({ err: msg, errKind: kind, fails, checked: now, next: now + (kind === 'perm' || kind === 'locked' ? 15 * 60e3 : bkBackoff(fails)) });
    (kind === 'io' ? logE : logW)('backup', 'backup failed', { dest: bkLocal().dest, kind, fails, manual: !!opts.manual, reason: kind === 'io' ? '' : msg, err: kind === 'io' ? e : null });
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
const backupDue = (now = Date.now()) => { const c = bkCfg(), P = BK_DEST[c.dest]; return c.on && !!P && P.connected() && c.next <= now; }; // not connected yet: nothing to retry, the page says what to do
async function backupTick() {
  if ((typeof WIDGET !== 'undefined' && WIDGET) || BK.busy || Vault.locked || !backupDue()) return;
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
const bkWhen = t => new Date(t).toLocaleString([], { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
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
  if (c.last) out.push(`Last backup: <b>${esc(bkWhen(c.last))}</b> · ${esc(c.file)} · ${esc(bkSize(c.size))}${c.sealed ? ' · encrypted' : ''}`); else out.push('No backup has been made yet.');
  out.push(!P.connected() ? 'Choose where to save first.' : c.err ? `Next try: ${esc(bkWhen(c.next))}` : c.next <= Date.now() ? 'Next: due now (made when OpenTick is open)' : `Next: ${esc(bkWhen(c.next))}`);
  return `<p class="hint bk-st" role="status" aria-live="polite">${out.join('<br>')}</p>${c.err ? `<p class="bk-err" role="alert">${esc(c.err)}${c.errKind === 'perm' ? ' <button class="btn sm" data-m="bk-now">Allow access</button>' : ''}</p>` : ''}${c.warn ? `<p class="hint bk-warn">${esc(c.warn)}</p>` : ''}`;
}
function bkPanelHtml() {
  const c = bkCfg(), sup = backupSupport(), P = BK_DEST[c.dest], dests = [['none', 'Off'], ['folder', BK_DEST.folder.label + (sup.ok ? '' : ' (not available here)')], ...['gdrive', 'onedrive', 'dropbox'].filter(k => BK_DEST[k]).map(k => [k, BK_DEST[k].label])];
  const where = P && P.where ? P.where() : '', plat = c.dest === 'folder' && !sup.ok ? `<p class="hint">${esc(sup.why)}</p>` : '';
  return `<div id="bkp"><div class="mrow"><label>Save backups to<select data-bk="dest" aria-label="Where automatic backups are saved">${opts(dests, c.dest)}</select></label></div>${plat}`
    + (c.dest === 'folder' && sup.ok ? `<div class="mrow tight"><span class="hint bk-where">${where ? 'Folder: <b>' + esc(where) + '</b>' : 'No folder chosen yet.'}</span><button class="btn sm" data-m="bk-pick">${ic('folder', 13)} ${where ? 'Change folder…' : 'Choose folder…'}</button>${where && TAURI() ? `<button class="btn sm" data-m="bk-open">Show in folder</button>` : ''}${where ? '<button class="btn sm" data-m="bk-forget">Forget folder</button>' : ''}</div>` : '')
    + (P && c.dest !== 'folder' && P.settingsHtml ? P.settingsHtml(c) : '')
    + (c.on ? `<div class="mrow"><label>How often<select data-bk="freq" aria-label="How often">${opts(BK_FREQ, c.freq)}</select></label><label>Keep<select data-bk="keep" aria-label="How many backups to keep">${opts(BK_KEEP, c.keep)}</select></label></div>` : '')
    + (c.on ? `<p class="hint bk-enc">${bkEncLine(c)}</p>` : '')
    + bkStatusHtml()
    + (c.on ? `<div class="mrow tight"><button class="btn pri sm" data-m="bk-now"${BK.busy || !(P && P.connected()) ? ' disabled' : ''}>${ic('download', 13)} Back up now</button><button class="btn sm" data-m="bk-list"${P && P.connected() ? '' : ' disabled'}>Restore from a backup…</button></div><div id="bk-files"></div>` : '')
    + `<details class="bk-limits"><summary>What this can and cannot do</summary><ul class="hint">`
    + '<li>It runs only while OpenTick is running (or open in a browser tab). If OpenTick was closed at the scheduled time, one backup is made shortly after you next open it.</li>'
    + '<li>A scheduled backup is skipped when nothing has changed since the last one. “Back up now” always makes one.</li>'
    + '<li>Files are named <code>opentick-backup-YYYY-MM-DD_HHMMSS.json</code> in UTC, so they sort by time. Only files with that name are ever deleted, and only after a newer backup was saved.</li>'
    + '<li>Desktop app: any folder, including one a sync app keeps (Dropbox, OneDrive, a network drive). If the drive is not connected, nothing is written and this page says so.</li>'
    + '<li>Browser: Chrome, Edge and other Chromium browsers only, and the browser may ask you to allow the folder again after a restart. Firefox and Safari cannot do this.</li>'
    + '<li>Phones and tablets: no folder backups (the system does not allow an app to write to a folder of your choice in the background). Use a cloud destination or “Export backup”.</li>'
    + '<li>Where the backups go, the schedule state and any error are this device’s own. They are not synced and are not in your backup files. A new device never starts backing up until you switch it on there.</li>'
    + '<li>These are separate from the “restore points” OpenTick keeps inside the app (Data &amp; sync), which stay on this device.</li></ul></details></div>';
}
const backupSettingsHtml = () => `<h4 class="mh">Automatic backups</h4><p class="hint">A copy of all your data as a file, saved on a schedule, in the same format as “Export backup”. Off until you choose where.</p>${bkPanelHtml()}`;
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
  const k = el.dataset && el.dataset.bk; if (!k) return false;
  if (k === 'freq' || k === 'keep') {
    S.settings.backup = backupNorm({ ...S.settings.backup, [k]: k === 'keep' ? +el.value : el.value }); save();
    const c = bkLocal(); if (c.on && k === 'freq') bkPut({ next: c.last ? c.last + bkEvery() : 0 }); // the next backup is one interval after the last one: a shorter interval brings it forward, a longer one pushes it back
    bkPaint(); return true;
  }
  if (k === 'dest') {
    const d = ['folder', 'gdrive', 'onedrive', 'dropbox'].includes(el.value) && BK_DEST[el.value] ? el.value : 'none';
    bkPut({ dest: d, on: d !== 'none', next: 0, err: '', errKind: '', fails: 0, warn: '' }); bkPaint();
    const P = BK_DEST[d]; if (P && !P.connected() && (d !== 'folder' || backupSupport().ok)) bkConnect(P, d); else if (P && P.connected()) setTimeout(() => backupTick(), 300);
    return true;
  }
  return false;
}
async function bkConnect(P, d) {
  try {
    const ok = await P.pick(true); bkPaint();
    if (ok === 'pending') { toast('Finish signing in in your browser. OpenTick continues when you come back.'); return; } // a cloud account: the sign-in completes elsewhere (cloudbk.js oaFinish)
    if (ok) { toast('Making the first backup…'); const r = await backupRun({ manual: true }); toast(r.ok ? 'Backup saved' : 'Backup failed: ' + String(r.error || '').slice(0, 100)); } else if (!P.connected()) { bkPut({ on: false, dest: 'none' }); bkPaint(); } }
  catch (e) { toast(String((e && e.message) || e).slice(0, 160)); bkPaint(); }
}
function backupSettingsAct(a, b, m) {
  if (!/^bk-/.test(a)) return false;
  if ((a === 'bk-connect' || a === 'bk-disconnect') && typeof cloudAct === 'function') return cloudAct(a, b, m);
  const c = bkCfg(), P = BK_DEST[c.dest];
  if (a === 'bk-pick' && P) { bkConnect(P, c.dest); return true; }
  if (a === 'bk-now') { (async () => { const r = await backupRun({ manual: true }); toast(r.ok ? 'Backup saved' : 'Backup failed: ' + String(r.error || '').slice(0, 120)); })(); return true; }
  if (a === 'bk-open') { BK_DEST.folder.reveal(c.file || '').then(ok => { if (!ok) toast('Your system cannot open that folder from here: ' + (c.dir || c.dirName)); }).catch(() => toast('Could not open the folder')); return true; }
  if (a === 'bk-forget' && P) { (async () => { if (await askConfirm('Forget this folder? Backups stop until you choose one again. The files in it stay where they are.', 'Forget')) { await P.forget(); bkPut({ on: false, dest: 'none', last: 0, next: 0, err: '', errKind: '', fp: '' }); bkPaint(); } })(); return true; }
  if (a === 'bk-list') { bkListFiles(m); return true; }
  if (a === 'bk-restore' && P) { (async () => { try { const text = await P.get({ name: b.dataset.name }); closeModal(); await importData(text); } catch (e) { toast('Could not open that backup: ' + String((e && e.message) || e).slice(0, 120)); } })(); return true; }
  return false;
}
