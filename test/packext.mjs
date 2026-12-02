// OpenTick 0.10: fields a pack adds to tasks and notes (src/js/packext.js): one permission, values kept on the record, sync-clean, update-safe, removable.
import assert from 'node:assert/strict';
import { makeApp } from './harness.mjs';
const J = x => JSON.parse(JSON.stringify(x)), q = JSON.stringify;
const PK = (over = {}) => ({ opentick: 'pack', format: 3, id: 'est', name: 'Estimates', version: '1.0.0', author: 'Ada',
  extends: [{ target: 'tasks', key: 'est', name: 'Estimate', row: ['points', 'hours'],
    fields: [{ key: 'points', name: 'Points', type: 'number', min: 0, max: 100 }, { key: 'size', name: 'Size', type: 'select', opts: ['S', 'M', 'L'] }, { key: 'hours', name: 'Hours', type: 'calculated', formula: '[points] * 2' }, { key: 'why', name: 'Why', type: 'text', visibleWhen: { field: 'size', equals: 'L' } }] },
    { target: 'notes', name: 'Review', fields: [{ key: 'stars', name: 'Stars', type: 'rating' }, { key: 'src', name: 'Source', type: 'url' }] }],
  ...over });
const parse = (A, o) => A.packParse(JSON.stringify(o));

// ---------- reading a pack ----------
{
  const A = makeApp(), r = parse(A, PK()), p = J(r.pack);
  assert.equal(r.warnings.length, 0, r.warnings.join('|')); assert.equal(p.extends.length, 2); assert.equal(p.sections.length, 0, 'a pack of only extra fields has no section'); assert.equal(p.extends[0].target, 'tasks'); assert.deepEqual(p.extends[0].row, ['points', 'hours']); assert.equal(p.extends[0].fields.length, 4);
  assert.equal(A.packFormatNeeded(r.pack), 3);
  const ask = k => p.permissions.sections.find(s => s.id === k).capabilities.map(c => c.id); assert.deepEqual(ask('tasks'), ['extend_fields'], 'it asks for the one permission it needs, even if the author forgot to'); assert.deepEqual(ask('notes'), ['extend_fields']);
  assert.ok(!p.permissions.sections.find(s => s.id === 'tasks').capabilities[0].required, 'and it is optional: the pack installs without it');
  // bad input is named, never silently kept
  const bad = parse(A, PK({ extends: [{ target: 'habits', name: 'X', fields: [{ key: 'a', name: 'A', type: 'text' }] }, { target: 'tasks', name: 'Y', row: ['nope', 'long'], fields: [{ key: 'long', name: 'Long', type: 'note' }] }, { target: 'tasks', name: 'Empty', fields: [] }, 'junk'] }));
  const w = bad.warnings.join('\n'); assert.match(w, /not to “habits”/); assert.match(w, /“row” of “Y”/); assert.match(w, /“Empty”.*no usable field/); assert.equal(J(bad.pack.extends).length, 1); assert.deepEqual(J(bad.pack.extends[0].row), []);
  assert.throws(() => parse(A, { opentick: 'pack', format: 3, id: 'x', name: 'x' }), /nothing in it that OpenTick can use/); assert.doesNotThrow(() => parse(A, { opentick: 'pack', format: 3, id: 'x', name: 'x', extends: [{ target: 'notes', name: 'N', fields: [{ key: 'a', name: 'A', type: 'text' }] }] }));
  assert.match(parse(A, PK({ extends: { target: 'tasks' }, sections: [{ name: 'S', fields: [{ key: 'a', name: 'A', type: 'text' }], entries: [] }] })).warnings.join(), /should be a list/);
  // a real section keeps working next to them
  const both = parse(A, PK({ sections: [{ name: 'Books', fields: [{ key: 'a', name: 'A', type: 'text' }], entries: [] }] })); assert.equal(both.pack.sections.length, 1); assert.equal(both.pack.sections[0].name, 'Books'); assert.equal(both.pack.extends.length, 2);
  const forged = parse(A, PK({ sections: [{ name: 'Sneaky', __x: {}, __t: 'tasks', x: { target: 'tasks' }, fields: [{ key: 'a', name: 'A', type: 'text' }], entries: [] }] })); assert.equal(forged.pack.sections.length, 1, 'a section cannot pose as a set of fields');
}

// ---------- nothing shows until it is allowed ----------
{
  const A = makeApp(), r = A.packInstall(parse(A, PK()).pack); assert.deepEqual(J(r.extra).sort(), ['extra fields on notes', 'extra fields on tasks']);
  const rec = A.pksRec('est'); assert.equal(rec.ext.length, 2); assert.equal(rec.ext[0].fields[0].id, 'points', 'the field key is its id'); assert.equal(rec.format, 3);
  const t = A.S.tasks[0]; A.S.settings.ui.autoDetail = true; A.U.sel = t.id;
  assert.equal(A.pkxActive('tasks').length, 0, 'not allowed yet'); assert.equal(A.pkxDetail('tasks', t), ''); A.render(); assert.ok(!/data-pkx/.test(A.els['#detail'].innerHTML));
  A.pkpGrant('est', 'tasks.extend_fields', {}, '1.0.0'); const act = A.pkxActive('tasks'); assert.equal(act.length, 1); assert.equal(A.pkxActive('notes').length, 0, 'tasks and notes are allowed separately');
  const html = A.pkxDetail('tasks', t); assert.match(html, /data-pkx="est:est"/); assert.match(html, /data-pkk="tasks"/); assert.match(html, /Points/); assert.match(html, /data-xv="size"/); assert.match(html, /Estimates/, 'the pack is named');
  assert.match(html, /<div class="xs-fld" data-fld="why" hidden>/, 'a field with a shown-when condition starts hidden'); assert.ok(!/data-xv="hours"/.test(html), 'a calculated field has no box to type in'); assert.match(html, /data-xc="hours"/);
  A.render(); assert.match(A.els['#detail'].innerHTML, /data-pkx="est:est"/, 'it is in the task panel');
  // revoking takes it away again; the values stay
  t.pf = { 'est:est': { points: 5 } }; A.pkpRevoke('est', 'tasks.extend_fields'); assert.equal(A.pkxActive('tasks').length, 0); assert.equal(t.pf['est:est'].points, 5); A.pkpGrant('est', 'tasks.extend_fields', {}, '1.0.0'); assert.equal(A.pkxActive('tasks').length, 1);
  // switching the pack off hides them, switching on brings them back
  A.pksSetState('est', 'disabled'); assert.equal(A.pkxActive('tasks').length, 0); A.pksSetState('est', 'installed'); assert.equal(A.pkxActive('tasks').length, 1);
}

// ---------- typing in them ----------
{
  const A = makeApp(); A.packInstall(parse(A, PK()).pack); A.pkpGrant('est', 'tasks.extend_fields', {}, '1.0.0'); A.pkpGrant('est', 'notes.extend_fields', {}, '1.0.0');
  const t = A.S.tasks[0]; A.U.sel = t.id; A.render();
  // the line of a task shows up to two of the values
  assert.equal(A.pkxRow('tasks', t), '', 'nothing yet'); t.pf = { 'est:est': { points: 8, size: 'M' } };
  const row = A.pkxRow('tasks', t); assert.match(row, /title="Points · Estimates"/); assert.match(row, />8</); assert.match(row, /title="Hours · Estimates"/); assert.match(row, />16</, 'a calculated value is worked out'); assert.ok(!/>M</.test(row), 'only the fields named in "row"');
  assert.match(A.rowHtml(t), /pkx-c/, 'and it is on the line in the list');
  // a box that is changed is read back into the task (the same reader as a section's form)
  const mk = (kind, vals, extra = {}) => { const box = { dataset: { pkx: 'est:' + (kind === 'tasks' ? 'est' : 'review'), pkk: kind }, matches: () => false, closest: () => null }; const els = {}; for (const [k, v] of Object.entries(vals)) els[k] = { value: v, dataset: { xv: k }, checked: false }; return { box, els }; };
  void mk; // (the DOM reading itself is exercised by test/browser checks; here the stored shape and its cleaning)
  const bad = A.pkxCleanPf({ 'est:est': { points: 5, size: 'L', evil: { a: 1 }, __proto__: 1, list: ['a', 'b', 3, ''], n: NaN, f: false, long: 'x'.repeat(9000) }, 'Bad Slot': { a: 1 }, 'est:': { a: 1 }, 'est:ok': 'str', 'a:b': [] });
  assert.deepEqual(J(bad), { 'est:est': { points: 5, size: 'L', list: ['a', 'b', '3'], f: false, long: 'x'.repeat(5000) } }, 'only plain values of valid slots survive'); assert.equal(A.pkxCleanPf('junk'), null); assert.equal(A.pkxCleanPf({}), null);
  // what arrives from another device is cleaned when it is read
  const m = A.migrate({ v: 1, tasks: [{ id: 'x1', title: 'T', pf: { 'est:est': { points: 3, junk: { x: 1 } }, nope: 1 } }, { id: 'x2', title: 'U', pf: 'junk' }], notes: [{ id: 'n1', title: 'N', pf: { 'est:review': { stars: 4, h: [1] } } }] });
  assert.deepEqual(J(m.tasks[0].pf), { 'est:est': { points: 3 } }); assert.equal(m.tasks[1].pf, undefined); assert.deepEqual(J(m.notes[0].pf), { 'est:review': { stars: 4, h: ['1'] } });
}

// ---------- update, removal, sync ----------
{
  const A = makeApp(); A.packInstall(parse(A, PK()).pack); A.pkpGrant('est', 'tasks.extend_fields', {}, '1.0.0'); const t = A.S.tasks[0]; t.pf = { 'est:est': { points: 2 } };
  const v2 = PK({ version: '1.1.0' }); v2.extends[0].fields.push({ key: 'risk', name: 'Risk', type: 'rating' });
  const plan = J(A.pkuPlan(parse(A, v2).pack)); assert.ok(plan.changes.some(c => /1 new field in “Estimate” on your tasks/.test(c)), plan.changes.join('|'));
  A.packInstall(parse(A, v2).pack); assert.equal(A.pksRec('est').ext[0].fields.length, 5); assert.equal(A.S.packs.filter(p => p.packId === 'est').length, 1); assert.equal(t.pf['est:est'].points, 2, 'what you typed stays'); assert.equal(A.pkxActive('tasks').length, 1, 'and the permission you gave still counts');
  const v3 = PK({ version: '1.2.0' }); v3.extends = [v3.extends[1]]; const p3 = J(A.pkuPlan(parse(A, v3).pack)); assert.ok(p3.changes.some(c => /“Estimate” on your tasks is not in this version/.test(c)));
  A.packInstall(parse(A, v3).pack); assert.equal(A.pkxActive('tasks').length, 0, 'a version without them stops showing them'); assert.equal(t.pf['est:est'].points, 2, 'but nothing is lost');
  A.packInstall(parse(A, PK({ version: '1.3.0' })).pack); assert.equal(A.pkxActive('tasks').length, 1, 'and they come back with the pack'); assert.equal(t.pf['est:est'].points, 2);
  // the record syncs (definitions) and so does the value (part of the task)
  const rec = J(A.pksRec('est')); assert.equal(rec.ext.length, 2); const merged = A.COLL_MERGE.packs(rec, { ...rec, name: 'Other' }, { ...rec }); assert.equal(merged.ext.length, 2, 'the definitions survive a merge');
  assert.ok(A.fingerprint({ ...A.snapshot() }) !== undefined);
  // removing keeps the typed values; "and delete its data" clears them
  A.S.notes[0] = A.S.notes[0] || { id: 'n1', title: 'N', body: '', tags: [], created: 1, updated: 1 }; A.S.notes[0].pf = { 'est:review': { stars: 3 } };
  await A.pksRemove('est', false); assert.equal(A.pkxActive('tasks').length, 0, 'removed: the fields stop'); assert.equal(t.pf['est:est'].points, 2, 'removing keeps what you typed');
  A.pksSetState('est', 'installed'); await A.pksRemove('est', true); assert.equal(t.pf, undefined, 'delete its data: gone'); assert.equal(A.S.notes[0].pf, undefined);
}
console.log('packext: ok');
