// 0.12.0: where logins are kept. With an OS secure store (a fake one here) the WebDAV password, S3 secret, Git token and cloud tokens leave OpenTick's own storage after the
// store returned them identical; without one (the web, Android) they are sealed with a key of this device; with the device passphrase on, with that.
import assert from 'node:assert/strict';
import { makeApp, fakeIndexedDB } from './harness.mjs';
const J = o => JSON.parse(JSON.stringify(o)), wait = ms => new Promise(r => setTimeout(r, ms));
function fakeOs({ fail = false } = {}) {
  const m = new Map(), T = { m, calls: [], fail };
  T.core = { async invoke(cmd, a) { T.calls.push(cmd); if (cmd === 'secret_probe') return T.fail ? 'unavailable' : 'os'; if (T.fail) throw new Error('unavailable'); if (!/^opentick\.[A-Za-z0-9._:-]{1,70}$/.test(a.name)) throw new Error('bad-name'); if (cmd === 'secret_set') { m.set(a.name, a.value); return null; } if (cmd === 'secret_get') return m.has(a.name) ? m.get(a.name) : null; if (cmd === 'secret_delete') { m.delete(a.name); return null; } throw new Error('?'); } };
  return T;
}
const boot = (store, T, db = fakeIndexedDB()) => { const A = makeApp({ store, indexedDB: db }); A.db = db; if (T) A.win.__TAURI__ = T; return A; };
const raw = A => JSON.stringify(A.store);
const none = (text, ...words) => words.every(w => !text.includes(w));
const PASS = 'correct horse battery staple';
const login = A => { Object.assign(A.Sync.cfg, { provider: 'webdav' }); A.Sync.cfg.webdav.url = 'https://dav.example/x'; A.Sync.cfg.webdav.pass = 'hunter2'; A.Sync.cfg.s3.secret = 'S3SECRET'; A.Sync.cfg.git.token = 'ghp_TOKEN'; };
const logins = A => [A.Sync.cfg.webdav.pass, A.Sync.cfg.s3.secret, A.Sync.cfg.git.token];

/* the web / Android: no OS store, so a key of this device’s own seals the logins */
{
  const store = {}, A = boot(store, null); await A.secretInit(); assert.equal(A.secretOs(), false); assert.match(A.secretWhere(), /encrypted with a key kept on this device/);
  login(A); A.saveSyncCfg(); await A.syncSecretsDrain();
  assert.ok(none(raw(A), 'hunter2', 'S3SECRET', 'ghp_TOKEN'), 'none of the three is readable'); assert.equal(JSON.parse(store['opentick.sync.v1.sec']).dev, 1);
  assert.equal(JSON.parse(store['opentick.sync.v1']).webdav.url, 'https://dav.example/x', 'the rest of the settings are where they were');
  const B = boot(store, null, A.db); assert.deepEqual(logins(B), ['', '', '']); await B.secretInit(); await B.syncSecretsBoot(); assert.deepEqual(logins(B), ['hunter2', 'S3SECRET', 'ghp_TOKEN'], 'the next start reads them');
  B.disconnectSync(); await B.syncSecretsDrain(); assert.equal(store['opentick.sync.v1.sec'], undefined, 'disconnecting removes them');
}
/* an upgrade: what 0.12.0 and earlier left readable is sealed at the next start, and nothing is lost on the way */
{
  const store = {}, old = boot({}, null); login(old);
  store['opentick.sync.v1'] = JSON.stringify(old.Sync.cfg);
  store['opentick.cred.ntfy'] = JSON.stringify({ plain: { token: 'old-token' } });
  const A = boot(store, null); await A.secretInit(); assert.deepEqual(logins(A), ['hunter2', 'S3SECRET', 'ghp_TOKEN']);
  A.saveSyncCfg(); assert.ok(store['opentick.sync.v1'].includes('hunter2'), 'the readable copy stays until the sealed one is written'); await A.syncSecretsDrain();
  await A.syncSecretsBoot(); await A.credReseal();
  assert.ok(none(raw(A), 'hunter2', 'S3SECRET', 'ghp_TOKEN', 'old-token'), 'nothing readable is left');
  const B = boot(store, null, A.db); await B.secretInit(); await B.syncSecretsBoot(); assert.deepEqual(logins(B), ['hunter2', 'S3SECRET', 'ghp_TOKEN']); assert.deepEqual(J(await B.credGet('ntfy')), { token: 'old-token' });
}
/* the key is gone (the database was cleared): the login is asked for again, and a new one can be saved */
{
  const store = {}, A = boot(store, null); login(A); A.saveSyncCfg(); await A.syncSecretsDrain(); await A.credPut('ntfy', { token: 't1' });
  const B = boot(store, null); await B.secretInit(); await B.syncSecretsBoot(); assert.deepEqual(logins(B), ['', '', '']); assert.equal(await B.credGet('ntfy'), null);
  B.Sync.cfg.webdav.pass = 'typed-again'; B.saveSyncCfg(); await B.syncSecretsDrain(); const C = boot(store, null, B.db); await C.syncSecretsLoad(); assert.equal(C.Sync.cfg.webdav.pass, 'typed-again');
}
/* no encryption at all (plain http from another machine): the logins stay as before, so sync still works, and Settings says so */
{
  const store = {}, A = makeApp({ store }); await A.secretInit(); assert.match(A.secretWhere(), /readable: this browser offers no encryption/);
  login(A); A.saveSyncCfg(); await A.syncSecretsDrain(); assert.equal(await A.credPut('ntfy', { token: 'http-token' }), 'local'); await A.credReseal();
  const B = makeApp({ store }); await B.secretInit(); await B.syncSecretsBoot(); assert.deepEqual(logins(B), ['hunter2', 'S3SECRET', 'ghp_TOKEN']); assert.deepEqual(J(await B.credGet('ntfy')), { token: 'http-token' });
}
/* a desktop app: the login moves into the store, and OpenTick's own storage no longer has it */
const T = fakeOs();
{
  const A = boot({}, T); await A.secretInit(); assert.equal(A.secretOs(), true);
  login(A); A.saveSyncCfg(); await A.syncSecretsDrain();
  assert.ok(none(raw(A), 'hunter2', 'S3SECRET', 'ghp_TOKEN'), 'none of the three is in OpenTick’s own storage'); assert.equal(A.store['opentick.sync.v1.sec'], '{"os":1}');
  assert.ok(T.m.get('opentick.sync.logins').includes('hunter2'), 'they are in the OS store');
  A.__run("CL.tok.gdrive = { access: 'ACCESSTOKEN', refresh: 'REFRESHTOKEN', exp: Date.now() + 1e6 }; CL.secOk = true; cloudSave();"); await A.cloudDrain();
  assert.ok(!raw(A).includes('REFRESHTOKEN'), 'the cloud tokens left it too'); assert.ok([...T.m.values()].some(v => v.includes('REFRESHTOKEN')));
}
/* the next start: the logins come back from the store before they are used */
{
  const T = fakeOs(), store = {}; const A = boot(store, T); // (a store of its own: the device above is still running and would write to a shared one)
  await A.secretInit(); A.Sync.cfg.webdav.pass = 'pw-2'; A.saveSyncCfg(); await A.syncSecretsDrain();
  const B = boot(store, T); assert.equal(B.Sync.cfg.webdav.pass, '', 'at the very start the password is not in OpenTick’s storage'); await B.secretInit(); await B.syncSecretsBoot(); assert.equal(B.Sync.cfg.webdav.pass, 'pw-2', 'it came back from the store'); B.saveSyncCfg(); await B.syncSecretsDrain(); assert.ok(!JSON.stringify(B.store).includes('pw-2'), 'and is still not in OpenTick’s storage after a save');
  // clearing the password removes it from the store too
  B.Sync.cfg.webdav.pass = ''; B.saveSyncCfg(); await B.syncSecretsDrain(); assert.ok(![...T.m.values()].some(v => v.includes('pw-2')), 'a cleared login is cleared from the store'); assert.equal(B.store['opentick.sync.v1.sec'], undefined);
}
/* a store that does not answer: the login is sealed here instead, never left readable, never lost */
{
  const bad = fakeOs({ fail: true }), store = {}, A = boot(store, bad); await A.secretInit(); assert.equal(A.secretOs(), false, 'a store that fails its probe is not used'); A.Sync.cfg.webdav.pass = 'keep-me'; A.saveSyncCfg(); await A.syncSecretsDrain(); assert.ok(!raw(A).includes('keep-me'));
  const flaky = fakeOs(), fs = {}, F = boot(fs, flaky); await F.secretInit(); flaky.fail = true; F.Sync.cfg.webdav.pass = 'still-here'; F.saveSyncCfg(); await F.syncSecretsDrain(); assert.ok(!raw(F).includes('still-here')); assert.equal(await F.credPut('ntfy', { token: 'flaky-token' }), 'local');
  const G = boot(fs, flaky, F.db); await G.secretInit(); await G.syncSecretsBoot(); assert.equal(G.Sync.cfg.webdav.pass, 'still-here'); assert.deepEqual(J(await G.credGet('ntfy')), { token: 'flaky-token' });
}
/* a desktop upgrade: a readable entry moves into the store */
{
  const T4 = fakeOs(), store = { 'opentick.cred.ntfy': JSON.stringify({ plain: { token: 'desk-token' } }) }, A = boot(store, T4); await A.credReseal();
  assert.equal(store['opentick.cred.ntfy'], '{"os":1}'); assert.ok(T4.m.get('opentick.cred.ntfy').includes('desk-token')); assert.deepEqual(J(await A.credGet('ntfy')), { token: 'desk-token' });
}
/* device passphrase on: the sealed path wins and is unchanged */
{
  const T2 = fakeOs(), A = boot({}, T2); await A.secretInit(); A.Sync.cfg.webdav.pass = 'sealed-pw'; await A.vaultEnable(PASS, { local: true, backup: false, sync: false }, {}); await A.vDrain(); A.saveSyncCfg(); await A.syncSecretsDrain();
  assert.ok(!raw(A).includes('sealed-pw'), 'sealed, as before'); assert.notEqual(A.store['opentick.sync.v1.sec'], '{"os":1}'); assert.equal([...T2.m.keys()].filter(k => /sync/.test(k)).length, 0, 'nothing went to the OS store');
}
/* the saved logins of backup servers, the notifier and calendars follow the device passphrase when it is turned on and off */
for (const os of [null, fakeOs()]) {
  const store = {}, A = boot(store, os); await A.credPut('bk-webdav', { pass: 'dav-pw' }); const entry = () => store['opentick.cred.bk-webdav'];
  await A.vaultEnable(PASS, { local: true, backup: false, sync: false }, {}); await A.vDrain();
  assert.ok(JSON.parse(entry()).vid, 'turning encryption on seals the login saved before it with the passphrase'); assert.ok(none(raw(A), 'dav-pw')); if (os) assert.equal(os.m.has('opentick.cred.bk-webdav'), false, 'and takes it out of the OS store');
  assert.deepEqual(J(await A.credGet('bk-webdav')), { pass: 'dav-pw' });
  await A.credPut('ci-later', { pass: 'later-pw' }); await A.vaultDisable(); await A.vDrain();
  assert.ok(none(raw(A), 'dav-pw', 'later-pw')); assert.equal(entry(), os ? '{"os":1}' : entry()); if (!os) assert.equal(JSON.parse(entry()).dev, 1);
  assert.deepEqual(J(await A.credGet('bk-webdav')), { pass: 'dav-pw' }, 'turning it off keeps the login'); assert.deepEqual(J(await A.credGet('ci-later')), { pass: 'later-pw' });
}
/* encryption already on, a readable login left by 0.12.0: sealed once unlocked, left alone while locked */
{
  const store = {}, A = boot(store, null); await A.vaultEnable(PASS, { local: true, backup: false, sync: false }, {}); await A.vDrain();
  store['opentick.cred.ntfy'] = JSON.stringify({ plain: { token: 'stray-token' } });
  const L = boot(store, null, A.db); await L.vaultStart(); await L.credReseal(); assert.ok(store['opentick.cred.ntfy'].includes('stray-token'), 'locked: nothing is rewritten');
  await A.credReseal(); assert.ok(JSON.parse(store['opentick.cred.ntfy']).vid && none(raw(A), 'stray-token'));
  await A.credWipeAll(); assert.equal(store['opentick.cred.ntfy'], undefined, 'erasing the vault erases the saved logins');
}
/* a login replaced while an old entry is being sealed stays replaced */
{
  const store = { 'opentick.cred.ntfy': JSON.stringify({ plain: { token: 'before' } }) }, A = boot(store, null);
  await Promise.all([A.credReseal(), A.credPut('ntfy', { token: 'after' }), A.credReseal()]); assert.deepEqual(J(await A.credGet('ntfy')), { token: 'after' });
}
/* new credentials (backup servers, the notifier, calendars): the same rule */
{
  const T3 = fakeOs(), A = boot({}, T3); assert.equal(await A.credPut('ntfy', { token: 'tk_secret' }), 'os'); assert.ok(!raw(A).includes('tk_secret')); assert.deepEqual(J(await A.credGet('ntfy')), { token: 'tk_secret' }); await A.credDrop('ntfy'); assert.equal(await A.credGet('ntfy'), null); assert.equal(T3.m.size, 0);
  const W = boot({}, null); assert.equal(await W.credPut('ntfy', { token: 'web-token' }), 'local'); assert.ok(!raw(W).includes('web-token')); assert.deepEqual(J(await W.credGet('ntfy')), { token: 'web-token' });
  assert.equal(await A.secretGet('not-ours'), null, 'only opentick.* names reach the store');
}
/* the Sync dialog opened before the logins could be read (a locked keychain, a database that did not answer) never forgets them */
const flaky = () => { const real = fakeIndexedDB(), db = { fail: false, open() { if (!db.fail) return real.open(); const o = {}; setTimeout(() => { o.error = new Error('UnknownError'); if (o.onerror) o.onerror(); }, 0); return o; } }; return db; };
const draft = (A, over = {}) => { const c = A.Sync.cfg, d = { provider: c.provider, auto: false, webdav: { ...c.webdav }, file: { ...c.file }, git: { ...c.git }, s3: { ...c.s3 } }; d.was = { webdav: { pass: d.webdav.pass }, git: { token: d.git.token }, s3: { secret: d.s3.secret } }; return Object.assign(d, over); }; // what openSync() builds
const saved = async (store, db, T) => { const A = boot(store, T, db); await A.secretInit(); login(A); A.saveSyncCfg(); await A.syncSecretsDrain(); return A; };
const start = async (store, db, T) => { const A = boot(store, T, db); await A.secretInit(); await A.syncSecretsBoot(); return A; };
{
  const store = {}, db = fakeIndexedDB(), T = fakeOs(); await saved(store, db, T);
  T.fail = false; const probe = T.core.invoke; T.core.invoke = async (cmd, a) => { if (cmd === 'secret_get' && T.locked) throw new Error('locked'); return probe(cmd, a); };
  T.locked = true; const B = await start(store, db, T), d = draft(B); assert.equal(d.webdav.pass, '');
  T.locked = false; await B.connectSync(d); await B.syncSecretsDrain();
  assert.deepEqual(logins(await start(store, db, T)), ['hunter2', 'S3SECRET', 'ghp_TOKEN'], 'saving only "Sync automatically" keeps all three');
}
{
  const store = {}, db = flaky(); await saved(store, db, null); const entry = store['opentick.sync.v1.sec'];
  db.fail = true; const B = await start(store, db, null), d = draft(B, { provider: 'git' }); d.git = { ...d.git, repo: 'me/data', token: 'ghp_NEW' };
  assert.equal(await B.connectSync(d), false, 'the others cannot be read, so they are not written over'); assert.equal(store['opentick.sync.v1.sec'], entry);
  db.fail = false; assert.equal(await B.connectSync(d), true); await B.syncSecretsDrain();
  assert.deepEqual(logins(await start(store, db, null)), ['hunter2', 'S3SECRET', 'ghp_NEW'], 'once they can be read, only the typed one changes');
}
/* one moment without the key database never turns a protected login into a readable one */
{
  const store = {}, db = flaky(), A = await saved(store, db, null); await A.credPut('ntfy', { token: 'tk_first' });
  const entry = store['opentick.sync.v1.sec'], cred = store['opentick.cred.ntfy'];
  db.fail = true; A.saveSyncCfg(); await A.syncSecretsDrain(); A.Sync.cfg.webdav.pass = 'hunter3'; A.saveSyncCfg(); await A.syncSecretsDrain();
  assert.equal(await A.credPut('ntfy', { token: 'tk_second' }), ''); db.fail = false;
  assert.ok(none(raw(A), 'hunter2', 'hunter3', 'ghp_TOKEN', 'S3SECRET', 'tk_first', 'tk_second'), 'nothing readable');
  assert.deepEqual([store['opentick.sync.v1.sec'], store['opentick.cred.ntfy']], [entry, cred], 'what was stored before stays');
  A.saveSyncCfg(); await A.syncSecretsDrain(); assert.equal((await start(store, db, null)).Sync.cfg.webdav.pass, 'hunter3', 'the next save stores the new one');
}
/* turning encryption off while the key database does not answer keeps the logins */
{
  const store = {}, db = flaky(), A = await saved(store, db, null); await A.credPut('ntfy', { token: 'tk_first' }); await A.vaultEnable(PASS, { local: true }); await A.syncSecretsDrain();
  db.fail = true; try { await A.vaultDisable(); } catch (e) { /* the database is also where the vault forgets its remembered key */ } await A.syncSecretsDrain(); db.fail = false;
  const B = await start(store, db, null); assert.deepEqual(logins(B), ['hunter2', 'S3SECRET', 'ghp_TOKEN']); assert.deepEqual(J(await B.credGet('ntfy')), { token: 'tk_first' });
  await B.credReseal(); assert.ok(none(raw(B), 'hunter2', 'ghp_TOKEN', 'S3SECRET', 'tk_first'), 'sealed again once the database answers');
}
console.log('secret store tests passed (nothing readable where the device can prevent it, upgrades from readable entries, OS store, device passphrase on and off, lost key, plain http)');
process.exit(0);
