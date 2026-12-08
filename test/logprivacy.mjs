// The diagnostic log, end to end (0.10.1): the app is used for real at the most detailed level (encryption with a passphrase, a WebDAV sync with a password, a cloud
// sign-in and backup with tokens, a pack, an import, a wrong passphrase) and afterwards NOTHING secret and NOTHING the person wrote may be anywhere in the log,
// while what an engineer needs (what happened, in which area, with which outcome) is. A log that is useful but leaks is worse than none, so this is the test that
// matters most for the log.
import assert from 'node:assert/strict';
import { makeApp, fakeIndexedDB, clock } from './harness.mjs';
import { davServer } from './dav-mock.mjs';
import { cloudServer } from './cloud-mock.mjs';

const PASS = 'zebra-Quartz-9931-passphrase', WRONG = 'wrong-Mango-4417-guess', DAVPW = 'dav-Pw-7782-hidden', J = o => JSON.parse(JSON.stringify(o));
const dav = await davServer({ user: 'me', pass: DAVPW }), cloud = await cloudServer();
const store = {}, indexedDB = fakeIndexedDB(), A = makeApp({ store, indexedDB }); cloud.endpoints(A);
const opened = []; A.__mock('openExternal', u => { opened.push(u); });
A.ev(`globalThis.location = { protocol: 'https:', origin: 'https://opentick.example', pathname: '/app/', search: '', hash: '', assign(u) { globalThis.__assigned = u; } }; globalThis.history = { replaceState() {} };`);
const idle = async () => { for (let i = 0; i < 600 && A.BK.busy; i++) await new Promise(r => setTimeout(r, 5)); await new Promise(r => setTimeout(r, 40)); };
const must = []; // what has to be written down by the end (the events an engineer needs)

// the most detailed level, and the person's own words in everything
A.__run(`lgSetCfg({ level: 'trace' })`);
const W = s => 'PRIVATE-' + s + '-8e2d';
A.S.tasks.push(A.newTask({ title: W('task title'), notes: W('task notes') }));
A.S.notes.push(A.newNote({ title: W('note title'), body: W('note body') }));
A.S.contacts.push(A.ctNormalise({ id: 'ct-p', name: W('contact'), emails: [{ l: 'Work', v: 'private.person@example.org' }] }));
A.flush();

/* ---------- encryption ---------- */
const rec = await A.vaultEnable(PASS, { local: true, backup: true, sync: true }, {}); await A.vDrain();
const RECOVERY = typeof rec === 'string' ? rec : (rec && (rec.recovery || rec.rk || rec.key)) || '';
must.push([/encryption turned on/, 'encryption turned on']);

/* ---------- a wrong passphrase, then the right one, through the real unlock path ---------- */
A.__run(`Vault.locked = true; Vault.key = null; Vault.keys.clear();`);
try { await A.vaultUnlockWith('p', WRONG); } catch (e) { /* the screen shows the error; the log is what is checked */ }
try { await A.vaultUnlockWith('p', PASS); } catch (e) { /* ditto */ }
must.push([/unlock failed.*passphrase/, 'a failed unlock, naming only how it was tried'], [/unlocked.*passphrase/, 'an unlock']);
A.__run(`Vault.locked = false;`); await A.vaultUnlockWith('p', PASS).catch(() => {}); // (idempotent: leaves the app usable if the first path already worked)

/* ---------- WebDAV sync with a password ---------- */
Object.assign(A.Sync.cfg, { provider: 'webdav', auto: false, webdav: { url: dav.url(), folder: 'OpenTick', user: 'me', pass: DAVPW } });
await A.syncNow(true); assert.equal(A.Sync.state, 'ok', A.Sync.msg);
must.push([/sync started/, 'sync started'], [/sync finished/, 'sync finished']);
// and a sync that fails, to a web address that carries a password in it
Object.assign(A.Sync.cfg, { webdav: { url: `http://me:${DAVPW}@127.0.0.1:1/dav`, folder: 'OpenTick', user: 'me', pass: DAVPW } });
await A.syncNow(true).catch(() => {});
Object.assign(A.Sync.cfg, { webdav: { url: dav.url(), folder: 'OpenTick', user: 'me', pass: DAVPW } });

/* ---------- a cloud sign-in and a backup to it ---------- */
A.bkPut({ dest: 'onedrive', on: true }); A.cloudChange({ dataset: { cl: 'cid' }, value: 'test-client-onedrive' }, null);
A.ev('globalThis.__assigned = null'); assert.equal(await A.BK_DEST.onedrive.pick(true), 'pending');
const url = opened.at(-1) || A.ev('globalThis.__assigned'); assert.ok(url, 'the sign-in address was opened');
const { code, state } = cloud.authorise('onedrive', url);
const tokens = []; { const f = await A.oaFinish({ code, state }); assert.equal(f.ok, true, f.error); }
{ const t = J(A.ev('CL.tok.onedrive')); tokens.push(t.access, t.refresh); }
A.bkPut({ last: 0, next: 0 }); { const r = await A.backupRun({ manual: true }); assert.equal(r.ok, true, r.error); } await idle();
cloud.revoke && cloud.revoke('onedrive'); // (nothing to do if the mock has no switch for it)
await A.cloudDisconnect('onedrive');
// a forged return, and one whose code is refused
{ const f = await A.oaFinish({ code: 'FORGED-CODE-5521', state: 'FORGED-STATE-9087' }); assert.equal(f.ignored, true); }
must.push([/sign-in started/, 'sign-in started'], [/signed in/, 'signed in'], [/backup written/, 'a backup was written'], [/disconnected/, 'disconnect'], [/sign-in link was ignored/, 'a forged return was noted']);

/* ---------- packs and import ---------- */
const pack = { opentick: 'pack', format: 1, id: 'priv-local-pack', name: W('pack name'), version: '1.0.0', author: W('author'),
  sections: [{ key: 's1', name: W('section name'), icon: 'book-open', fields: [{ key: 'f', name: W('field'), type: 'text' }], entries: [{ key: 'e1', title: W('entry title'), vals: { f: W('entry value') } }] }] };
A.packInstall(A.packParse(JSON.stringify(pack)).pack);
A.packInstall(A.packParse(JSON.stringify({ ...pack, id: 'lib-public-pack', name: 'Public pack' })).pack, { kind: 'library', code: 'ABCD' });
must.push([/pack added.*"source":"file"/, 'a local pack was added'], [/pack added.*lib-public-pack/, 'a library pack is named (its id is public)']);
A.importApply({ lists: new Map([['k', { path: [W('import list')], tasks: [{ title: W('import task'), notes: W('import notes') }] }]]), notes: [{ title: W('import note'), body: W('import body') }] }, { source: 'TickTick' });
must.push([/import applied/, 'an import']);

/* ---------- read the log back and check it ---------- */
const text = await A.__run('lgReadAll()');
assert.ok(text.length > 800, 'the log has something in it: ' + text.length);
const forbidden = [PASS, WRONG, DAVPW, ...tokens, 'FORGED-CODE', 'FORGED-STATE', code, state, 'PRIVATE-', 'private.person', 'priv-local-pack', 'test-client-onedrive'];
if (RECOVERY && RECOVERY.length > 8) forbidden.push(RECOVERY);
for (const bad of forbidden) { assert.ok(bad && bad.length > 3); assert.equal(text.includes(bad), false, `“${bad}” must not be anywhere in the log`); }
for (const [re, what] of must) assert.match(text, re, 'the log says: ' + what);
// nothing from the sync file, and no address with credentials in it
assert.equal(/https?:\/\/[^\s/]*:[^\s/@]*@/.test(text), false, 'no address with a password in it');
assert.equal(/[A-Za-z0-9+/=_-]{40,}/.test(text.replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z/g, '')), false, 'no long opaque string (a key, token or envelope) anywhere');
// every line has the same shape, so it can be read and filtered
for (const l of text.split('\n').filter(x => x && !x.startsWith('---'))) assert.match(l, /^\d{4}-\d{2}-\d{2}T[\d:.]+Z (ERROR|WARN|INFO|DEBUG|TRACE) +\[[a-z]+\] /, 'line shape: ' + l.slice(0, 80));
console.log('log privacy test passed (' + text.split('\n').length + ' lines read back; encryption, wrong passphrase, WebDAV sync incl. a failing address with a password, cloud sign-in + backup + disconnect + forged return, packs, import: no secret and no text of the person anywhere; the events an engineer needs are all there)');
dav.server.close(); cloud.close(); process.exit(0);
