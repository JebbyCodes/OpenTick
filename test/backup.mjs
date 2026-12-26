// Automatic local backups (0.10.1): names, schedule, atomic writes, retention, encryption, platform limits, and that nothing about WHERE backups go leaves this device.
import assert from 'node:assert/strict';
import { makeApp, fakeIndexedDB, clock } from './harness.mjs';
import { davServer } from './dav-mock.mjs';
const PASS = 'correct horse battery staple', J = o => JSON.parse(JSON.stringify(o)), H = 3600e3, D = 24 * H;
const tick = ms => { clock.t += ms; };
const idle = async A => { for (let i = 0; i < 400 && A.BK.busy; i++) await new Promise(r => setTimeout(r, 5)); await new Promise(r => setTimeout(r, 25)); };

// a folder on a desktop: the Tauri dialog + fs plugin, in memory
function fakeTauri(dir = '/backups') {
  const files = new Map(), dirs = new Set([dir]), T = { files, dirs, dir, picked: dir, fail: null };
  const under = d => [...files.keys()].filter(p => p.startsWith(d + '/') && !p.slice(d.length + 1).includes('/'));
  T.dialog = { async open(o) { T.opened = o; return T.picked; } };
  T.fs = {
    async stat(p) { if (dirs.has(p)) return { isDirectory: true, size: 0 }; if (!files.has(p)) throw new Error('No such file: ' + p); return { isDirectory: false, size: files.get(p).length }; },
    async writeFile(p, b) { if (!dirs.has(p.slice(0, p.lastIndexOf('/')))) throw new Error('No such folder'); if (T.fail === 'write') throw new Error('disk full'); if (T.fail === 'partial') { files.set(p, new Uint8Array(b).slice(0, 12)); throw new Error('disk full'); } if (T.fail === 'short') { files.set(p, new Uint8Array(b).slice(0, Math.floor(b.length / 2))); return; } files.set(p, new Uint8Array(b)); },
    async rename(a, b) { if (T.fail === 'rename') throw new Error('rename refused'); if (!files.has(a)) throw new Error('missing'); files.set(b, files.get(a)); files.delete(a); },
    async remove(p) { if (T.fail === 'remove') throw new Error('read-only'); files.delete(p); },
    async readDir(d) { return under(d).map(p => ({ name: p.slice(d.length + 1), isFile: true, isDirectory: false })); },
    async readTextFile(p) { return new TextDecoder().decode(files.get(p)); },
  };
  T.opener = { async revealItemInDir(p) { T.revealed = p; } };
  T.names = () => under(dir).map(p => p.slice(dir.length + 1)).sort();
  T.text = n => new TextDecoder().decode(files.get(dir + '/' + n));
  T.seed = (n, text = '{}') => files.set(dir + '/' + n, new TextEncoder().encode(text));
  return T;
}
const mk = (T, store = {}) => { const A = makeApp({ store, indexedDB: fakeIndexedDB() }); if (T) A.win.__TAURI__ = T; return A; };
const mine = T => T.names().filter(n => /^opentick-backup-\d{4}-\d{2}-\d{2}_\d{6}(-encrypted)?\.json$/.test(n));
const addTask = (A, title) => { A.S.tasks.push(A.newTask({ title })); A.flush(); };
const on = async (A, T) => { T.picked = T.dir; A.backupSettingsChange({ dataset: { bk: 'dest' }, value: 'folder' }, null); await idle(A); };

/* ---------- 1. names ---------- */
{
  const A = mk(null);
  assert.equal(A.backupName(Date.UTC(2026, 11, 2, 17, 45, 0), false), 'opentick-backup-2026-12-02_174500.json', 'UTC, sortable, the format the brief names');
  assert.equal(A.backupName(Date.UTC(2026, 11, 2, 17, 45, 0), true), 'opentick-backup-2026-12-02_174500-encrypted.json');
  assert.equal(A.backupNameTime('opentick-backup-2026-12-02_174500-encrypted.json'), Date.UTC(2026, 11, 2, 17, 45, 0)); assert.equal(A.backupNameTime('opentick-backup-custom.json'), null); assert.equal(A.backupNameTime('opentick-2026-12-02.json'), null);
  const names = [Date.UTC(2026, 11, 2, 9, 0, 0), Date.UTC(2025, 0, 31, 23, 59, 59), Date.UTC(2026, 11, 2, 17, 45, 0)].map(t => A.backupName(t, false)); assert.deepEqual([...names].sort(), [names[1], names[0], names[2]], 'sorting the names sorts by time');
  assert.deepEqual(J(A.backupNorm({ on: true, dest: 'folder', freq: 'x', keep: 7, path: '/secret' })), { freq: 'daily', keep: 30, encrypt: 'auto' }, 'what is saved with your data: how often and how many, nothing about where');
  assert.equal(A.backupNorm({ freq: '6h', keep: 50 }).keep, 50);
}

/* ---------- 2. switching on, the first backup, and what the file is ---------- */
const T = fakeTauri(), store = {}, A = mk(T, store);
addTask(A, 'Buy milk'); A.S.notes.push(A.newNote({ title: 'Idea', body: 'secret thought' })); A.flush();
assert.equal(A.bkLocal().on, false, 'off until somebody switches it on'); assert.match(A.backupSettingsHtml(), /Off until you choose where/); assert.equal(A.backupDue(), false);
await A.backupTick(); assert.deepEqual(T.names(), [], 'off means nothing is written');
await on(A, T);
let first = mine(T); assert.equal(first.length, 1, 'choosing the folder makes the first backup straight away'); assert.equal(first[0], 'opentick-backup-2026-10-08_100000.json');
assert.equal(T.names().length, 1, 'and leaves no temporary file behind');
{
  const file = JSON.parse(T.text(first[0])), exp = JSON.parse(A.exportBody());
  assert.ok(file.tasks.some(t => t.title === 'Buy milk') && file.notes.some(n => n.body === 'secret thought'), 'it has the data'); assert.equal(file._app.name, 'OpenTick'); assert.equal(file._app.schema, exp._app.schema, 'same format as Export backup'); assert.equal(file._app.version, exp._app.version);
  assert.deepEqual(Object.keys(file).sort(), Object.keys(exp).sort(), 'the same keys as an export');
  const back = await A.backupParse(T.text(first[0])); assert.ok(back.tasks.some(t => t.title === 'Buy milk'), 'the normal import reads it');
}
{ const c = A.bkLocal(); assert.equal(c.on, true); assert.equal(c.dest, 'folder'); assert.equal(c.dir, '/backups'); assert.equal(c.last, clock.t); assert.equal(c.next, clock.t + D); assert.equal(c.err, ''); assert.equal(c.sealed, false); assert.equal(c.file, first[0]);
  assert.equal(T.opened.directory, true, 'the native folder picker was used'); }
// where the backups go belongs to this device: not in the data, not in an export, not in the sync file
assert.deepEqual(Object.keys(A.S.settings.backup).sort(), ['encrypt', 'freq', 'keep']); assert.ok(!JSON.stringify(A.S).includes('/backups') && !A.exportBody().includes('/backups'), 'the folder is not in the data or in an export');
assert.ok(!A.buildPayload ? true : !JSON.stringify(A.snapshot()).includes('/backups'), 'nor in what sync uploads');
assert.match(A.backupSettingsHtml(), /\/backups/); assert.match(A.backupSettingsHtml(), /Back up now/); assert.match(A.backupSettingsHtml(), /only while OpenTick is running/, 'the limits are stated on the page');

/* ---------- 3. the schedule ---------- */
assert.equal(A.backupDue(), false, 'not due straight after a backup');
tick(23 * H); assert.equal(A.backupDue(), false, 'daily: not after 23 hours'); tick(2 * H); assert.equal(A.backupDue(), true, 'daily: after 25 hours');
await A.backupTick(); assert.equal(mine(T).length, 1, 'nothing changed since the last backup: no second file'); assert.equal(A.bkLocal().last <= clock.t - 2 * H, true, '“last” stays the time of the last FILE'); assert.equal(A.backupDue(), false, 'but the next check moves on');
tick(D + H); addTask(A, 'New thing'); await A.backupTick(); assert.equal(mine(T).length, 2, 'changed and due: a second file'); assert.ok(T.text(mine(T)[1]).includes('New thing'));
A.backupSettingsChange({ dataset: { bk: 'freq' }, value: 'hourly' }, null); assert.equal(A.S.settings.backup.freq, 'hourly'); assert.equal(A.bkLocal().next, A.bkLocal().last + H, 'a shorter interval brings the next backup forward');
tick(61 * 60e3); addTask(A, 'Third'); assert.equal(A.backupDue(), true); await A.backupTick(); assert.equal(mine(T).length, 3, 'hourly');
A.backupSettingsChange({ dataset: { bk: 'freq' }, value: 'weekly' }, null); tick(6 * D); addTask(A, 'Fourth'); assert.equal(A.backupDue(), false, 'weekly: not after 6 days'); tick(2 * D); assert.equal(A.backupDue(), true, 'weekly: after 8 days');
A.backupSettingsChange({ dataset: { bk: 'freq' }, value: '6h' }, null); assert.equal(A.S.settings.backup.freq, '6h'); await A.backupTick(); assert.equal(mine(T).length, 4);
// overdue on launch: the app was closed for three days; ONE backup is made after the next start, not three
{
  A.backupSettingsChange({ dataset: { bk: 'freq' }, value: 'daily' }, null); const before = mine(T).length; tick(3 * D); addTask(A, 'While closed');
  const B = mk(T, store); assert.equal(B.backupDue(), true, 'a new run of the app finds the backup overdue'); await B.backupTick(); await B.backupTick(); assert.equal(mine(T).length, before + 1, 'one backup, once');
}
// two backups in the same second keep both
{ const n = mine(T).length; await A.backupRun({ manual: true }); await A.backupRun({ manual: true }); const names = mine(T); assert.equal(names.length, n + 2, 'both are kept'); assert.equal(new Set(names).size, names.length, 'under different names'); }
// “Back up now” writes even when nothing changed
{ const n = mine(T).length; tick(1000); const r = await A.backupRun({ manual: true }); assert.equal(r.ok, true); assert.equal(mine(T).length, n + 1, 'Back up now always makes one'); }

/* ---------- 4. atomic: a failure never leaves a bad file, never touches the old ones ---------- */
{
  const keepNames = mine(T), keepText = Object.fromEntries(keepNames.map(n => [n, T.text(n)])), lastBefore = A.bkLocal().last;
  for (const how of ['write', 'partial', 'rename', 'short']) {
    T.fail = how; tick(2 * H); addTask(A, 'during ' + how); const r = await A.backupRun({ manual: true }); T.fail = null;
    assert.equal(r.ok, false, how + ': reported as failed'); assert.deepEqual(T.names(), keepNames.slice().sort(), how + ': no new file, no temporary file, nothing else changed'); for (const n of keepNames) assert.equal(T.text(n), keepText[n], how + ': earlier backups are byte for byte as they were');
    const c = A.bkLocal(); assert.ok(c.err.length > 5, how + ': the error is kept'); assert.equal(c.last, lastBefore, how + ': “last backup” is not moved'); assert.ok(c.fails >= 1);
  }
  // an automatic failure backs off (15 min first), does not hammer, and recovers by itself
  T.fail = 'write'; tick(H); await A.backupTick(); const f = A.bkLocal(); T.fail = null; assert.ok(f.next >= clock.t + 14 * 60e3, 'retry no sooner than ~15 minutes'); assert.equal(A.backupDue(), false);
  assert.match(A.backupSettingsHtml(), /disk full/, 'and the page says what went wrong');
  tick(2 * H); await A.backupTick(); assert.equal(A.bkLocal().err, '', 'recovers when the fault is gone'); assert.equal(A.bkLocal().fails, 0); assert.equal(mine(T).length, keepNames.length + 1);
}

/* ---------- 5. retention: only our files, only after a good write ---------- */
{
  const T2 = fakeTauri('/ret'), R = mk(T2); addTask(R, 'x');
  for (let i = 0; i < 14; i++) T2.seed(R.backupName(Date.UTC(2026, 0, 1 + i, 3, 0, 0), false), '{"old":' + i + '}');
  T2.seed('notes.txt', 'mine'); T2.seed('opentick-backup-custom.json', 'mine'); T2.seed('opentick-backup-2026-01-01_030000.json.bak', 'mine'); T2.seed('opentick-backup-2026-01-02_030000.json.part', 'stale crash'); T2.seed('sub-not-ours.json', 'mine');
  T2.seed(R.backupName(clock.t - 30 * 60e3, false) + '.part', 'a write in progress, only 30 minutes old');
  R.S.settings.backup.keep = 10; const newName = R.backupName(clock.t, false); await on(R, T2);
  const ours = mine(T2); assert.equal(ours.length, 10, 'only the newest 10 of ours remain'); assert.ok(ours.includes(newName), 'the new one is kept'); assert.ok(!ours.includes(R.backupName(Date.UTC(2026, 0, 1, 3, 0, 0), false)), 'the oldest went first'); assert.ok(ours.includes(R.backupName(Date.UTC(2026, 0, 14, 3, 0, 0), false)));
  for (const n of ['notes.txt', 'opentick-backup-custom.json', 'opentick-backup-2026-01-01_030000.json.bak', 'sub-not-ours.json']) assert.ok(T2.names().includes(n), n + ' is not ours and is never touched');
  assert.ok(!T2.names().includes('opentick-backup-2026-01-02_030000.json.part'), 'a leftover of a crashed write is cleaned up'); assert.ok(T2.names().some(n => n.endsWith('.part')), 'a write that may be in progress is left alone');
  // keep 30 / 50 keep more; a failed write deletes nothing
  R.backupSettingsChange({ dataset: { bk: 'keep' }, value: '50' }, null); assert.equal(R.S.settings.backup.keep, 50); assert.equal(R.backupNorm({ keep: 51 }).keep, 30);
  const before = mine(T2).slice(); T2.fail = 'write'; tick(D); addTask(R, 'y'); const bad = await R.backupRun({ manual: true }); T2.fail = null; assert.equal(bad.ok, false); assert.deepEqual(mine(T2), before, 'a failed write prunes nothing');
  R.backupSettingsChange({ dataset: { bk: 'keep' }, value: '10' }, null); tick(D); addTask(R, 'z'); T2.fail = 'remove'; const w = await R.backupRun({ manual: true }); T2.fail = null; assert.equal(w.ok, true, 'a delete that fails does not fail the backup'); assert.match(R.bkLocal().warn, /could not be deleted/, '…but it is reported');
}

/* ---------- 6. encryption: sealed when it should be, NEVER plain when it should be sealed ---------- */
{
  const T3 = fakeTauri('/enc'), E = mk(T3); addTask(E, 'Buy milk'); await E.vaultEnable(PASS, { local: false, backup: true, sync: false }, {}); await E.vDrain();
  assert.match(E.backupSettingsHtml(), /Off until/); await on(E, T3);
  let f = mine(T3); assert.equal(f.length, 1); assert.match(f[0], /-encrypted\.json$/, 'a sealed file says so in its name'); const raw = T3.text(f[0]); assert.ok(!raw.includes('Buy milk'), 'no readable data in it'); const env = JSON.parse(raw); assert.equal(env.enc, 1); assert.equal(env.app, 'opentick'); assert.equal(env.kind, 'backup'); assert.ok(env.vault && env.vault.kdf, 'it carries the wrapped key header, so the passphrase opens it anywhere');
  assert.ok((await E.backupParse(raw)).tasks.some(t => t.title === 'Buy milk'), 'and it opens with the passphrase'); assert.equal(E.bkLocal().sealed, true); assert.match(E.backupSettingsHtml(), /Encrypted with your passphrase/);
  // a device that has only the passphrase opens it (no key in memory): same file, same function the import uses
  { const F = mk(null); assert.ok(F.vIsEnv(env), 'recognised as an encrypted backup'); await assert.rejects(F.vFileOpen(env, 'backup', 'p', 'a wrong passphrase, but long enough'), 'a wrong passphrase opens nothing'); const plain = JSON.parse(await F.vFileOpen(env, 'backup', 'p', PASS)); assert.ok(plain.tasks.some(t => t.title === 'Buy milk'), 'another device with only the passphrase opens it'); }
  // locked: nothing at all is written
  const keep = mine(T3).length, key = E.Vault.key; tick(2 * D); addTask(E, 'after lock'); E.Vault.key = null;
  const r = await E.backupRun({}); assert.equal(r.ok, false); assert.equal(r.kind, 'locked'); assert.equal(mine(T3).length, keep, 'locked: no file, not even a plain one'); assert.ok(!T3.names().some(n => !/-encrypted/.test(n)), 'and no plain file of any name'); assert.match(E.bkLocal().err, /Nothing was written/); assert.match(E.backupSettingsHtml(), /Locked/);
  // the sealing step is checked: if it ever returned plain text, it is refused
  E.Vault.key = key; E.__mock('vFile', async t => t); tick(D); const bad = await E.backupRun({ manual: true }); assert.equal(bad.ok, false, 'a plain result is refused when sealing is on'); assert.equal(mine(T3).length, keep, 'nothing was written');
}
{
  // (a fresh device: the one above had vFile replaced) plain when the Backups switch is off, even with a vault
  const T4 = fakeTauri('/mix'), M = mk(T4); addTask(M, 'plain thing'); await M.vaultEnable(PASS, { local: false, backup: false, sync: false }, {}); await M.vDrain(); await on(M, T4);
  const f = mine(T4); assert.equal(f.length, 1); assert.ok(!/-encrypted/.test(f[0]) && T4.text(f[0]).includes('plain thing'), 'encryption on but its Backups switch off: a plain file, and it says so'); assert.match(M.backupSettingsHtml(), /Not encrypted: encryption is on, but its <b>Backups<\/b> switch is off/);
  // switching the Backups scope on later: the next backup is a sealed one even though no data changed
  await M.vaultSetScopes({ local: false, backup: true, sync: false }); await M.vDrain(); tick(2 * D); await M.backupTick(); const g = mine(T4); assert.equal(g.length, 2); assert.match(g[0] + g[1], /-encrypted\.json/, 'turning encryption on is not mistaken for “nothing changed”');
  const N = mk(fakeTauri('/none')); addTask(N, 'no vault'); assert.match(N.backupSettingsHtml(), /Off until/); N.bkPut({ on: true, dest: 'folder', dir: '/none', dirName: 'none' }); assert.match(N.backupSettingsHtml(), /Not encrypted\. Turn on <b>Encryption<\/b>/);
}

/* ---------- 7. an empty data set does not replace good backups ---------- */
{
  const T5 = fakeTauri('/empty'), W = mk(T5); addTask(W, 'precious'); await on(W, T5); const n = mine(T5).length;
  for (const k of ['tasks', 'notes', 'habits', 'projects', 'contacts', 'countdowns', 'centries', 'templates', 'boards', 'slots', 'school']) W.S[k].length = 0; W.flush();
  tick(2 * D); await W.backupTick(); assert.equal(mine(T5).length, n, 'after “delete everything” the scheduled backup is skipped, so retention cannot push out the good ones'); assert.match(W.bkLocal().warn, /no data/);
  const m = await W.backupRun({ manual: true }); assert.equal(m.ok, true, 'but Back up now still does what it is told'); assert.equal(mine(T5).length, n + 1);
}

/* ---------- 8. an unreachable folder is reported, not guessed at ---------- */
{
  T.dirs.delete('/backups'); tick(2 * D); addTask(A, 'drive gone'); const n = T.names().length; const r = await A.backupRun({}); assert.equal(r.ok, false); assert.equal(r.kind, 'nodir'); assert.match(r.error, /cannot be reached/); assert.equal(T.names().length, n, 'nothing was written elsewhere'); assert.ok(!T.files.has('/backups/x'));
  T.dirs.add('/backups'); tick(2 * H); await A.backupTick(); assert.equal(A.bkLocal().err, '', 'back when the drive is back'); assert.ok(mine(T).length >= 1);
}

/* ---------- 9. another window is already backing up ---------- */
{
  const T6 = fakeTauri('/lock'), L = mk(T6); addTask(L, 'x'); await on(L, T6); const n = mine(T6).length; tick(2 * D); addTask(L, 'y'); L.store['opentick.backup.lock'] = String(clock.t - 1000);
  const r = await L.backupRun({}); assert.equal(r.skipped, 'busy'); assert.equal(mine(T6).length, n, 'one window at a time'); tick(5 * 60e3); const r2 = await L.backupRun({ manual: true }); assert.equal(r2.ok, true, 'a lock left by a crashed window expires'); assert.equal(L.store['opentick.backup.lock'], undefined, 'and the lock is released');
}

/* ---------- 10. a browser: the directory picker, permissions that have to be asked for again ---------- */
{
  const files = new Map(), perm = { state: 'prompt' };
  const dir = { name: 'My backups', kind: 'directory', async queryPermission() { return perm.state; }, async requestPermission() { perm.state = 'granted'; return 'granted'; },
    async getFileHandle(n, o) { if (!files.has(n) && !(o && o.create)) throw new Error('NotFound'); return { async createWritable() { let buf = ''; return { async write(t) { buf += t; }, async close() { files.set(n, buf); } }; }, async getFile() { return { size: new TextEncoder().encode(files.get(n)).length, async text() { return files.get(n); } }; } }; },
    async removeEntry(n) { files.delete(n); }, async *entries() { for (const k of files.keys()) yield [k, { kind: 'file' }]; } };
  const C = mk(null); assert.equal(C.backupSupport().ok, false); assert.match(C.backupSupport().why, /Chrome, Edge/, 'Firefox and Safari are told plainly'); assert.match(C.backupSettingsHtml(), /Off until/);
  C.win.showDirectoryPicker = async () => dir; addTask(C, 'in a browser'); assert.equal(C.backupSupport().ok, true); assert.equal(C.backupSupport().kind, 'web');
  C.backupSettingsChange({ dataset: { bk: 'dest' }, value: 'folder' }, null); await idle(C); // the first backup asks for the permission itself, because the person just pressed something
  assert.equal(C.bkLocal().dirName, 'My backups'); assert.equal(files.size, 1, 'written through the browser'); assert.ok([...files.keys()][0].startsWith('opentick-backup-')); assert.equal(C.bkLocal().dir, '', 'no path is known (or kept) in a browser');
  perm.state = 'prompt'; tick(2 * D); addTask(C, 'later'); const r = await C.backupRun({}); assert.equal(r.ok, false); assert.equal(r.kind, 'perm', 'after a restart the browser wants a click: stated, not retried every minute'); assert.match(C.bkLocal().err, /permission/); assert.ok(C.bkLocal().next >= clock.t + 14 * 60e3); assert.equal(files.size, 1);
  assert.match(C.backupSettingsHtml(), /Allow access/, 'with a button that is a click'); const m = await C.backupRun({ manual: true }); assert.equal(m.ok, true, 'the click grants it and the backup is made'); assert.equal(files.size, 2);
  const ls = await C.BK_DEST.folder.list(); assert.equal(ls.length, 2); assert.ok((await C.backupParse(await C.BK_DEST.folder.get(ls[0]))).tasks.length >= 1, 'a listed backup reads back');
}

/* ---------- 11. phones and tablets, and “off” ---------- */
{
  const T7 = fakeTauri(), P = mk(T7); P.__run("navigator.userAgent = 'Mozilla/5.0 (Linux; Android 14; Pixel) AppleWebKit/537.36'"); const s = P.backupSupport(); assert.equal(s.ok, false); assert.equal(s.kind, 'mobile'); assert.match(s.why, /Google Drive, OneDrive or Dropbox/, 'it says what to use instead');
  P.backupSettingsChange({ dataset: { bk: 'dest' }, value: 'folder' }, null); await idle(P); assert.equal(T7.opened, undefined, 'no folder picker is opened where it cannot work'); assert.match(P.backupSettingsHtml(), /do not let an app write to a folder/);
  const Q = mk(T7); P.__run("navigator.userAgent = ''"); await on(Q, T7); assert.equal(mine(T7).length, 1); Q.backupSettingsChange({ dataset: { bk: 'dest' }, value: 'none' }, null); assert.equal(Q.bkLocal().on, false); assert.match(Q.backupSettingsHtml(), /<b>off<\/b>/); tick(5 * D); await Q.backupTick(); assert.equal(mine(T7).length, 1, 'switched off means nothing more is written');
  const forget = Q.backupSettingsAct('bk-pick', {}, null); assert.equal(forget, false, 'with nothing selected there is nothing to pick');
}

/* ---------- 12. only the preferences travel; a new device stays off; restoring never switches it on ---------- */
{
  const srv = await davServer(), dev = f => { const a = makeApp({ store: {}, indexedDB: fakeIndexedDB() }); Object.assign(a.Sync.cfg, { provider: 'webdav', auto: false, webdav: { url: srv.url(), folder: f, user: 'me', pass: 'secret' } }); return a; };
  const X = dev('BkSync'), Y = dev('BkSync'), TX = fakeTauri('/x'); X.win.__TAURI__ = TX; addTask(X, 'a'); await on(X, TX); X.backupSettingsChange({ dataset: { bk: 'freq' }, value: '6h' }, null); X.backupSettingsChange({ dataset: { bk: 'keep' }, value: '50' }, null);
  await X.syncNow(true); await Y.syncNow(true); assert.equal(Y.Sync.state, 'ok', Y.Sync.msg);
  assert.equal(Y.S.settings.backup.freq, '6h', 'how often follows you'); assert.equal(Y.S.settings.backup.keep, 50, 'and how many'); assert.equal(Y.bkLocal().on, false, 'but the other device does NOT start backing up'); assert.equal(Y.bkLocal().dest, 'none'); assert.equal(Y.bkLocal().dir, '');
  const file = srv.files.get('/dav/BkSync/opentick.json').body; assert.ok(!file.includes('/x"') && !file.includes('"dir"') && !file.includes('opentick-backup-'), 'where the backups go is not in the sync file');
  // restoring a backup file that came from a device that had backups on does not switch them on here
  const backup = J(JSON.parse(X.exportBody())); backup.settings.backup = { on: true, dest: 'folder', dir: '/evil', freq: 'hourly', keep: 10 }; const Z = mk(null); Z.replaceAll(backup); assert.equal(Z.bkLocal().on, false, 'a restore never switches backups on'); assert.equal(Z.bkLocal().dir, ''); assert.equal(Z.S.settings.backup.dir, undefined, 'and cannot smuggle a path into the data'); assert.equal(Z.S.settings.backup.on, undefined); assert.equal(Z.S.settings.backup.freq, 'hourly', 'the preference itself is restored');
  // the entry in localStorage is bounded and validated, whatever is put there
  Z.store['opentick.backup.v1'] = JSON.stringify({ on: true, dest: 'gopher', last: 'x', next: -5, err: 'e'.repeat(5000), dir: 'd'.repeat(5000) }); const c = Z.bkLocal(); assert.equal(c.on, false); assert.equal(c.dest, 'none'); assert.equal(c.last, 0); assert.equal(c.next, 0); assert.ok(c.err.length <= 400 && c.dir.length <= 1000);
  Z.store['opentick.backup.v1'] = '{not json'; assert.equal(Z.bkLocal().on, false);
}

/* ---------- 13. restoring from the folder goes through the normal import ---------- */
{
  const n = mine(T)[0], text = await A.BK_DEST.folder.get({ name: n }); assert.equal(text, T.text(n)); const d = await A.backupParse(text); assert.ok(Array.isArray(d.tasks) && Array.isArray(d.lists), 'a listed backup is a normal backup file');
  assert.equal(typeof A.importData, 'function'); assert.equal(A.importData.length, 1, 'importData takes an already-read file');
  const ok = await A.BK_DEST.folder.reveal(n); assert.equal(ok, true); assert.equal(T.revealed, '/backups/' + n, '“Show in folder” reveals the newest backup in the file manager');
}

/* ---------- 14. 0.12.0: Inside OpenTick works on EVERY device (a phone, no folder, no Tauri), is checked after writing, and can be test-restored ---------- */
{
  const P = makeApp({ store: {}, indexedDB: fakeIndexedDB() }); P.__run("navigator.userAgent = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36'");
  assert.equal(P.backupSupport().ok, false, 'a phone still has no folder to choose'); assert.equal(P.BK_DEST.app.support().ok, true, 'but it can keep backups inside the app');
  addTask(P, 'On a phone'); P.backupSettingsChange({ dataset: { bk: 'dest' }, value: 'app' }, null); await idle(P);
  let st = P.bkLocal(); assert.equal(st.dest, 'app'); assert.equal(st.on, true); assert.ok(st.last > 0 && st.file && st.size > 100, 'the first backup was made at once'); assert.ok(/^[0-9a-f]{64}$/.test(st.hash), 'with its checksum');
  assert.equal((await P.BK_DEST.app.list()).length, 1);
  const text = await P.BK_DEST.app.get({ name: st.file }); assert.equal(await P.sha256hex(text), st.hash, 'the stored copy is exactly what was made'); assert.ok(J(JSON.parse(text)).tasks.some(t => t.title === 'On a phone'));
  // schedule: nothing changed -> skipped; a change after the interval -> a new file; retention keeps the newest N
  tick(2 * D); let r = await P.backupRun({}); assert.equal(r.skipped, 'unchanged', 'nothing changed: no copy'); for (let i = 0; i < 12; i++) { tick(D); addTask(P, 'more ' + i); r = await P.backupRun({}); assert.equal(r.ok, true); }
  P.S.settings.backup = P.backupNorm({ keep: 10 }); tick(D); addTask(P, 'last'); await P.backupRun({}); const files = (await P.BK_DEST.app.list()).map(f => f.name).sort(); assert.equal(files.length, 10, 'keeps the newest 10'); assert.equal(files[files.length - 1], P.bkLocal().file);
  // a restore test passes, and says what is in the backup, and changes nothing
  const before = JSON.stringify(P.S.tasks); let t = await P.backupRestoreTest({}); assert.equal(t.ok, true, t.msg); assert.ok(/can be restored/.test(t.msg) && /tasks/.test(t.msg)); assert.equal(JSON.stringify(P.S.tasks), before, 'a test restores nothing'); assert.equal(P.bkLocal().testOk, true);
  // a copy that was damaged afterwards is found by the test (its checksum no longer matches), and the weekly drill finds it too
  const newest = P.bkLocal().file; await P.__run(`idb('readwrite', s => s.put({ text: ${JSON.stringify(text.slice(0, 40))}, size: 40, at: 1 }, 'bk:' + ${JSON.stringify(newest)}))`);
  t = await P.backupRestoreTest({}); assert.equal(t.ok, false, 'a damaged copy is reported'); assert.ok(/checksum|not readable/.test(t.msg), t.msg); assert.equal(P.bkLocal().testOk, false);
  // a write that does not read back as written is removed and never counts (nothing older is deleted)
  const keep = (await P.BK_DEST.app.list()).length; const realPut = P.BK_DEST.app.put; P.BK_DEST.app.put = async function (name, tx) { await realPut.call(this, name, tx.slice(0, tx.length - 7)); return { size: tx.length }; };
  tick(D); addTask(P, 'will not verify'); r = await P.backupRun({ manual: true }); assert.equal(r.ok, false); assert.ok(/checksum/.test(r.error), r.error); assert.equal((await P.BK_DEST.app.list()).length, keep, 'the bad copy was removed and the old ones are all still there'); P.BK_DEST.app.put = realPut;
  // encrypted: sealed with the passphrase, never plain, and the restore drill without the key says so instead of asking
  const E = makeApp({ store: {}, indexedDB: fakeIndexedDB() }); E.__run("navigator.userAgent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit/605.1.15'"); addTask(E, 'Secret thing'); await E.vaultEnable(PASS, { local: false, backup: true, sync: false }, {}); await E.vDrain();
  E.backupSettingsChange({ dataset: { bk: 'dest' }, value: 'app' }, null); await idle(E); const f = E.bkLocal().file; assert.ok(/-encrypted\.json$/.test(f), f); assert.ok(!(await E.BK_DEST.app.get({ name: f })).includes('Secret thing'), 'the text of a task is not in an encrypted copy');
  const key = E.Vault.key; E.Vault.key = null; t = await E.backupRestoreTest({ silent: true }); assert.equal(t.ok, true); assert.equal(t.partial, true, 'checksum fine, not opened'); assert.ok(/passphrase/.test(t.msg)); assert.equal(E.bkLocal().testOk, false, 'a partial check is not recorded as a full pass'); E.Vault.key = key;
  t = await E.backupRestoreTest({ silent: true }); assert.equal(t.ok, true); assert.ok(/can be restored/.test(t.msg), 'with the key in memory the drill opens it too');
  // where it goes is this device's own, and the panel says what it can and cannot do
  assert.ok(!JSON.stringify(J(P.snapshot())).includes('"dest":"app"'), 'the destination is not in what sync carries'); const html = P.bkPanelHtml(); assert.ok(/kept <b>inside OpenTick<\/b>/.test(html) && /Save a copy/.test(html) && /Test restore/.test(html), 'the page says where the copies live, and offers the test and a copy outside the app');
}
console.log('automatic backup tests passed (names, schedule, overdue on launch, atomic writes, retention, encryption never silently plain, empty guard, unreachable folder, window lock, browser permissions, mobile limits, device-only state)');
process.exit(0);
