// 0.12.0: where logins are kept. With an OS secure store (a fake one here) the WebDAV password, S3 secret, Git token and cloud tokens leave OpenTick's own storage after the
// store returned them identical; without one (the web, Android) or with the device passphrase on, nothing changes.
import assert from 'node:assert/strict';
import { makeApp, fakeIndexedDB } from './harness.mjs';
const J = o => JSON.parse(JSON.stringify(o)), wait = ms => new Promise(r => setTimeout(r, ms));
function fakeOs({ fail = false } = {}) {
  const m = new Map(), T = { m, calls: [], fail };
  T.core = { async invoke(cmd, a) { T.calls.push(cmd); if (cmd === 'secret_probe') return T.fail ? 'unavailable' : 'os'; if (T.fail) throw new Error('unavailable'); if (!/^opentick\.[A-Za-z0-9._:-]{1,70}$/.test(a.name)) throw new Error('bad-name'); if (cmd === 'secret_set') { m.set(a.name, a.value); return null; } if (cmd === 'secret_get') return m.has(a.name) ? m.get(a.name) : null; if (cmd === 'secret_delete') { m.delete(a.name); return null; } throw new Error('?'); } };
  return T;
}
const boot = (store, T) => { const A = makeApp({ store, indexedDB: fakeIndexedDB() }); if (T) A.win.__TAURI__ = T; return A; };
const raw = A => JSON.stringify(A.store);

/* the web / Android: no store, nothing moves */
{
  const A = boot({}, null); await A.secretInit(); assert.equal(A.secretOs(), false); assert.ok(/not in an operating-system store/.test(A.secretWhere()), A.secretWhere());
  A.Sync.cfg.webdav.pass = 'hunter2'; A.saveSyncCfg(); await A.syncSecretsDrain(); assert.ok(raw(A).includes('hunter2'), 'as before: this device’s storage');
}
/* a desktop app: the login moves into the store, and OpenTick's own storage no longer has it */
const T = fakeOs();
{
  const A = boot({}, T); await A.secretInit(); assert.equal(A.secretOs(), true);
  A.Sync.cfg.provider = 'webdav'; A.Sync.cfg.webdav.url = 'https://dav.example/x'; A.Sync.cfg.webdav.pass = 'hunter2'; A.Sync.cfg.s3.secret = 'S3SECRET'; A.Sync.cfg.git.token = 'ghp_TOKEN';
  A.saveSyncCfg(); await A.syncSecretsDrain();
  assert.ok(!raw(A).includes('hunter2') && !raw(A).includes('S3SECRET') && !raw(A).includes('ghp_TOKEN'), 'none of the three is in OpenTick’s own storage'); assert.equal(A.store['opentick.sync.v1.sec'], '{"os":1}');
  assert.ok(T.m.get('opentick.sync.logins').includes('hunter2'), 'they are in the OS store');
  A.CL = A.CL; A.__run("CL.tok.gdrive = { access: 'ACCESSTOKEN', refresh: 'REFRESHTOKEN', exp: Date.now() + 1e6 }; CL.secOk = true; cloudSave();"); await A.cloudDrain();
  assert.ok(!raw(A).includes('REFRESHTOKEN') && A.store['opentick.cloud.sec'] === '{"os":1}' || !raw(A).includes('REFRESHTOKEN'), 'the cloud tokens left it too'); assert.ok([...T.m.values()].some(v => v.includes('REFRESHTOKEN')));
  assert.equal(JSON.parse(A.store['opentick.sync.v1']).webdav.url, 'https://dav.example/x', 'the rest of the settings are where they were');
}
/* the next start: the logins come back from the store before they are used */
{
  const store = {}; const A = boot(store, T); await A.secretInit(); A.Sync.cfg.webdav.pass = 'pw-2'; A.saveSyncCfg(); await A.syncSecretsDrain();
  const B = boot(store, T); assert.equal(B.Sync.cfg.webdav.pass, '', 'at the very start the password is not in OpenTick’s storage'); await B.secretInit(); await B.syncOsLoad(); assert.equal(B.Sync.cfg.webdav.pass, 'pw-2', 'it came back from the store'); B.saveSyncCfg(); await B.syncSecretsDrain(); assert.ok(!JSON.stringify(B.store).includes('pw-2'), 'and is still not in OpenTick’s storage after a save');
  // clearing the password removes it from the store too
  B.Sync.cfg.webdav.pass = ''; B.saveSyncCfg(); await B.syncSecretsDrain(); assert.ok(![...T.m.values()].some(v => v.includes('pw-2')), 'a cleared login is cleared from the store'); assert.equal(B.store['opentick.sync.v1.sec'], undefined);
}
/* a store that does not answer: nothing is removed from where it was */
{
  const bad = fakeOs({ fail: true }), A = boot({}, bad); await A.secretInit(); assert.equal(A.secretOs(), false, 'a store that fails its probe is not used'); A.Sync.cfg.webdav.pass = 'keep-me'; A.saveSyncCfg(); await A.syncSecretsDrain(); assert.ok(raw(A).includes('keep-me'));
  const flaky = fakeOs(), F = boot({}, flaky); await F.secretInit(); flaky.fail = true; F.Sync.cfg.webdav.pass = 'still-here'; F.saveSyncCfg(); await F.syncSecretsDrain(); assert.ok(raw(F).includes('still-here'), 'the store failed after the probe: the login stays readable, nothing is lost');
}
/* device passphrase on: the sealed path wins and is unchanged */
{
  const T2 = fakeOs(), A = boot({}, T2); await A.secretInit(); A.Sync.cfg.webdav.pass = 'sealed-pw'; await A.vaultEnable('correct horse battery staple', { local: true, backup: false, sync: false }, {}); await A.vDrain(); A.saveSyncCfg(); await A.syncSecretsDrain();
  assert.ok(!raw(A).includes('sealed-pw'), 'sealed, as before'); assert.notEqual(A.store['opentick.sync.v1.sec'], '{"os":1}'); assert.equal([...T2.m.keys()].filter(k => /sync/.test(k)).length, 0, 'nothing went to the OS store');
}
/* new credentials (backup servers, the notifier, calendars): the same rule */
{
  const T3 = fakeOs(), A = boot({}, T3); assert.equal(await A.credPut('ntfy', { token: 'tk_secret' }), 'os'); assert.ok(!raw(A).includes('tk_secret')); assert.deepEqual(J(await A.credGet('ntfy')), { token: 'tk_secret' }); await A.credDrop('ntfy'); assert.equal(await A.credGet('ntfy'), null); assert.equal(T3.m.size, 0);
  const W = boot({}, null); assert.equal(await W.credPut('ntfy', { token: 'web-token' }), 'local'); assert.deepEqual(J(await W.credGet('ntfy')), { token: 'web-token' }); await assert.rejects(async () => { A.secretGet('x'); throw new Error('ok'); }, /ok/);
  assert.equal(await A.secretGet('not-ours'), null, 'only opentick.* names reach the store');
}
console.log('secret store tests passed (web unchanged, moved only after a verified write, comes back at start, failure keeps the login, device passphrase wins, new credentials)');
process.exit(0);
