// Sync audit (0.10.1): the schema is written as 9 only when the data needs it (so a 0.10.0 device keeps working until the new things are used, and then REFUSES instead of
// flattening reference fields or dropping slot bindings), in plain and encrypted sync; offline edits converge; data written by an older version migrates untouched;
// and docs/SYNC-AUDIT.md names every kind of data the app keeps (a new top-level key or setting without a row there fails this test).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeApp, fakeIndexedDB, clock } from './harness.mjs';
import { davServer } from './dav-mock.mjs';
const PASS = 'correct horse battery staple', srv = await davServer();
const J = o => JSON.parse(JSON.stringify(o)), q = JSON.stringify, wait = ms => { clock.t += ms; };
// "a 0.10.0 device": reads schema 8 at most, writes 8, and does not know the reference type (it would turn it into text)
const OLD = c => c.replace('SYNC_V = 9;', 'SYNC_V = 8;').replace('function syncSchemaFor(snap) {', 'function syncSchemaFor(snap) { return 8;').replace(", 'calculated', 'reference'];", ", 'calculated'];");
const dev = (folder, o = {}) => { const a = makeApp({ store: o.store || {}, indexedDB: fakeIndexedDB(), patch: o.old ? OLD : undefined }); Object.assign(a.Sync.cfg, { provider: 'webdav', auto: false, webdav: { url: srv.url(), folder, user: 'me', pass: 'secret' } }); return a; };
const sync = async (...ds) => { for (const d of ds) { await d.syncNow(true); assert.equal(d.Sync.state, 'ok', d.Sync.msg); } };
const file = f => srv.files.get(`/dav/${f}/opentick.json`).body, schemaOf = f => JSON.parse(file(f)).schema;
const run = (d, code) => J(d.__run(code));
const addRef = d => run(d, `(() => { const s = xsNormalise({ id: 'x-r1', name: 'Log', fields: [{ id: 'b', name: 'Book', type: 'reference', ref: { to: 'tasks' } }] }); S.csections.push(s); S.centries.push(xeNormalise({ id: 'e1', sid: 'x-r1', title: 'July', vals: { b: 'tasks/abc' } })); save(); return s.fields[0].type; })()`);

/* ---------- 1. the schema follows the data ---------- */
for (const enc of [false, true]) {
  const tag = enc ? ' (encrypted sync)' : ' (plain sync)', F = enc ? 'AuditEnc' : 'AuditPlain', N = dev(F), O = dev(F, { old: true });
  N.S.tasks.push(N.newTask({ title: 'Buy milk' })); N.flush();
  if (enc) { await N.vaultEnable(PASS, { local: true, backup: true, sync: true }, {}); await N.vDrain(); }
  await sync(N); assert.equal(schemaOf(F), 8, 'plain data is still written as schema 8: older devices keep working' + tag);
  if (enc) { const env = JSON.parse(file(F)); await O.vaultJoin(env.vault, 'p', PASS, { local: false }); await O.syncNow(true); assert.equal(O.Sync.state, 'ok', O.Sync.msg); } else await sync(O);
  assert.ok(O.S.tasks.some(t => t.title === 'Buy milk'), 'the older device reads it' + tag);
  wait(10); O.S.tasks.push(O.newTask({ title: 'From the old device' })); O.flush(); await sync(O, N); assert.ok(N.S.tasks.some(t => t.title === 'From the old device'), 'and what it writes is read back (both directions work while nothing new is used)' + tag);

  assert.equal(addRef(N), 'reference'); N.flush(); wait(10); await sync(N); assert.equal(schemaOf(F), 9, 'a reference field makes the file schema 9' + tag);
  const before = file(F), oldLocal = JSON.stringify(O.S.tasks.map(t => t.title).sort());
  await O.syncNow(true); assert.equal(O.Sync.state, 'error', 'the older device refuses' + tag); assert.ok(/newer OpenTick/.test(O.Sync.msg), O.Sync.msg);
  assert.equal(file(F), before, 'and writes nothing: the file is exactly as it was' + tag); assert.equal(JSON.stringify(O.S.tasks.map(t => t.title).sort()), oldLocal, 'its own data is untouched' + tag); assert.equal(O.S.csections.some(s => s.id === 'x-r1'), false, 'it did not half-read the new section' + tag);
  await sync(N); assert.equal(N.S.csections.find(s => s.id === 'x-r1').fields[0].type, 'reference', 'the new device still has the field, as a reference' + tag);
  // the data stops needing schema 9 (the field is removed): the older device may join again, and nothing it sees was damaged
  wait(10); N.S.csections = N.S.csections.filter(s => s.id !== 'x-r1'); N.S.centries = N.S.centries.filter(e => e.sid !== 'x-r1'); N.flush(); await sync(N); assert.equal(schemaOf(F), 8, 'schema falls back to 8 when nothing needs 9' + tag);
  await sync(O); assert.equal(O.S.csections.some(s => s.id === 'x-r1'), false, 'the older device simply does not see the removed section' + tag);
}
{ // slot bindings and links to custom sections need 9 as well (the older app would drop them)
  const N = dev('AuditSlots'); assert.equal(run(N, 'syncSchemaFor(snapshot())'), 8, 'a fresh install writes 8');
  N.packInstall(J(N.packParse(JSON.stringify({ opentick: 'pack', format: 4, id: 'p', name: 'P', permissions: { slots: [{ id: 's', name: 'S' }], sections: [] }, sections: [{ key: 'k', name: 'K', fields: [], entries: [] }] })).pack), { kind: 'file' });
  assert.equal(run(N, 'syncSchemaFor(snapshot())'), 9, 'a pack that declares a slot is data an older app would lose');
  const M = dev('AuditLinks'); M.__run(`S.csections.push(xsNormalise({ id: 'x-a', name: 'A' })); S.centries.push(xeNormalise({ id: 'q', sid: 'x-a', title: 'q', links: [{ t: 'tasks', id: 'x' }] }))`); assert.equal(run(M, 'syncSchemaFor(snapshot())'), 8, 'links to tasks and notes are 0.9 data');
  M.S.centries[0].links.push({ t: 'sec:x-a', id: 'y' }); assert.equal(run(M, 'syncSchemaFor(snapshot())'), 9, 'a link to a custom section is not');
  const ex = J(await M.__run('(async () => JSON.parse(JSON.stringify({ ...S, _app: { schema: syncSchemaFor(S) } })))()')); assert.equal(ex._app.schema, 9, 'a backup file records the schema its data needs');
}

/* ---------- 2. offline edits on both devices converge, and syncing again changes nothing ---------- */
{
  const A = dev('AuditOff'), B = dev('AuditOff'); A.S.tasks.push(A.newTask({ title: 'Shared' })); A.flush(); await sync(A, B); const id = A.S.tasks[0].id;
  wait(100); A.S.tasks.find(t => t.id === id).title = 'A edit 1'; A.flush(); wait(100); A.S.tasks.find(t => t.id === id).title = 'A edit 2'; A.flush(); A.S.tasks.push(A.newTask({ title: 'Only on A (offline)' })); A.flush();
  wait(5000); B.S.tasks.find(t => t.id === id).title = 'B edit (later)'; B.flush(); B.S.tasks.push(B.newTask({ title: 'Only on B (offline)' })); B.flush();
  await sync(A, B, A); const fa = A.fingerprint(A.snapshot()), fb = B.fingerprint(B.snapshot()); assert.equal(fa, fb, 'both devices hold the same data'); assert.equal(A.S.tasks.find(t => t.id === id).title, 'B edit (later)', 'the later edit wins');
  assert.equal(A.S.tasks.filter(t => /Only on/.test(t.title)).length, 2, 'nothing made offline is lost'); const n = A.S.tasks.length; await sync(A, B, A); assert.equal(A.S.tasks.length, n, 'syncing again never duplicates'); assert.equal(A.fingerprint(A.snapshot()), fa, '…or changes anything');
}

/* ---------- 3. what an older version saved migrates untouched ---------- */
{
  const store = {}, O = makeApp({ store, indexedDB: fakeIndexedDB(), patch: OLD }); O.S.tasks.push(O.newTask({ title: 'Old data' })); O.S.notes.push(O.newNote({ title: 'Old note', body: 'hello' }));
  O.__run(`S.csections.push(xsNormalise({ id: 'x-o', name: 'Old section', fields: [{ id: 'f', name: 'F', type: 'text' }] })); S.centries.push(xeNormalise({ id: 'oe', sid: 'x-o', title: 'old entry', vals: { f: 'v' } }))`); O.flush();
  delete O.S.settings.backup; O.flush(); const N = makeApp({ store, indexedDB: fakeIndexedDB() });
  assert.ok(N.S.tasks.some(t => t.title === 'Old data') && N.S.notes.some(n => n.body === 'hello') && N.S.centries.some(e => e.id === 'oe' && e.vals.f === 'v'), 'everything the older version saved is there');
  assert.equal(J(N.__run('bkLocal()')).on, false, 'backups arrive switched OFF: nothing starts writing files by itself after an update'); assert.equal(J(N.__run('bkLocal()')).dest, 'none', 'and no destination is chosen'); assert.equal(N.S.settings.backup.keep, 30); assert.deepEqual(Object.keys(N.S.settings.backup).sort(), ['encrypt', 'freq', 'keep'], 'only the synced preferences are in the data: where backups go is not');
}

/* ---------- 4. every kind of data is accounted for in docs/SYNC-AUDIT.md ---------- */
{
  const doc = readFileSync(new URL('../docs/SYNC-AUDIT.md', import.meta.url), 'utf8'), A = dev('AuditDoc');
  for (const k of Object.keys(A.S)) { if (k === 'v') continue; assert.ok(doc.includes('`S.' + k + '`') || doc.includes('S.' + k + '`') || new RegExp('S\\.' + k + '\\b').test(doc), `S.${k} has a row in docs/SYNC-AUDIT.md`); }
  for (const k of Object.keys(A.S.settings)) assert.ok(new RegExp('\\b' + k + '\\b').test(doc) || /\bdevice settings\b/i.test(doc) && false, `the setting “${k}” is named in docs/SYNC-AUDIT.md (synced or device-only)`);
}
console.log('sync audit tests passed (schema follows the data, older device refuses and writes nothing, plain + encrypted, offline convergence, migration, coverage matrix)');
process.exit(0);
