// The 3-2-1 plan (0.12.0): extra places for backups, the check, roles, retention per role, failure isolation and retry, dry run, restore tests, and what stays on this device.
import assert from 'node:assert/strict';
import { makeApp, fakeIndexedDB, clock } from './harness.mjs';
import { davServer } from './dav-mock.mjs';
import { s3Server } from './s3-mock.mjs';
const J = o => JSON.parse(JSON.stringify(o)), PASS = 'correct horse battery staple', D = 86400e3, MIN = 60e3, OURS = /^opentick-backup-\d{4}-\d{2}-\d{2}_\d{6}(-encrypted)?\.json$/;
const mk = () => { const store = {}, indexedDB = fakeIndexedDB(), A = makeApp({ store, indexedDB }); A.indexedDB = indexedDB; return A; };
const addTask = (A, title) => { A.S.tasks.push(A.newTask({ title })); A.flush(); };
const form = (A, kind, o) => { for (const [k, v] of Object.entries(o)) A.bksChange({ dataset: { bks: k, kind }, value: v }); };
const idle = async A => { for (let i = 0; i < 400 && A.BK.busy; i++) await new Promise(r => setTimeout(r, 5)); await new Promise(r => setTimeout(r, 25)); };
const dav = await davServer({ dirs: ['/dav'] }), s3 = await s3Server({ pageSize: 4 });
const davNames = () => [...dav.files.keys()].filter(p => p.startsWith('/dav/OpenTick backups/')).map(p => p.split('/').pop()).filter(n => OURS.test(n)).sort();
const s3Names = () => [...s3.objects.keys()].filter(k => k.startsWith('opentick-backups/')).map(k => k.slice(17)).filter(n => OURS.test(n)).sort();
const putDav = n => dav.files.set('/dav/OpenTick backups/' + n, { body: '{}', etag: '"s"' }), putS3 = n => s3.objects.set('opentick-backups/' + n, '{}');
const old = (n, t0 = Date.UTC(2025, 0, 1, 3)) => Array.from({ length: n }, (_, i) => `opentick-backup-${new Date(t0 + i * D).toISOString().slice(0, 10)}_030000-encrypted.json`);
const row = (o) => ({ primary: false, role: 'backup', media: 'away', immutable: false, connected: true, last: clock.t, err: '', tested: clock.t, testOk: true, on: true, good: true, keep: 0, label: o.dest, ...o });

/* ---------- 1. the check, as arithmetic ---------- */
{
  const A = mk(); const ck = rows => J(A.planCheck(rows, clock.t)), lv = (c, id) => (c.items.find(i => i.id === id) || {}).level;
  let c = ck([]); assert.equal(c.ok, false); assert.equal(c.copies, 1); assert.equal(lv(c, 'none'), 'bad');
  c = ck([row({ dest: 'app', primary: true, media: 'device' })]); assert.equal(c.ok, false); assert.equal(c.copies, 2); assert.equal(lv(c, 'copies'), 'bad'); assert.equal(lv(c, 'media'), 'bad', 'the live data and an in-app copy are the same kind of storage'); assert.equal(lv(c, 'offsite'), 'bad');
  c = ck([row({ dest: 'app', primary: true, media: 'device' }), row({ dest: 'webdav', media: 'near' }), row({ dest: 'gdrive', media: 'away' })]); assert.equal(c.ok, true, 'live data + 3 backups, 3 kinds of storage, one off-site'); assert.equal(c.copies, 4); assert.deepEqual(c.media.sort(), ['away', 'device', 'near']);
  c = ck([row({ dest: 'app', primary: true, media: 'device' }), row({ dest: 'gdrive', media: 'away' })]); assert.equal(c.copies, 3); assert.equal(c.ok, true, '3 copies, 2 kinds, 1 off-site is the rule');
  c = ck([row({ dest: 'app', primary: true, media: 'device' }), row({ dest: 'gdrive', media: 'away', role: 'mirror' })]); assert.equal(c.ok, false); assert.equal(c.copies, 2, 'a mirror is not a backup copy'); assert.equal(lv(c, 'mirror:gdrive'), 'warn');
  c = ck([row({ dest: 'app', primary: true, media: 'device' }), row({ dest: 'gdrive', media: 'away', good: false, last: 0 })]); assert.equal(c.copies, 2, 'a place that has never worked does not count');
  c = ck([row({ dest: 'app', primary: true, media: 'device' }), row({ dest: 'gdrive', media: 'away', good: false, err: 'it broke' })]); assert.equal(lv(c, 'err:gdrive'), 'bad'); assert.match(c.items.find(i => i.id === 'err:gdrive').text, /it broke/);
  c = ck([row({ dest: 'app', primary: true, media: 'device', last: clock.t - 20 * D, good: true })]); assert.equal(lv(c, 'stale:app'), 'warn', 'a daily backup that has not run for 20 days');
  c = ck([row({ dest: 'app', primary: true, media: 'device', tested: 0 })]); assert.equal(lv(c, 'test:app'), 'warn'); c = ck([row({ dest: 'app', primary: true, tested: clock.t - 40 * D })]); assert.equal(lv(c, 'test:app'), 'warn'); c = ck([row({ dest: 'app', primary: true, testOk: false, testMsg: 'changed' })]); assert.equal(lv(c, 'test:app'), 'bad');
  c = ck([row({ dest: 'app', primary: true })]); assert.equal(lv(c, 'immutable'), 'warn', 'nothing is claimed immutable unless the person says so'); c = ck([row({ dest: 'app', primary: true, immutable: true })]); assert.equal(lv(c, 'immutable'), undefined); assert.equal(c.immutable, 1);
  c = ck([row({ dest: 'app', primary: true, media: 'device' }), row({ dest: 's3', media: 'away', last: clock.t - 30 * D, role: 'archive' })]); assert.equal(lv(c, 'stale:s3'), undefined, 'an archive is monthly, so 30 days is not yet late'); c = ck([row({ dest: 'app', primary: true }), row({ dest: 's3', role: 'archive', last: clock.t - 41 * D })]); assert.equal(lv(c, 'stale:s3'), 'warn');
  c = ck([row({ dest: 's3', primary: true, connected: false, good: false })]); assert.equal(lv(c, 'conn:s3'), 'warn');
}

/* ---------- 2. places, copies, roles ---------- */
const A = mk(); addTask(A, 'Buy milk'); await A.vaultEnable(PASS, { local: false, backup: true, sync: false }, {}); await A.vDrain();
A.backupSettingsChange({ dataset: { bk: 'dest' }, value: 'app' }, null); await idle(A); assert.equal(A.bkLocal().dest, 'app'); const main1 = A.bkLocal().file; assert.ok(main1, 'the main place has its first backup');
{
  const k = J(A.planAddable()); assert.ok(k.includes('webdav') && k.includes('s3') && !k.includes('app'), 'the main place is not offered again: ' + k);
  // set up a WebDAV place as an EXTRA, through the same buttons the page has
  A.planChange({ dataset: { plan: 'add' }, value: 'webdav' }); assert.equal(A.BK.adding, 'webdav'); assert.match(A.planHtml(A.bkCfg()), /Setting up: A WebDAV server/);
  form(A, 'webdav', { url: dav.url(), user: 'me', folder: 'OpenTick backups', pass: 'secret' }); A.bksAct('bk-srv-save', {}, null);
  for (let i = 0; i < 200 && !(A.planExtras()[0] && A.planExtras()[0].last); i++) await new Promise(r => setTimeout(r, 25));
  assert.equal(A.planExtras().length, 1, 'added'); assert.equal(A.BK.adding, ''); assert.equal(A.bkLocal().dest, 'app', 'the main place is unchanged by setting up an extra');
  assert.deepEqual(davNames(), [main1], 'the newest main backup was copied to the new place straight away'); const ex = A.planExtras()[0]; assert.equal(ex.src, main1); assert.equal(ex.file, main1); assert.ok(ex.hash && ex.last > 0 && !ex.err);
  assert.equal(JSON.parse(dav.files.get('/dav/OpenTick backups/' + main1).body).enc, 1, 'the same sealed bytes: the server cannot read it');
  assert.equal(A.bkLocal().on, true);
}
{
  // the second place: S3, with a declared kind of storage
  A.BK.adding = 's3'; form(A, 's3', { endpoint: s3.opts.endpoint, region: 'us-east-1', bucket: 'bk', access: 'AKIATEST', prefix: 'opentick-backups/', pass: 'secret-key-123' }); A.bksAct('bk-srv-save', {}, null);
  for (let i = 0; i < 200 && !(A.planExtras()[1] && A.planExtras()[1].last); i++) await new Promise(r => setTimeout(r, 25));
  assert.equal(A.planExtras().length, 2); assert.deepEqual(s3Names(), [main1]);
}
{
  // both servers are on 127.0.0.1, so the default says "near": no off-site copy yet, and the page says so
  let c = J(A.planCheck()); assert.equal(c.copies, 4); assert.equal(c.offsite, 0); assert.equal(c.ok, false); assert.deepEqual(c.media.sort(), ['device', 'near']);
  A.planChange({ dataset: { plan: 'media', dest: 's3' }, value: 'away' }); c = J(A.planCheck()); assert.equal(c.ok, true, 'declare the S3 bucket as being elsewhere and the rule is met'); assert.equal(c.offsite, 1); assert.deepEqual(c.media.sort(), ['away', 'device', 'near']);
  const html = A.planHtml(A.bkCfg()); assert.match(html, /3-2-1 is met/); assert.match(html, /data-plan="role"/); assert.match(html, /Dry run/); assert.match(html, /Copy newest now/); assert.match(html, /Test restore/);
}
{
  // every new backup goes to every place, checked
  clock.t += D; addTask(A, 'two'); let r = await A.backupRun({ manual: true }); assert.equal(r.ok, true, r.error); assert.equal(r.plan.total, 2); assert.equal(r.plan.ok, 2); assert.equal(r.plan.failed, 0); const main2 = A.bkLocal().file;
  assert.deepEqual(davNames(), [main1, main2].sort()); assert.deepEqual(s3Names(), [main1, main2].sort()); assert.equal(A.bkDoneText(r), 'Backup saved to 3 places');
  assert.equal(dav.files.get('/dav/OpenTick backups/' + main2).body, s3.objects.get('opentick-backups/' + main2), 'identical bytes everywhere'); assert.equal(A.planState().hist.at(-1).results.length, 3);
  // one place failing does not fail the backup, and is retried
  dav.getHook = p => (/opentick-backup/.test(p) ? { body: 'garbage' } : null); clock.t += D; addTask(A, 'three'); r = await A.backupRun({ manual: true }); const main3 = A.bkLocal().file;
  assert.equal(r.ok, true, 'the main backup stands'); assert.equal(r.plan.failed, 1); assert.equal(r.plan.ok, 1); assert.match(A.bkDoneText(r), /1 of 3 copies failed/); assert.ok(!davNames().includes(main3), 'the bad copy was removed there'); assert.ok(s3Names().includes(main3));
  const w = A.planExtras().find(t => t.dest === 'webdav'); assert.match(w.err, /did not match/); assert.equal(w.fails, 1); assert.ok(w.next > clock.t, 'a retry is scheduled'); assert.equal(J(A.planCheck()).items.find(i => i.id === 'err:webdav').level, 'bad');
  dav.getHook = null; await A.planTick(); assert.ok(!davNames().includes(main3), 'not before the wait is over'); clock.t += 16 * MIN; await A.planTick(); await idle(A);
  assert.ok(davNames().includes(main3), 'caught up from the main place once the server answered again'); assert.equal(A.planExtras().find(t => t.dest === 'webdav').err, ''); assert.equal(A.planExtras().find(t => t.dest === 'webdav').fails, 0);
  assert.equal(A.planState().hist.at(-1).kind, 'catch-up');
  // nothing changed: the unchanged-skip path still brings a behind place up to date
  dav.files.delete('/dav/OpenTick backups/' + main3); A.planEdit(st => { st.extra.find(t => t.dest === 'webdav').src = ''; }); clock.t += D; r = await A.backupRun({}); assert.equal(r.skipped, 'unchanged'); assert.ok(davNames().includes(main3), 'a place that is behind is filled even when no new backup is needed');
}
{
  // roles: mirror follows the main place's retention, backup has its own, archive keeps for good
  A.backupSettingsChange({ dataset: { bk: 'keep' }, value: '10' }, null);
  A.planChange({ dataset: { plan: 'role', dest: 'webdav' }, value: 'mirror' }); old(12).forEach(putDav); clock.t += D; addTask(A, 'four'); let r = await A.backupRun({ manual: true }); assert.equal(r.ok, true, r.error);
  assert.equal(davNames().length, 10, 'the mirror keeps what the main place keeps'); assert.equal(J(A.planCheck()).items.find(i => i.id === 'mirror:webdav').level, 'warn');
  A.planChange({ dataset: { plan: 'keep', dest: 's3' }, value: '50' }); old(20, Date.UTC(2024, 0, 1, 3)).forEach(putS3); clock.t += D; addTask(A, 'five'); r = await A.backupRun({ manual: true }); assert.equal(r.ok, true, r.error);
  assert.ok(s3Names().length > 10 && s3Names().length <= 50, 'a backup place with its own limit keeps more than the main place: ' + s3Names().length); const n0 = s3Names().length;
  A.planChange({ dataset: { plan: 'role', dest: 's3' }, value: 'archive' }); const before = s3Names().length; clock.t += D; addTask(A, 'six'); r = await A.backupRun({ manual: true }); assert.equal(r.ok, true, r.error);
  const arch = s3Names(); assert.equal(arch.length, before, 'this month already has a copy there, so the archive adds none');
  clock.t += 40 * D; addTask(A, 'seven'); r = await A.backupRun({ manual: true }); assert.equal(r.ok, true, r.error); const later = s3Names(); assert.ok(later.length >= arch.length && arch.every(n => later.includes(n)), 'an archive never deletes'); assert.ok(later.some(n => n.slice(16, 23) === new Date(clock.t).toISOString().slice(0, 7)), 'a new month, a new copy');
}
{
  // a dry run only looks
  const puts = () => dav.log.filter(l => /^(PUT|DELETE) /.test(l)).length + s3.log.filter(l => /^(PUT|DELETE) /.test(l)).length, b = puts(), dn = davNames().length, sn = s3Names().length;
  const rows = J(await A.planDry()); assert.equal(rows.length, 3); assert.equal(puts(), b, 'no write, no delete'); assert.equal(davNames().length, dn); assert.equal(s3Names().length, sn);
  assert.ok(rows.every(r => r.actions.length || r.problems.length)); assert.match(rows.find(r => r.dest === 'webdav').actions.join(' '), /Would add opentick-backup-.*-encrypted\.json/); assert.match(rows.find(r => r.dest === 'webdav').actions.join(' '), /Would delete|Would keep/); assert.match(rows.find(r => r.dest === 's3').actions.join(' '), /Would (add|skip)/);
}
{
  // a restore test of an extra place is its own result; a damaged copy fails it
  A.planChange({ dataset: { plan: 'role', dest: 's3' }, value: 'backup' }); A.planChange({ dataset: { plan: 'role', dest: 'webdav' }, value: 'backup' }); const mainTested = A.bkLocal().tested;
  let r = await A.planTest('webdav'); assert.equal(r.ok, true, r.msg); assert.equal(A.planExtras().find(t => t.dest === 'webdav').testOk, true); assert.equal(A.bkLocal().tested, mainTested, 'the main place’s own test result is not overwritten');
  const nm = A.planExtras().find(t => t.dest === 'webdav').file; dav.files.get('/dav/OpenTick backups/' + nm).body = '{"changed":true}'; r = await A.planTest('webdav'); assert.equal(r.ok, false); assert.match(r.msg, /has changed since it was saved|not a complete|not readable/); assert.equal(A.planExtras().find(t => t.dest === 'webdav').testOk, false);
  assert.equal(J(A.planCheck()).items.find(i => i.id === 'test:webdav').level, 'bad'); assert.equal((await A.planTest('app')).ok, true);
}
{
  // sharing a login with sync is called out
  A.Sync.cfg.provider = 'webdav'; A.Sync.cfg.webdav = { url: dav.url(), user: 'me', pass: 'secret', folder: 'OpenTick' }; const c = J(A.planCheck()); assert.equal(c.items.find(i => i.id === 'shared:webdav').level, 'warn'); assert.match(c.items.find(i => i.id === 'shared:webdav').text, /same server and login as your sync/); assert.equal(c.items.some(i => i.id === 'shared:s3'), false); A.Sync.cfg.provider = '';
}
{
  // what stays here: no secrets, no addresses in the data, an export, or the diagnostics report (unless identifiers were asked for)
  const plan = A.store['opentick.plan.v1']; assert.ok(plan && !/secret|AKIA|127\.0\.0\.1/.test(plan), 'the plan holds no login and no address'); assert.ok(!A.exportBody().includes('opentick.plan') && !JSON.stringify(A.S).includes('"extra"'), 'not in the data or an export');
  const lo = A.bpDiag(false).map(x => x.join(' ')).join('\n'); assert.match(lo, /3-2-1 plan/); assert.ok(!/127\.0\.0\.1|AKIA|secret/.test(lo), 'nothing identifying in the default report'); assert.match(lo, /Backup place 3/);
  // removing a place stops copying; nothing is deleted there
  const before = s3Names().length; A.planRemove('s3'); assert.equal(A.planExtras().length, 1); assert.equal(s3Names().length, before); clock.t += D; addTask(A, 'eight'); await A.backupRun({ manual: true }); assert.equal(s3Names().length, before, 'no longer copied there');
  // the main place chosen among the extras is not an extra any more
  A.backupSettingsChange({ dataset: { bk: 'dest' }, value: 'webdav' }, null); await idle(A); assert.equal(A.planExtras().length, 0, 'the main place is never also an extra');
}
{
  // an unencrypted copy that would leave the device is refused for a remote place, and said so
  const B = mk(); addTask(B, 'x'); B.backupSettingsChange({ dataset: { bk: 'dest' }, value: 'app' }, null); await idle(B); form(B, 'webdav', { url: dav.url(), user: 'me', folder: 'Plain', pass: 'secret' }); await B.bksSave('webdav'); B.planEdit(st => { st.extra.push({ dest: 'webdav', role: 'backup', keep: 0 }); });
  clock.t += D; addTask(B, 'y'); const r = await B.backupRun({ manual: true }); assert.equal(r.ok, true); assert.equal(r.plan.failed, 1); assert.match(B.planExtras()[0].err, /must be encrypted/); assert.ok(![...dav.files.keys()].some(p => /\/Plain\/opentick-backup/.test(p)), 'nothing unencrypted left the device');
  B.planChange({ dataset: { plan: 'media', dest: 'webdav' }, value: 'away' }); assert.equal(J(B.planCheck()).items.some(i => i.id === 'plain:webdav'), true, 'and the plan warns that this off-site copy would be readable');
}
dav.server.close(); s3.server.close();
console.log('3-2-1 plan tests passed (check arithmetic, extra places, fan-out with checksums, failure isolation and retry, roles and retention, dry run, per-place restore test, shared login, device-local state)');
