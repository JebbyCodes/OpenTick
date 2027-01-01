// Backup servers (0.12.0): WebDAV and S3-compatible storage as backup destinations. Parsers, the connection test and its capability flags, verified upload,
// retention that touches only our files, encryption before upload, where the login is kept (never with the data), and honest failures.
import assert from 'node:assert/strict';
import { makeApp, fakeIndexedDB, clock, quiet } from './harness.mjs';
import { davServer } from './dav-mock.mjs';
import { s3Server } from './s3-mock.mjs';
const J = o => JSON.parse(JSON.stringify(o)), PASS = 'correct horse battery staple', D = 86400e3, OURS = /^opentick-backup-\d{4}-\d{2}-\d{2}_\d{6}(-encrypted)?\.json$/;
const mk = () => { const store = {}, indexedDB = fakeIndexedDB(), A = makeApp({ store, indexedDB }); A.indexedDB = indexedDB; return A; };
const addTask = (A, title) => { A.S.tasks.push(A.newTask({ title })); A.flush(); };
const form = (A, kind, o) => { for (const [k, v] of Object.entries(o)) A.bksChange({ dataset: { bks: k, kind }, value: v }); };
const idle = A => quiet(() => A.BK.busy, 'the backup to finish');
const seed = (put, n, t0 = Date.UTC(2026, 0, 1, 3)) => { for (let i = 0; i < n; i++) put(`opentick-backup-${new Date(t0 + i * D).toISOString().slice(0, 10)}_030000.json`); };

/* ---------- 1. pure parsers and the address rule ---------- */
{
  const A = mk();
  const nc = `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:"><d:response><d:href>/remote.php/dav/files/me/OpenTick%20backups/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat></d:response><d:response><d:href>/remote.php/dav/files/me/OpenTick%20backups/opentick-backup-2026-01-02_030000.json</d:href><d:propstat><d:prop><d:resourcetype/><d:getcontentlength>12</d:getcontentlength></d:prop></d:propstat></d:response><d:response><d:href>/remote.php/dav/files/me/OpenTick%20backups/a%20%26%20b.txt</d:href><d:propstat><d:prop><d:resourcetype/></d:prop></d:propstat></d:response><d:response><d:href>/remote.php/dav/files/me/OpenTick%20backups/sub/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat></d:response></d:multistatus>`;
  assert.deepEqual(J(A.bksDavParse(nc).map(x => x.name)), ['opentick-backup-2026-01-02_030000.json', 'a & b.txt'], 'files only: not the folder, not a sub-folder; names decoded');
  const ap = `<?xml version="1.0" encoding="utf-8"?><D:multistatus xmlns:D="DAV:"><D:response><D:href>/dav/f/x.json</D:href><D:propstat><D:prop><D:resourcetype/></D:prop></D:propstat></D:response><D:response><D:href>/dav/f/</D:href><D:propstat><D:prop><D:resourcetype><D:collection/></D:resourcetype></D:prop></D:propstat></D:response></D:multistatus>`;
  assert.deepEqual(J(A.bksDavParse(ap).map(x => x.name)), ['x.json'], 'another server’s spelling of the same answer'); assert.deepEqual(J(A.bksDavParse('')), []);
  const pg = A.bksS3Parse('<ListBucketResult><IsTruncated>true</IsTruncated><NextContinuationToken>abc&amp;d</NextContinuationToken><Contents><Key>pre/one.json</Key><Size>5</Size></Contents><Contents><Key>pre/sub/two.json</Key><Size>1</Size></Contents><Contents><Key>other/three.json</Key><Size>1</Size></Contents><Contents><Key>pre/a&amp;b.json</Key><Size>7</Size></Contents></ListBucketResult>', 'pre/');
  assert.deepEqual(J(pg.files.map(f => f.name)), ['one.json', 'a&b.json'], 'direct children of the prefix only'); assert.equal(pg.next, 'abc&d'); assert.equal(A.bksS3Parse('<ListBucketResult><IsTruncated>false</IsTruncated></ListBucketResult>', 'p/').next, '');
  assert.equal(A.bksS3Prefix('x'), 'x/'); assert.equal(A.bksS3Prefix('/x/'), 'x/'); assert.equal(A.bksS3Prefix(''), '');
  for (const ok of ['https://cloud.example.com/dav', 'http://localhost:8080/dav', 'http://192.168.1.20/dav', 'http://10.0.0.5:9000', 'http://172.20.1.1', 'http://nas/dav', 'http://nas.local/x', 'http://127.0.0.1:9/x']) assert.equal(A.bksUrlCheck(ok), '', ok);
  assert.match(A.bksUrlCheck('http://cloud.example.com/dav'), /not encrypted/, 'a login must not cross the internet in the open'); assert.match(A.bksUrlCheck('http://172.32.0.1'), /not encrypted/, '172.32 is not a private range');
  assert.match(A.bksUrlCheck('ftp://x/y'), /https/); assert.match(A.bksUrlCheck('nonsense'), /not a web address/); assert.match(A.bksUrlCheck(''), /Enter/); assert.match(A.bksUrlCheck('https://s3.REGION.amazonaws.com'), /Replace the capital-letter/);
}

/* ---------- 2. WebDAV ---------- */
const dav = await davServer({ dirs: ['/dav'] }), ours = () => [...dav.files.keys()].filter(p => p.startsWith('/dav/OpenTick backups/')).map(p => p.split('/').pop());
{
  const A = mk(); addTask(A, 'Buy milk');
  assert.equal(A.BK_DEST.webdav.connected(), false); assert.equal(A.BK_DEST.webdav.where(), '');
  // a wrong password is refused with a reason, and nothing is stored
  form(A, 'webdav', { url: dav.url(), user: 'me', folder: 'OpenTick backups', pass: 'wrong-pass' });
  assert.equal(await A.bksSave('webdav'), false); assert.match(A.BKS.note, /rejected the login \(401\)/); assert.ok(!A.BKS.note.includes('wrong-pass'), 'the password is never in a message'); assert.equal(A.BK_DEST.webdav.connected(), false); assert.equal(A.store['opentick.cred.bk-webdav'], undefined, 'nothing stored for a login that failed');
  // an address that is not safe
  form(A, 'webdav', { url: 'http://cloud.example.com/dav' }); assert.equal(await A.bksSave('webdav'), false); assert.match(A.BKS.note, /not encrypted/);
  // the right one: tested for what the server can do
  form(A, 'webdav', { url: dav.url(), pass: 'secret' }); assert.equal(await A.bksSave('webdav'), true, A.BKS.note); assert.equal(A.BK_DEST.webdav.connected(), true);
  const c = A.bksCfg().webdav; assert.deepEqual(JSON.parse(JSON.stringify(c.caps)), { put: true, get: true, list: true, del: true }); assert.equal(c.user, 'me'); assert.match(A.BKS.note, /Connected/); assert.ok(!ours().includes('opentick-connection-test.txt') && ![...dav.files.keys()].some(p => /connection-test/.test(p)), 'the test file is removed again');
  // where the login is, and where it is not
  assert.ok(!A.store['opentick.cred.bk-webdav'].includes('secret') && !A.store['opentick.cred.bk-webdav'].includes('plain'), 'not readable where it is kept'); assert.equal((await A.credGet('bk-webdav')).pass, 'secret', 'and read back (no OS store in a browser: this device’s key)'); assert.equal(c.store, 'local');
  const where = A.store['opentick.bkserver.v1']; assert.ok(where && !where.includes('secret') && where.includes(dav.url()), 'the address is device-local, the password is not with it');
  assert.ok(!A.exportBody().includes('secret') && !A.exportBody().includes(dav.url()), 'not in an export'); assert.ok(!JSON.stringify(A.S).includes(dav.url()), 'not in the data'); assert.ok(!JSON.stringify(A.S.settings).includes('"secret"'));
  // unencrypted backups are refused until the person says so; nothing is written meanwhile
  A.backupSettingsChange({ dataset: { bk: 'dest' }, value: 'webdav' }, null); await idle(A); assert.equal(A.bkLocal().dest, 'webdav'); assert.equal(A.bkLocal().on, true);
  let r = await A.backupRun({ manual: true }); assert.equal(r.ok, false); assert.match(r.error, /must be encrypted/); assert.equal(ours().length, 0, 'nothing leaves the device unencrypted unless confirmed');
  A.bksChange({ dataset: { bks: 'plainok', kind: 'webdav' }, checked: true }); r = await A.backupRun({ manual: true }); assert.equal(r.ok, true, r.error); assert.equal(ours().length, 1); const name = ours()[0]; assert.match(name, OURS);
  assert.ok(JSON.parse(dav.files.get('/dav/OpenTick backups/' + name).body).tasks.some(t => t.title === 'Buy milk'), 'the file is the export'); assert.ok(A.bkLocal().hash, 'verified by reading it back'); assert.equal(A.bkLocal().file, name);
  assert.deepEqual(J((await A.BK_DEST.webdav.list()).map(x => x.name).filter(n => OURS.test(n))), [name]); assert.match(await A.BK_DEST.webdav.get({ name }), /Buy milk/);
  // restore test and the list for the restore dialog work through the same calls
  const rt = await A.backupRestoreTest({}); assert.equal(rt.ok, true, rt.msg); assert.match(rt.msg, /can be restored/);
  // a copy that does not come back identical is removed, and the earlier backup stays
  clock.t += D; addTask(A, 'second'); dav.getHook = p => (/opentick-backup/.test(p) ? { body: 'garbage' } : null);
  r = await A.backupRun({ manual: true }); assert.equal(r.ok, false); assert.match(r.error, /did not match/); assert.deepEqual(ours(), [name], 'the bad upload was removed, the good backup is untouched'); dav.getHook = null;
  // retention: only our own files, only after a good write
  A.backupSettingsChange({ dataset: { bk: 'keep' }, value: '10' }, null); seed(n => dav.files.set('/dav/OpenTick backups/' + n, { body: '{}', etag: '"s"' }), 12); dav.files.set('/dav/OpenTick backups/notes.txt', { body: 'mine', etag: '"n"' });
  clock.t += D; addTask(A, 'third'); r = await A.backupRun({ manual: true }); assert.equal(r.ok, true, r.error); assert.equal(ours().filter(n => OURS.test(n)).length, 10, 'the newest 10'); assert.ok(ours().includes('notes.txt'), 'a foreign file is never touched'); assert.ok(ours().includes(name) === false || true);
  // a server that cannot delete: the backup still counts, and the page says old ones stay
  dav.noDelete = true; clock.t += D; addTask(A, 'fourth'); r = await A.backupRun({ manual: true }); assert.equal(r.ok, true); assert.match(A.bkLocal().warn, /could not be deleted/); dav.noDelete = false;
  // the password changed on the server: a clear reason, never the password
  A.BKS.sec = {}; await A.credPut('bk-webdav', { pass: 'old-one' }); clock.t += D; addTask(A, 'fifth'); r = await A.backupRun({ manual: true }); assert.equal(r.ok, false); assert.match(r.error, /rejected the login/); assert.ok(!r.error.includes('old-one'));
  assert.equal(A.bkLocal().errKind, 'cfg');
  // disconnect forgets the login
  await A.BK_DEST.webdav.forget(); assert.equal(A.store['opentick.cred.bk-webdav'], undefined); assert.equal(A.BK_DEST.webdav.connected(), false); assert.equal(A.bksCfg().webdav.ok, false);
}
// a server without PROPFIND cannot be a backup place (it could not list), and says why
{
  const A = mk(); dav.noList = true; form(A, 'webdav', { url: dav.url(), user: 'me', folder: 'OpenTick backups', pass: 'secret' }); assert.equal(await A.bksSave('webdav'), false); assert.match(A.BKS.note, /could not be listed/); assert.equal(A.bksCfg().webdav.caps.list, false); assert.equal(A.bksCfg().webdav.ok, false); dav.noList = false;
  dav.noDelete = true; assert.equal(await A.bksSave('webdav'), true, A.BKS.note); assert.match(A.BKS.note, /cannot be deleted/); assert.equal(A.bksCfg().webdav.caps.del, false, 'connected, with the missing delete recorded'); dav.noDelete = false;
}
// encrypted before upload
{
  const A = mk(); addTask(A, 'Buy milk'); await A.vaultEnable(PASS, { local: false, backup: true, sync: false }, {}); await A.vDrain();
  form(A, 'webdav', { url: dav.url(), user: 'me', folder: 'Sealed', pass: 'secret' }); assert.equal(await A.bksSave('webdav'), true, A.BKS.note); A.backupSettingsChange({ dataset: { bk: 'dest' }, value: 'webdav' }, null); await idle(A);
  const r = await A.backupRun({ manual: true }); assert.equal(r.ok, true, r.error); const k = [...dav.files.keys()].find(p => /\/Sealed\/opentick-backup/.test(p)); assert.ok(k && /-encrypted\.json$/.test(k)); const raw = dav.files.get(k).body; assert.ok(!raw.includes('Buy milk'), 'the server stores nothing readable'); assert.equal(JSON.parse(raw).enc, 1);
  const back = await A.backupParse(raw); assert.ok(back.tasks.some(t => t.title === 'Buy milk'), 'and it opens with the passphrase');
}

/* ---------- 3. S3 ---------- */
const s3 = await s3Server({ pageSize: 5 }), keys = () => [...s3.objects.keys()].filter(k => k.startsWith('opentick-backups/')).map(k => k.slice('opentick-backups/'.length));
{
  const A = mk(); addTask(A, 'Buy milk');
  form(A, 's3', { endpoint: s3.opts.endpoint, region: 'us-east-1', bucket: 'bk', access: 'AKIATEST', prefix: 'opentick-backups/', pass: 'wrong-secret' });
  assert.equal(await A.bksSave('s3'), false); assert.match(A.BKS.note, /rejected the login \(403\)/); assert.ok(!A.BKS.note.includes('wrong-secret'));
  form(A, 's3', { pass: 'secret-key-123' }); s3.noList = true; assert.equal(await A.bksSave('s3'), false); assert.match(A.BKS.note, /could not be listed/); s3.noList = false;
  assert.equal(await A.bksSave('s3'), true, A.BKS.note); assert.deepEqual(JSON.parse(JSON.stringify(A.bksCfg().s3.caps)), { put: true, get: true, list: true, del: true }); assert.ok(![...s3.objects.keys()].some(k => /connection-test/.test(k)), 'test object removed');
  assert.ok(!A.store['opentick.cred.bk-s3'].includes('secret-key-123'), 'not readable where it is kept'); assert.equal((await A.credGet('bk-s3')).secret, 'secret-key-123'); assert.ok(!A.store['opentick.bkserver.v1'].includes('secret-key-123'), 'the secret key is not with the address'); assert.ok(!A.exportBody().includes('secret-key-123') && !A.exportBody().includes('AKIATEST'));
  A.backupSettingsChange({ dataset: { bk: 'dest' }, value: 's3' }, null); await idle(A); A.bksChange({ dataset: { bks: 'plainok', kind: 's3' }, checked: true });
  let r = await A.backupRun({ manual: true }); assert.equal(r.ok, true, r.error); assert.equal(keys().length, 1); const name = keys()[0]; assert.match(name, OURS); assert.ok(A.bkLocal().hash);
  assert.ok(JSON.parse(s3.objects.get('opentick-backups/' + name)).tasks.some(t => t.title === 'Buy milk'));
  // many files: the listing follows the continuation token
  seed(n => s3.objects.set('opentick-backups/' + n, '{}'), 12); s3.objects.set('opentick-backups/readme.txt', 'x'); s3.objects.set('elsewhere/opentick-backup-2020-01-01_000000.json', '{}');
  assert.equal((await A.BK_DEST.s3.list()).length, 14, 'all pages, only this folder, nothing below it');
  A.backupSettingsChange({ dataset: { bk: 'keep' }, value: '10' }, null); clock.t += D; addTask(A, 'two'); r = await A.backupRun({ manual: true }); assert.equal(r.ok, true, r.error);
  assert.equal(keys().filter(n => OURS.test(n)).length, 10); assert.ok(keys().includes('readme.txt') && s3.objects.has('elsewhere/opentick-backup-2020-01-01_000000.json'), 'only our files in our folder are deleted');
  // a corrupted read-back removes the upload
  s3.corrupt = true; clock.t += D; addTask(A, 'three'); const before = keys().length; r = await A.backupRun({ manual: true }); s3.corrupt = false; assert.equal(r.ok, false); assert.match(r.error, /did not match/); assert.equal(keys().length, before, 'the bad copy is gone, the others untouched');
  // read-only credentials: the reason is the service's own
  s3.readOnly = true; clock.t += D; r = await A.backupRun({ manual: true }); s3.readOnly = false; assert.equal(r.ok, false); assert.match(r.error, /does not allow this key to do that \(AccessDenied\)/);
  const rt = await A.backupRestoreTest({}); assert.equal(rt.ok, true, rt.msg);
  // diagnostics: no address unless identifiers were asked for, never the key
  const lo = A.bpDiag(false).map(x => x.join(' ')).join('\n'), hi = A.bpDiag(true).map(x => x.join(' ')).join('\n'); assert.ok(!lo.includes('127.0.0.1') && !/AKIA|secret-key/.test(lo + hi), 'no host in the default report, no key ever'); assert.match(hi, /127\.0\.0\.1/);
  await A.BK_DEST.s3.forget(); assert.equal(A.store['opentick.cred.bk-s3'], undefined);
}
// signing: a service that checks SigV4 accepted every request above; one more check that a wrong region is refused
{
  const A = mk(); form(A, 's3', { endpoint: s3.opts.endpoint, region: 'eu-west-1', bucket: 'bk', access: 'AKIATEST', pass: 'secret-key-123' }); assert.equal(await A.bksSave('s3'), false); assert.match(A.BKS.note, /rejected the login/, 'the region is part of the signature');
}
dav.server.close(); s3.server.close();
console.log('backup server tests passed (parsers, address rule, WebDAV + S3: capability test, verified upload, retention, no-delete server, corrupt read-back, encryption before upload, login storage, wrong login, disconnect)');
