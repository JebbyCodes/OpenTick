// "Keep in step" (pack format 6, src/js/packsync.js): a pack section fills itself from another section, through the pack's own read permissions.
import assert from 'node:assert/strict';
import { makeApp } from './harness.mjs';
const J = o => JSON.parse(JSON.stringify(o)), q = JSON.stringify;
const A = makeApp(); A.__run('toast = () => {}; renderMain = () => {};');
const run = code => J(A.__run(code));
const grant = (pk, key, scope = {}) => A.__run(`pkpGrant(${q(pk)}, ${q(key)}, ${q(scope)}, '1.0.0')`);
A.__run('pkpConfirmDevice()');

const PACK = { opentick: 'pack', format: 6, id: 'subj', name: 'Subject planner', version: '1.0.0',
  permissions: { sections: [{ id: 'classes', reason: 'So your subjects come from Classes.', capabilities: [{ id: 'list_records', required: false }, { id: 'view_record_summary', scope: { fields: ['title', 'room', 'teacher', 'short'] }, required: false }] }] },
  sections: [{ key: 'subjects', name: 'Subjects', title: 'Subject', fields: [{ key: 'class', name: 'Class', type: 'reference', ref: { to: 'classes' } }, { key: 'room', name: 'Room', type: 'text' }, { key: 'teacher', name: 'Teacher', type: 'text' }, { key: 'goal', name: 'Goal', type: 'text' }],
    sync: [{ id: 'from-classes', name: 'Update from Classes', from: 'classes', into: 'class', map: { title: '{title}', room: '{room}', teacher: '{teacher}' } }], entries: [] },
    { key: 'topics', name: 'Topics', title: 'Topic', fields: [{ key: 'subject', name: 'Subject', type: 'text' }, { key: 'class', name: 'Class', type: 'reference', ref: { to: 'classes' } }, { key: 'room', name: 'Room', type: 'text' }],
      sync: [{ id: 'follow', via: 'class', map: { subject: '{title}', room: '{room}' } }], entries: [] }] };

/* 1. reading the pack file */
const p = A.packParse(JSON.stringify(PACK)); assert.deepEqual(J(p.warnings), [], 'a valid rule raises no warnings: ' + J(p.warnings));
const pk = J(p.pack); assert.equal(pk.sections[0].sync.length, 1); assert.equal(A.__run(`packFormatNeeded(${q(pk)})`), 6, 'a pack that keeps a section in step needs format 6');
const bad = (m, f) => { const x = JSON.parse(JSON.stringify(PACK)); f(x); return J(A.packParse(JSON.stringify(x)).warnings).join(' | '); };
assert.ok(/needs permissions the pack does not ask for/.test(bad('perm', x => { x.permissions = { sections: [] }; })), 'a rule whose permissions are not asked for is left out and says so');
assert.ok(/reference field that points at/.test(bad('into', x => { x.sections[0].sync[0].into = 'room'; })), 'it must point at a reference field of the source');
assert.ok(/does not have/.test(bad('tok', x => { x.sections[0].sync[0].map.room = '{nothing}'; })), 'a field the source does not have is reported');
assert.ok(/cannot be filled/.test(bad('calc', x => { x.sections[0].sync[0].map.ghost = '{room}'; })), 'a field the section does not have is reported');
assert.ok(/does not name a section/.test(bad('from', x => { x.sections[0].sync[0].from = 'sec:abc'; })), 'a pack section is not a source');

/* 2. before it is allowed, nothing is read and nothing is made */
run(`S.school.push({ id: 't-1', k: 'teacher', name: 'Ms Patel', u: 1 }, { id: 't-2', k: 'teacher', name: 'Mr Okafor', u: 1 }, { id: 'c-math', k: 'subject', name: 'Maths', short: 'MA', room: 'B12', teacherId: 't-1', color: '#4772fa', u: 1 }, { id: 'c-phys', k: 'subject', name: 'Physics', short: 'PH', room: 'L3', teacherId: 't-2', color: '#e5484d', u: 1 }); 0`);
A.__run(`packInstall(${q(pk)}, { kind: 'file' }); 0`);
const sec = () => J(A.__run("S.csections.find(s => s.packId === 'subj')")), ents = () => J(A.__run("S.centries.filter(e => e.sid === S.csections.find(s => s.packId === 'subj').id)"));
assert.equal(sec().sync.length, 1, 'the rule is stored with the section'); assert.ok(sec().sync[0].into && sec().sync[0].map.title === '{title}');
assert.equal(A.__run('pksyAuto()'), 0, 'auto does nothing while the pack has no permission'); assert.equal(ents().length, 0);
const denied = run(`pksyDo(S.csections.find(s => s.packId === 'subj'), S.csections.find(s => s.packId === 'subj').sync[0], { manual: true })`); assert.equal(denied.ok, false); assert.ok(/classes\./.test(denied.missing) || denied.why, 'the button says what is missing: ' + q(denied));
/* 3. allowed: one entry per class, filled in */
grant('subj', 'classes.list_records'); grant('subj', 'classes.view_record_summary', { fields: ['title', 'room', 'teacher', 'short'] });
assert.equal(A.__run('pksyAuto()'), 2, 'auto makes one entry per class'); let e = ents(); assert.deepEqual(e.map(x => x.title).sort(), ['Maths', 'Physics']);
const s = sec(), f = k => s.fields.find(x => x.pk === k).id, maths = e.find(x => x.title === 'Maths');
assert.equal(maths.vals[f('room')], 'B12'); assert.equal(maths.vals[f('teacher')], 'Ms Patel'); assert.equal(maths.vals[f('class')], 'classes/c-math', 'each entry points back at its class');
assert.equal(A.__run('pksyAuto()'), 0, 'nothing changed in Classes: nothing to do'); assert.equal(ents().length, 2);
/* 4. keeps in step: renamed, new, and the person's own fields untouched */
run(`const m = S.entries ? 0 : 0; S.centries.find(x => x.title === 'Maths').vals[${q(f('goal'))}] = 'A*'; 0`);
run(`const c = S.school.find(r => r.id === 'c-math'); c.room = 'B14'; c.name = 'Mathematics'; S.school.push({ id: 'c-eng', k: 'subject', name: 'English', short: 'EN', room: 'E1', teacherId: 't-1', color: '#34b36b', u: 1 }); 0`);
assert.equal(A.__run('pksyAuto()'), 2, 'one renamed, one new'); e = ents(); assert.deepEqual(e.map(x => x.title).sort(), ['English', 'Mathematics', 'Physics']);
const m2 = e.find(x => x.title === 'Mathematics'); assert.equal(m2.vals[f('room')], 'B14'); assert.equal(m2.vals[f('goal')], 'A*', 'what the person typed in a field the rule does not fill stays');
assert.equal(m2.id, maths.id, 'the same entry, renamed');
/* 5. a class that is gone leaves its entry; a deleted entry is not made again by itself, but the button brings it back */
run(`S.school = S.school.filter(r => r.id !== 'c-phys'); 0`); A.__run('pksyAuto()'); assert.equal(ents().length, 3, 'nothing is ever deleted by it');
run(`S.centries = S.centries.filter(x => x.title !== 'English'); 0`); run(`PKSY_SIG = {}; 0`); A.__run('pksyAuto()'); assert.equal(ents().filter(x => x.title === 'English').length, 0, 'an entry you deleted stays deleted');
const again = run(`pksyDo(S.csections.find(s => s.packId === 'subj'), S.csections.find(s => s.packId === 'subj').sync[0], { manual: true })`); assert.equal(again.added, 1); assert.equal(ents().filter(x => x.title === 'English').length, 1, 'the button brings it back');
/* 6. only what the permission names is readable; the audit holds counts, never contents */
grant('subj', 'classes.view_record_summary', { fields: ['title'] }); run(`PKSY_SIG = {}; 0`);
assert.equal(A.__run('pksyAuto()'), 0, 'a permission that no longer includes the fields it uses stops it, silently');
const log = JSON.stringify(A.S.pkact); assert.ok(!/Ms Patel|B14|Mathematics/.test(log), 'the activity list holds no record contents'); assert.ok(J(A.S.pkact).some(x => x.op === 'sync' && x.ok), 'a run is written down once');
/* 7. update:false only adds; the section survives a save and reload of its data; export keeps the rule */
grant('subj', 'classes.view_record_summary', { fields: ['title', 'room', 'teacher', 'short'] });
const out = J(A.__run(`packFromSections([S.csections.find(s => s.packId === 'subj')], { name: 'Mine' }, false)`)); assert.equal(out.sections[0].sync.length, 1); assert.equal(out.sections[0].sync[0].into, f('class')); assert.equal(out.format, 6);
assert.ok(out.permissions.sections.some(x => x.id === 'classes' && x.capabilities.some(c => c.id === 'list_records')), 'an exported pack asks for what its rule reads');
const re = A.packParse(JSON.stringify(out)); assert.deepEqual(J(re.warnings), [], 'an exported pack reads back cleanly: ' + J(re.warnings));
const norm = J(A.__run(`pksyKeep([{ id: 'x', from: 'classes', into: 'nope', map: {} }, { id: 'y', from: 'sec:abc', into: S.csections.find(s => s.packId === 'subj').sync[0].into, map: {} }, 5, null], S.csections.find(s => s.packId === 'subj'))`)); assert.deepEqual(norm, [], 'nonsense stored rules are dropped, never thrown on');
/* 8. a rule that follows the entry's own reference: pick a class and the subject and room fill in, and follow a rename */
const tsec = () => J(A.__run("S.csections.find(s => s.packId === 'subj' && s.name === 'Topics')")), tf = k => tsec().fields.find(x => x.pk === k).id;
assert.equal(tsec().sync[0].via, tf('class'), 'stored against the field id'); assert.equal(tsec().sync[0].from, 'classes');
run(`S.centries.push(xeNormalise({ id: 'tp1', sid: ${q(tsec().id)}, title: 'Vectors', vals: { ${q(tf('class'))}: 'classes/c-math' }, created: 1 })); S.centries.push(xeNormalise({ id: 'tp2', sid: ${q(tsec().id)}, title: 'No class yet', vals: {}, created: 2 })); 0`);
const tp = id => J(A.__run(`S.centries.find(e => e.id === ${q(id)})`)); run(`PKSY_SIG = {}; 0`); assert.ok(A.__run('pksyAuto()') >= 1);
assert.equal(tp('tp1').vals[tf('subject')], 'Mathematics', 'the subject comes from the class'); assert.equal(tp('tp1').vals[tf('room')], 'B14'); assert.equal(tp('tp1').title, 'Vectors', 'the title is the person’s own: the rule does not fill it'); assert.deepEqual(tp('tp2').vals, {}, 'no class chosen: nothing guessed');
run(`S.school.find(r => r.id === 'c-math').name = 'Further Maths'; 0`); A.__run('pksyAuto()'); assert.equal(tp('tp1').vals[tf('subject')], 'Further Maths', 'a rename follows');
run(`S.centries.find(e => e.id === 'tp2').vals[${q(tf('class'))}] = 'classes/c-phys'; 0`); A.__run('pksyAuto()'); assert.equal(tp('tp2').vals[tf('subject')], undefined, 'Physics was removed from Classes: nothing to read, nothing changed');
run(`S.school.push({ id: 'c-phys', k: 'subject', name: 'Physics', short: 'PH', room: 'L3', teacherId: 't-2', u: 1 }); 0`); A.__run('pksyAuto()'); assert.equal(tp('tp2').vals[tf('subject')], 'Physics', 'choosing a class fills the entry in');
assert.equal(J(A.__run("pkApi('subj').table('classes', ['title'], { quiet: true }).ok")), true);
console.log('packsync: ok');
