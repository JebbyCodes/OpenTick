// OpenTick 0.10: everything new in this version travels between two devices through the encrypted sync file, and nothing in the file is readable.
// (Pack buttons, extra fields, icon sets and their permissions; the values typed into extra fields; fonts and CSS snippets, theme options, the icon set,
// date style, timer rhythm and quick buttons. The generic path for every collection is covered by syncall.mjs; this is what 0.10 added to it.)
import assert from 'node:assert/strict';
import { makeApp, fakeIndexedDB, clock } from './harness.mjs';
import { davServer } from './dav-mock.mjs';
const PASS = 'correct horse battery staple', FILE = '/dav/OpenTick/opentick.json', J = x => JSON.parse(JSON.stringify(x));
const W = s => 'SECRET-' + s + '-4c1e'; // a word that must never show up in the sync file
const makeDev = () => makeApp({ store: {}, indexedDB: fakeIndexedDB() });
const srv = await davServer();
const link = a => Object.assign(a.Sync.cfg, { provider: 'webdav', auto: false, webdav: { url: srv.url(), folder: 'OpenTick', user: 'me', pass: 'secret' } });
const ICON = '<svg viewBox="0 0 24 24"><path d="M12 22V10"/><circle cx="12" cy="8" r="3"/></svg>';
const PACK = { opentick: 'pack', format: 3, id: 'sa-pack', name: W('pack'), version: '1.0.0', author: 'Ada',
  extends: [{ target: 'tasks', key: 'est', name: W('fieldset'), fields: [{ key: 'why', name: W('fieldname'), type: 'text' }] }],
  buttons: [{ key: 'idea', act: 'note', name: W('button') }],
  icons: [{ key: 'lines', name: 'Soft lines', style: 'stroke', weight: 1.5, replace: { plus: 'M12 5v14M5 12h14' }, add: { sprout: ICON } }] };

const A = makeDev(); link(A);
const parsed = A.packParse(JSON.stringify(PACK)); assert.equal(parsed.warnings.length, 0, parsed.warnings.join('|'));
A.packInstall(parsed.pack);
A.pkpGrant('sa-pack', 'tasks.extend_fields', {}, '1.0.0'); A.pkpGrant('sa-pack', 'buttons.add_buttons', {}, '1.0.0');
const t = A.newTask({ title: W('task') }); A.S.tasks.push(t); t.pf = { 'sa-pack:est': { why: W('typed') } };
A.prefSet('iconSet', 'sa-pack/lines'); A.prefSet('dateFmt', 'iso'); A.prefSet('pomo.rounds', 6); A.prefSet('pomo.auto', 'break'); A.prefSet('pomo.faceDown', true);
A.prefSet('look.snip', [{ id: 'one', name: W('snippet'), css: '.task{color:#123456}', on: true }]);
A.prefSet('themeOpts', { 'custom:night': { glow: 3 } });
const qb = J(A.S.settings.qb); qb.list.push({ id: 'mine', name: W('qbname'), icon: 'star', color: '', act: 'note', arg: {}, mode: 'sticky', anchor: 'bl', ox: 30, oy: 40, size: 'md', on: true }); A.prefSet('qb', qb);
A.prefSet('qbPos', { add: { x: 0.5, y: 0.5 } });          // where a free button was dragged: stays on this device
A.prefSet('notes.undoDepth', 500); A.prefSet('notes.autoList', false);  // writing choices: stay on this device
A.save(); A.flush();
await A.vaultEnable(PASS, { local: true, backup: true, sync: true }, {}); await A.vDrain();
await A.syncNow(true); assert.equal(A.Sync.state, 'ok', A.Sync.msg);
const body = srv.files.get(FILE).body, env = JSON.parse(body);
assert.equal(env.enc, 1, 'the cloud file is sealed'); assert.equal(env.packs, undefined); assert.equal(env.prefs, undefined);
assert.ok(!body.includes('SECRET-'), 'no readable trace of any of it in the cloud file');
assert.ok(!body.includes('sa-pack') && !body.includes('Soft lines') && !body.includes('sprout'), 'not even the names of the pack, its icon set or its icons');

// a second device joins with the passphrase and has all of it
const B = makeDev(); link(B);
await B.vaultJoin(env.vault, 'p', PASS, { local: false }); await B.syncNow(true); assert.equal(B.Sync.state, 'ok', B.Sync.msg);
const rec = B.pksRec('sa-pack'); assert.ok(rec, 'the pack arrived'); assert.equal(rec.format, 3);
assert.equal(rec.ext.length, 1); assert.equal(rec.ext[0].fields[0].name, W('fieldname'), 'its extra fields arrived');
assert.equal(rec.btn.length, 1); assert.equal(rec.btn[0].name, W('button'), 'its quick button arrived');
assert.equal(rec.ico.length, 1); assert.deepEqual(Object.keys(rec.ico[0].add), ['sprout']); assert.ok(rec.ico[0].replace.plus, 'its icon set arrived');
assert.equal(B.S.tasks.find(x => x.id === t.id).pf['sa-pack:est'].why, W('typed'), 'what was typed in the extra fields arrived with the task');
assert.equal(B.pkxActive('tasks').length, 0, 'a device that joined later shows nothing a pack added until its person has confirmed the permissions there');
B.__run('pkpConfirmDevice()');
assert.equal(B.pkxActive('tasks').length, 1, 'and then the permission that came with the pack lets the fields show here too');
assert.deepEqual(J(B.qbItems().filter(i => i.owner).map(i => i.key)), ['sa-pack:idea'], 'and so does the button');
const s = B.S.settings;
assert.equal(s.iconSet, 'sa-pack/lines'); assert.equal(s.dateFmt, 'iso'); assert.equal(s.pomo.rounds, 6); assert.equal(s.pomo.auto, 'break');
assert.equal(s.look.snip[0].name, W('snippet')); assert.equal(s.themeOpts['custom:night'].glow, 3);
assert.equal(s.qb.list.find(b => b.id === 'mine').name, W('qbname'), 'the person\'s own quick button arrived');
// what describes this device or this screen stays here
assert.equal(s.pomo.faceDown, false, 'face-down is a property of the device'); assert.deepEqual(J(s.qbPos), {}, 'where a button was dragged is not copied to another screen');
assert.equal(s.notes.undoDepth, 200); assert.equal(s.notes.autoList, true);

// a change on B (an update of the pack, a changed setting, an edit of the typed value) travels back to A, still sealed
const v2 = J(PACK); v2.version = '1.1.0'; v2.buttons.push({ key: 'second', act: 'timer', name: W('button2') });
B.packInstall(B.packParse(JSON.stringify(v2)).pack); B.S.tasks.find(x => x.id === t.id).pf['sa-pack:est'].why = W('typed2'); B.prefSet('dateFmt', 'dmy');
B.save(); B.flush(); clock.t += 5000; await B.syncNow(true);
assert.ok(!srv.files.get(FILE).body.includes('SECRET-'), 'what B uploaded is sealed');
await A.syncNow(true); assert.equal(A.Sync.state, 'ok', A.Sync.msg);
assert.equal(A.pksRec('sa-pack').version, '1.1.0'); assert.equal(A.pksRec('sa-pack').btn.length, 2); assert.equal(A.S.packs.filter(p => p.packId === 'sa-pack').length, 1, 'updated in place on both devices, never copied');
assert.equal(A.S.tasks.find(x => x.id === t.id).pf['sa-pack:est'].why, W('typed2')); assert.equal(A.S.settings.dateFmt, 'dmy');
assert.deepEqual(J(A.S.settings.qbPos), { add: { x: 0.5, y: 0.5 } }, 'A still has where it left its button');

// removing the pack on A takes its buttons, fields and icons off B too, and keeps what the person typed
clock.t += 5000; await A.pksRemove('sa-pack', false); A.save(); A.flush(); await A.syncNow(true); await B.syncNow(true);
assert.equal(B.pkxActive('tasks').length, 0, 'removed here, removed there'); assert.deepEqual(J(B.qbItems().filter(i => i.owner)), []);
assert.equal(B.S.tasks.find(x => x.id === t.id).pf['sa-pack:est'].why, W('typed2'), 'what was typed is kept');
srv.server.close();
console.log('sync010: ok');
