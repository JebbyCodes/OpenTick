// 0.10.2: packs can read and write EVERY section (built in or added), by explicit permission, in OpenTick itself and for every call.
// Covers: the table of built-in sections (secnative.js) and the capabilities made from it, deny by default, the new "all my records" scope, per-section
// create / change / tick off / delete with real data, values that do not fit (nothing is half done), what a delete takes with it, the format-5 declared
// actions (create_record, edit_record, update_linked, delete_record), confirmation text, Undo that never overwrites newer work, panels that show a whole
// section, personal details of contacts, the permission merge laws with the new scope, and that nothing published before changes its format.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { makeApp, fakeIndexedDB, clock } from './harness.mjs';
const J = o => JSON.parse(JSON.stringify(o)), q = JSON.stringify, wait = ms => { clock.t += ms; };
const A = makeApp({ store: {}, indexedDB: fakeIndexedDB() });
const run = code => J(A.__run(code));
const api = (pk, m, ...a) => run(`pkApi(${q(pk)}).${m}(...${q(a)})`);
const grant = (pk, key, scope = {}) => A.__run(`pkpGrant(${q(pk)}, ${q(key)}, ${q(scope)}, '1.0.0')`);
const revoke = (pk, key) => A.__run(`pkpRevoke(${q(pk)}, ${q(key)}, 'r')`);
const S = () => A.S;
const install = (id, extra = {}) => { const r = A.packParse(JSON.stringify({ opentick: 'pack', format: 5, id, name: id, version: '1.0.0', sections: [{ key: 'main', name: id + ' section', fields: [{ key: 'cls', name: 'Class', type: 'reference', ref: { to: 'classes' } }, { key: 'txt', name: 'Text', type: 'text' }], entries: [{ key: 'e1', title: 'Entry one', vals: {} }] }], ...extra })); A.packInstall(r.pack, { kind: 'file' }); A.flush(); return r; };
const ALL = ['tasks', 'notes', 'habits', 'projects', 'contacts', 'countdowns', 'classes', 'lessons', 'periods', 'timezones', 'templates', 'lists', 'slots'];
const caps = t => Object.keys(run(`pkpTarget(${q(t)}).caps`));

/* ---------- 1. every built-in section is a target, and a capability exists only where OpenTick really implements it ---------- */
const found = run('saTargets().map(t => t.target)'); for (const t of ALL) assert.ok(found.includes(t), 'discovered: ' + t);
for (const t of ALL) { const ad = run(`(() => { const a = saAdapter(${q(t)}); return a ? { name: a.name, fields: a.fields().length } : null; })()`); assert.ok(ad && ad.fields > 0, t + ' has an adapter and fields'); assert.ok(caps(t).includes('search_records'), t + ' can be searched (once allowed)'); }
for (const bad of ['settings', 'vault', 'keys', 'credentials', 'sync', 'backup', 'statistics', 'history', 'boards', 'daysoff']) assert.equal(run(`saAdapter(${q(bad)})`), null, bad + ' is never reachable');
assert.ok(!caps('lists').includes('delete_records') && !caps('lists').includes('delete_own_records'), 'a task list cannot be deleted by a pack (OpenTick asks the person what happens to its tasks)');
assert.ok(caps('lists').includes('create_record') && caps('lists').includes('update_specific_fields'), 'but it can be created and renamed');
assert.ok(!caps('lessons').includes('complete_record') && caps('habits').includes('complete_record'), 'only sections with a "done" can be ticked off');
assert.ok(caps('habits').includes('read_statistics') && caps('habits').includes('list_records') && caps('projects').includes('list_records'), 'what 0.10.1 packs could already ask for is still there');
assert.deepEqual(run("pkpTarget('contacts').caps.view_record_summary.defFields"), ['title'], 'a contact defaults to the name only');
assert.deepEqual(run("pkpTarget('contacts').sensFields").sort(), ['address', 'birthday', 'email', 'notes', 'organisation', 'phone', 'role', 'tags', 'website'], 'every personal detail of a contact is marked');
assert.deepEqual(run("pkpTarget('contacts').caps.search_records.fields"), ['title'], 'a contact is searched by name only');
for (const t of ALL) for (const [cid, def] of Object.entries(run(`pkpTarget(${q(t)}).caps`))) assert.ok(def.kind && def.title, `${t}.${cid} has a kind and a title`);
assert.ok(run("pkpTarget('tasks').caps.update_specific_fields.records").includes('all') && run("pkpTarget('tasks').caps.delete_records.records").includes('all'), 'the scope "all" exists');

/* ---------- 2. deny by default, for EVERY section and EVERY call ---------- */
install('probe');
S().tasks.push(A.newTask({ title: 'Secret task' })); S().notes.push(A.newNote({ title: 'Secret note' })); const mkH = run("(() => { const h = { id: 'h1', name: 'Run', icon: '✓', color: '#4772fa', goal: { per: 'day', n: 1 }, created: todayStr(), log: {} }; S.habits.push(h); return h.id; })()");
A.flush();
for (const t of ALL) {
  for (const [m, args] of [['discover', [t]], ['fields', [t]], ['list', [t]], ['search', [t, 'a']], ['browse', [t]], ['create', [t, { title: 'x' }]], ['update', [t, 'nope', { title: 'x' }]], ['remove', [t, 'nope']], ['complete', [t, 'nope']], ['reopen', [t, 'nope']]]) {
    const r = api('probe', m, ...args); assert.equal(r.ok, false, `${t}.${m} is refused by default`); assert.ok(r.why && r.missing && r.missing.startsWith(t + '.'), `${t}.${m} says what is missing: ${JSON.stringify(r)}`);
    assert.equal(r.records, undefined); assert.equal(r.record, undefined, 'and returns nothing');
  }
}
assert.ok(run('S.pkact.filter(e => !e.ok).length') >= ALL.length * 10, 'every refusal is written to the activity list'); assert.ok(!JSON.stringify(S().pkact).includes('Secret'), 'which never holds record contents');
// a pack that is switched off, and a locked vault, are refused even with every permission
grant('probe', 'habits.search_records', { fields: ['title'] }); assert.equal(api('probe', 'search', 'habits', 'run').ok, true, 'allowed → works');
A.__run('Vault.locked = true'); const lk = api('probe', 'search', 'habits', 'run'); assert.equal(lk.ok, false, 'a locked vault refuses everything'); assert.ok(/locked/i.test(lk.why), lk.why); A.__run('Vault.locked = false');
assert.equal(api('probe', 'search', 'habits', 'run').ok, true, 'and works again once unlocked');

/* ---------- 3. reading: only the fields the person allowed, personal details only when named ---------- */
const ct = run("(() => { const c = ctNormalise({ id: 'c1', name: 'Ann Lee', org: 'Acme', role: 'Boss', emails: [{ l: 'work', v: 'ann@acme.test' }, { l: 'home', v: 'ann@home.test' }], phones: [{ l: '', v: '0123' }], addr: '1 High St', bday: '1990-05-17', notes: 'private note', created: 1 }); S.contacts.push(c); return c.id; })()");
grant('probe', 'contacts.search_records', { fields: ['title'] }); grant('probe', 'contacts.view_record_summary', { fields: ['title'] });
assert.deepEqual(api('probe', 'search', 'contacts', 'ann').records, [{ id: ct, title: 'Ann Lee' }], 'a contact is found by name and only the name comes back');
assert.deepEqual(api('probe', 'summary', 'contacts', ct, ['title']).record, { id: ct, title: 'Ann Lee' });
const sm = api('probe', 'summary', 'contacts', ct, ['title', 'email']); assert.equal(sm.ok, false, 'the e-mail address is refused when it was not allowed'); assert.ok(/email/.test(sm.why), sm.why); assert.equal(sm.record, undefined);
assert.equal(api('probe', 'details', 'contacts', ct).ok, false, 'and so is reading everything');
grant('probe', 'contacts.view_record_summary', { fields: ['title', 'email'] }); const em = api('probe', 'summary', 'contacts', ct, ['title', 'email']).record; assert.deepEqual(em, { id: ct, title: 'Ann Lee', email: 'ann@acme.test' }, 'named, allowed, and only that field'); assert.ok(!JSON.stringify(em).includes('0123') && !JSON.stringify(em).includes('private'));
assert.match(run(`pkpLine('contacts.view_record_summary', { fields: ['title', 'email'] }).wide`), /Personal details/, 'the screen flags personal details');
assert.equal(run(`pkpLine('contacts.view_record_summary', { fields: ['title'] }).wide`), '', 'and not a name alone');

/* ---------- 4. writing in every section, with real data ---------- */
const W = (t, cs, scope = {}) => { for (const c of cs) grant('probe', t + '.' + c, scope[c] || {}); };
const own = { update_specific_fields: { records: 'all', fields: ['title', 'color'] }, delete_records: { records: 'all' } };
// habits
W('habits', ['create_record', 'search_records', 'view_record_summary', 'complete_record', 'reopen_record'], { view_record_summary: { fields: ['title', 'color', 'period', 'goal', 'done-today'] }, complete_record: { records: 'all' }, reopen_record: { records: 'all' } }); grant('probe', 'habits.update_specific_fields', { records: 'all', fields: ['title', 'color', 'period', 'goal'] }); grant('probe', 'habits.delete_records', { records: 'all' });
const nh = api('probe', 'create', 'habits', { title: '  Read 20 pages ', period: 'week', goal: 3, color: '#12a9c7' }); assert.equal(nh.ok, true, JSON.stringify(nh)); const hrec = S().habits.find(h => h.id === nh.id);
assert.deepEqual(J([hrec.name, hrec.goal, hrec.color]), ['Read 20 pages', { per: 'week', n: 3 }, '#12a9c7'], 'a habit is made the way the app makes one');
assert.equal(api('probe', 'create', 'habits', { title: '' }).ok, false, 'a habit needs a name'); assert.equal(api('probe', 'create', 'habits', { title: 'x', stuff: 1 }).ok, false, 'a field that does not exist is refused');
assert.equal(api('probe', 'complete', 'habits', mkH).ok, true); assert.equal(S().habits.find(h => h.id === mkH).log[A.__run('todayStr()')], 1, 'check-in is today’s log'); assert.equal(api('probe', 'reopen', 'habits', mkH).ok, true); assert.equal(Object.keys(S().habits.find(h => h.id === mkH).log).length, 0, 'and can be taken back');
// atomic: one bad value and nothing changes
const bad1 = api('probe', 'update', 'habits', mkH, { title: 'Renamed', goal: 99 }); assert.equal(bad1.ok, false); assert.ok(/nothing was changed/.test(bad1.why), bad1.why); assert.equal(S().habits.find(h => h.id === mkH).name, 'Run', 'a change that does not fit is not half done');
assert.equal(api('probe', 'update', 'habits', mkH, { title: 'Run daily', color: '#e5484d' }).ok, true); assert.equal(S().habits.find(h => h.id === mkH).name, 'Run daily');
assert.equal(api('probe', 'update', 'habits', mkH, { icon: 'x' }).ok, false, 'a field that is not writable is refused');
assert.equal(api('probe', 'remove', 'habits', nh.id).ok, true); assert.ok(!S().habits.some(h => h.id === nh.id), 'deleted');
// projects, countdowns, templates, timezones, lists, slots
for (const t of ['projects', 'countdowns', 'templates', 'timezones', 'lists', 'slots']) { for (const c of ['create_record', 'update_specific_fields', 'search_records', 'view_record_summary']) grant('probe', `${t}.${c}`, c === 'update_specific_fields' ? { records: 'all', fields: caps && run(`pkpTarget(${q(t)}).caps.update_specific_fields.fields`) } : c === 'view_record_summary' ? { fields: ['title'] } : {}); if (caps(t).includes('delete_records')) grant('probe', t + '.delete_records', { records: 'all' }); }
const pj = api('probe', 'create', 'projects', { title: 'Garden' }); assert.equal(pj.ok, true); assert.equal(S().projects.find(p => p.id === pj.id).name, 'Garden'); assert.ok(/^#/.test(S().projects.find(p => p.id === pj.id).color), 'it gets a colour like any project');
assert.equal(api('probe', 'update', 'projects', pj.id, { title: 'Allotment', color: 'blue' }).ok, false, 'a colour that is not a colour is refused'); assert.equal(S().projects.find(p => p.id === pj.id).name, 'Garden', 'and nothing changed');
S().tasks.push(A.newTask({ title: 'Dig', projectId: pj.id })); assert.equal(api('probe', 'remove', 'projects', pj.id).ok, true); assert.ok(S().tasks.some(t => t.title === 'Dig'), 'deleting a project leaves its tasks (as when you delete one)');
const cd = api('probe', 'create', 'countdowns', { title: 'Exam day', date: '2027-06-30', time: '9:30' }); assert.equal(cd.ok, true, JSON.stringify(cd)); assert.deepEqual(J([S().countdowns.find(c => c.id === cd.id).date, S().countdowns.find(c => c.id === cd.id).time]), ['2027-06-30', '09:30']);
for (const badv of [{ title: 'x', date: '2027-02-30' }, { title: 'x', date: 'tomorrow' }, { title: 'x', date: '2027-06-30', time: '25:00' }, { date: '2027-06-30' }]) assert.equal(api('probe', 'create', 'countdowns', badv).ok, false, 'refused: ' + q(badv));
assert.equal(api('probe', 'update', 'countdowns', cd.id, { date: '2027-07-01' }).ok, true); assert.equal(api('probe', 'update', 'countdowns', cd.id, { date: '2027-13-01' }).ok, false); assert.equal(S().countdowns.find(c => c.id === cd.id).date, '2027-07-01');
const tz = api('probe', 'create', 'timezones', { title: 'Tokyo', zone: 'Asia/Tokyo' }); assert.equal(tz.ok, true); assert.equal(api('probe', 'create', 'timezones', { title: 'Nowhere', zone: 'Mars/Olympus' }).ok, false, 'a time zone that does not exist is refused');
assert.equal(api('probe', 'update', 'timezones', tz.id, { zone: 'Mars/Olympus' }).ok, false, 'and so is changing one to a zone that does not exist'); assert.equal(S().zones.find(z => z.id === tz.id).tz, 'Asia/Tokyo'); assert.equal(api('probe', 'update', 'timezones', tz.id, { zone: 'Europe/Paris' }).ok, true);
const tp = api('probe', 'create', 'templates', { title: 'Weekly review', body: 'one\ntwo', tags: ['#Work'] }); assert.equal(tp.ok, true); assert.deepEqual(J(S().templates.find(t => t.id === tp.id).tags), ['work']);
const ls = api('probe', 'create', 'lists', { title: 'Errands' }); assert.equal(ls.ok, true); assert.equal(api('probe', 'remove', 'lists', ls.id).ok, false, 'no delete for lists'); assert.ok(S().lists.some(l => l.id === ls.id));
assert.equal(api('probe', 'update', 'lists', 'inbox', { title: 'Hacked' }).ok, false, 'the Inbox is not offered at all (it is not in the list)');
const sl = api('probe', 'create', 'slots', { title: 'Choir', days: [2, 4], start: '18:00', end: '19:30', location: 'Hall' }); assert.equal(sl.ok, true, JSON.stringify(sl)); assert.deepEqual(J(S().slots.find(s => s.id === sl.id).days), [2, 4]);
assert.equal(api('probe', 'create', 'slots', { title: 'Backwards', days: [1], start: '19:00', end: '18:00' }).ok, false, 'a slot that ends before it starts is refused'); assert.equal(api('probe', 'create', 'slots', { title: 'x', days: [9], start: '18:00', end: '19:00' }).ok, false);
S().tasks.push(A.newTask({ title: 'Sing', slotId: sl.id })); assert.equal(api('probe', 'remove', 'slots', sl.id).ok, true); assert.equal(S().tasks.find(t => t.title === 'Sing').slotId, null, 'deleting a slot unlinks its tasks, as it does for a person');

/* ---------- 5. Classes: subjects, lesson times and lessons ---------- */
for (const t of ['classes', 'periods', 'lessons']) { for (const c of ['create_record', 'update_specific_fields', 'search_records', 'view_record_summary']) grant('probe', `${t}.${c}`, c === 'update_specific_fields' ? { records: 'all', fields: run(`pkpTarget(${q(t)}).caps.update_specific_fields.fields`) } : c === 'view_record_summary' ? { fields: run(`pkpTarget(${q(t)}).caps.view_record_summary.fields`) } : {}); grant('probe', t + '.delete_records', { records: 'all' }); grant('probe', t + '.list_records', {}); }
const pr = api('probe', 'create', 'periods', { start: '08:00', end: '08:45', title: 'P1' }); assert.equal(pr.ok, true, JSON.stringify(pr)); assert.equal(api('probe', 'create', 'periods', { start: '09:00', end: '08:00' }).ok, false, 'a period must end after it starts'); assert.equal(api('probe', 'update', 'periods', pr.id, { end: '07:00' }).ok, false);
const m1 = api('probe', 'create', 'classes', { title: 'Mathematics', short: 'Maths', room: 'B2' }); assert.equal(m1.ok, true); const m2 = api('probe', 'create', 'classes', { title: 'History' }); assert.equal(S().school.find(r => r.id === m1.id).k, 'subject');
const l1 = api('probe', 'create', 'lessons', { class: 'classes/' + m1.id, day: 1, period: 'periods/' + pr.id, room: 'B3' }); assert.equal(l1.ok, true, JSON.stringify(l1)); assert.equal(S().school.find(r => r.id === l1.id).subjectId, m1.id);
const dup = api('probe', 'create', 'lessons', { class: m2.id, day: 1, period: pr.id }); assert.equal(dup.ok, false, 'a second lesson in the same period is refused, never replaced'); assert.ok(/already a lesson/.test(dup.why), dup.why); assert.equal(S().school.filter(r => r.k === 'lesson').length, 1);
assert.equal(api('probe', 'create', 'lessons', { class: 'classes/nope', day: 2, period: pr.id }).ok, false, 'a class that does not exist'); assert.equal(api('probe', 'create', 'lessons', { class: m1.id, day: 7, period: pr.id }).ok, false, 'a weekday that does not exist');
const l2 = api('probe', 'create', 'lessons', { class: m2.id, day: 2, period: pr.id }); assert.equal(l2.ok, true); assert.equal(api('probe', 'update', 'lessons', l2.id, { day: 1 }).ok, false, 'moving a lesson onto another is refused'); assert.equal(S().school.find(r => r.id === l2.id).day, 2);
assert.equal(api('probe', 'update', 'lessons', l2.id, { room: 'C1', class: 'classes/' + m1.id }).ok, true); assert.equal(S().school.find(r => r.id === l2.id).subjectId, m1.id);
assert.deepEqual(api('probe', 'summary', 'lessons', l1.id, ['title', 'start', 'end', 'day', 'room']).record, { id: l1.id, title: 'Mathematics', start: '08:00', end: '08:45', day: 1, room: 'B3' }, 'a lesson reads as its class, times, day and room');
// a task can be an exam or homework of a class
grant('probe', 'tasks.create_record'); grant('probe', 'tasks.update_specific_fields', { records: 'all', fields: ['title', 'kind', 'class'] });
const ex = api('probe', 'create', 'tasks', { title: 'Mock exam', kind: 'exam', class: 'classes/' + m1.id, due: '2027-01-12' }); assert.equal(ex.ok, true); assert.deepEqual(J([S().tasks.find(t => t.id === ex.id).kind, S().tasks.find(t => t.id === ex.id).subjectId]), ['exam', m1.id], 'an exam of a class, the way the app records one');
assert.equal(api('probe', 'create', 'tasks', { title: 'x', class: 'classes/nope' }).ok, false); assert.equal(api('probe', 'update', 'tasks', ex.id, { kind: 'homework', class: 'classes/nope' }).ok, false, 'a missing class refuses the whole change'); assert.equal(S().tasks.find(t => t.id === ex.id).kind, 'exam');
// deleting a class takes its lessons with it and unlinks tasks, as it does for a person; Undo (pkaPlan) puts it all back
const plan = A.__run(`(() => { globalThis.__p = pkaPlan('classes'); const r = pkApi('probe').remove('classes', ${q(m1.id)}); globalThis.__u = globalThis.__p.done(); return r.ok; })()`); assert.equal(plan, true);
assert.ok(!S().school.some(r => r.id === m1.id) && !S().school.some(r => r.id === l1.id) && !S().school.some(r => r.id === l2.id), 'the class and its lessons are gone'); assert.equal(S().tasks.find(t => t.id === ex.id).subjectId, '', 'the exam stays, unlinked');
assert.ok(A.__run('globalThis.__u()') >= 3, 'Undo restored them'); assert.ok(S().school.some(r => r.id === m1.id) && S().school.some(r => r.id === l1.id), 'the class and its lessons are back'); assert.equal(S().tasks.find(t => t.id === ex.id).subjectId, m1.id, 'and the exam is linked again');
// deleting a period takes its lessons
assert.equal(api('probe', 'remove', 'periods', pr.id).ok, true); assert.equal(S().school.filter(r => r.k === 'lesson').length, 0);
// contact write: the first e-mail changes, the other survives
grant('probe', 'contacts.create_record'); grant('probe', 'contacts.update_specific_fields', { records: 'all', fields: ['title', 'email', 'phone'] });
assert.equal(api('probe', 'update', 'contacts', ct, { email: 'new@acme.test', phone: '' }).ok, true); const c1 = S().contacts.find(c => c.id === ct); assert.deepEqual(J(c1.emails.map(e => e.v)), ['new@acme.test', 'ann@home.test'], 'only the first address changed'); assert.deepEqual(J(c1.phones), [], 'an empty value clears it');
assert.equal(api('probe', 'update', 'contacts', ct, { notes: 'x' }).ok, false, 'notes were not in the permission'); assert.equal(api('probe', 'update', 'contacts', ct, { birthday: '1990-02-31' }).ok, false, 'not a real date');

/* ---------- 6. scopes: made by the pack · linked to it · ANY of yours ---------- */
install('scoped'); S().notes.push(A.newNote({ id: 'mine', title: 'My own note' })); A.flush();
grant('scoped', 'notes.create_record'); grant('scoped', 'notes.update_specific_fields', { records: 'pack-created', fields: ['title'] }); grant('scoped', 'notes.delete_records', { records: 'pack-created' });
const mine = api('scoped', 'create', 'notes', { title: 'Made by the pack' }); assert.equal(mine.ok, true);
assert.equal(api('scoped', 'update', 'notes', mine.id, { title: 'Changed' }).ok, true, 'its own record'); const refusedOwn = api('scoped', 'update', 'notes', 'mine', { title: 'Overwritten' }); assert.equal(refusedOwn.ok, false, 'not yours'); assert.ok(/only covers records this pack made/.test(refusedOwn.why), refusedOwn.why); assert.equal(S().notes.find(n => n.id === 'mine').title, 'My own note');
assert.equal(api('scoped', 'remove', 'notes', 'mine').ok, false, 'delete_records with the narrow scope cannot delete yours'); assert.ok(S().notes.some(n => n.id === 'mine'));
grant('scoped', 'notes.update_specific_fields', { records: 'all', fields: ['title'] }); assert.equal(api('scoped', 'update', 'notes', 'mine', { title: 'Now allowed' }).ok, true, 'widened to all (a new grant, shown as wide)'); assert.equal(S().notes.find(n => n.id === 'mine').title, 'Now allowed');
assert.equal(api('scoped', 'update', 'notes', 'mine', { body: 'x' }).ok, false, 'but only the fields it was given'); revoke('scoped', 'notes.update_specific_fields'); assert.equal(api('scoped', 'update', 'notes', 'mine', { title: 'again' }).ok, false, 'turning it off takes effect at once');
grant('scoped', 'notes.delete_records', { records: 'all' }); assert.equal(api('scoped', 'remove', 'notes', 'mine').ok, true); assert.ok(!S().notes.some(n => n.id === 'mine'), 'any record can be deleted once that was allowed');
assert.equal(S().pkact.filter(e => e.packId === 'scoped' && e.op === 'delete' && e.ok).length, 1, 'and it is in the activity list'); assert.match(run("S.pkact.filter(e => e.op === 'delete' && e.ok).pop().cap"), /notes\.delete_records/, 'under the permission that allowed it');
// linked: a pack that linked its entry to a record may change it
install('linker'); const ent = S().centries.find(e => S().csections.find(s => s.id === e.sid && s.packId === 'linker')); grant('linker', 'habits.link_records'); grant('linker', 'habits.update_specific_fields', { records: 'pack-linked', fields: ['title'] });
const lh = run("(() => { const h = { id: 'h2', name: 'Stretch', icon: '✓', color: '#4772fa', goal: { per: 'day', n: 1 }, created: todayStr(), log: {} }; S.habits.push(h); return h.id; })()"); A.flush();
assert.equal(api('linker', 'update', 'habits', lh, { title: 'x' }).ok, false, 'not linked yet'); assert.equal(api('linker', 'link', ent.id, 'habits', lh).ok, true); assert.equal(api('linker', 'update', 'habits', lh, { title: 'Stretch daily' }).ok, true, 'linked → allowed'); assert.equal(S().habits.find(h => h.id === 'h2').name, 'Stretch daily');
// a narrower grant is still narrower than what was asked: the screen cannot grant wider than the manifest (pkpScopeAnd)
assert.deepEqual(run("pkpScopeAnd({ records: 'all', fields: ['a','b'] }, { records: 'pack-created', fields: ['b'] })"), { records: 'pack-created', fields: ['b'] }, 'scopes intersect to the narrower side');

/* ---------- 7. manifests: wide things are explicit, unknown things are refused out loud ---------- */
const PK = { opentick: 'pack', format: 5, id: 'plan', name: 'Planner', version: '1.0.0',
  permissions: { sections: [
    { id: 'classes', reason: 'Show and add your classes', capabilities: [{ id: 'search_records', scope: { fields: ['title'] } }, { id: 'view_record_summary', scope: { fields: ['title', 'room'] } }, { id: 'list_records' }, { id: 'create_record' }, { id: 'update_specific_fields', scope: { records: 'all', fields: ['room'] }, reason: 'To move a class to another room' }, { id: 'delete_records', scope: { records: 'all' } }] },
    { id: 'habits', reason: 'Check in', capabilities: [{ id: 'view_relationships' }, { id: 'complete_record', scope: { records: 'pack-linked' } }, { id: 'link_records' }] },
    { id: 'contacts', capabilities: [{ id: 'search_records' }, { id: 'view_record_summary', scope: { fields: ['title', 'email'] }, required: true }] },
    { id: 'lessons', capabilities: [{ id: 'list_records' }, { id: 'view_record_summary', scope: { fields: ['title', 'day', 'start', 'end', 'room'] } }] },
    { id: 'lists', capabilities: [{ id: 'delete_records' }, { id: 'create_record' }] }] },
  sections: [{ key: 'c', name: 'Class notes', fields: [{ key: 'topic', name: 'Topic', type: 'text' }, { key: 'cls', name: 'Class', type: 'reference', ref: { to: 'classes' } }], entries: [{ key: 'n1', title: 'Week 1', vals: { topic: 'Algebra' } }],
    actions: [
      { id: 'mk', name: 'Add class', op: 'create_record', target: 'classes', map: { title: '{title}', room: 'A1' } },
      { id: 'room', name: 'Change room', op: 'edit_record', target: 'classes', map: { room: '{topic}' } },
      { id: 'rm', name: 'Delete class', op: 'delete_record', target: 'classes' },
      { id: 'hab', name: 'Check in', op: 'complete_linked', target: 'habits' },
      { id: 'bad', name: 'Wrong field', op: 'create_record', target: 'classes', map: { title: '{title}', teacher: 'Mr X', icon: 'x' } },
      { id: 'noperm', name: 'No permission', op: 'create_record', target: 'templates', map: { title: 'x' } }],
    related: [{ target: 'lessons', show: 'all', limit: 5, fields: ['title', 'day', 'start', 'end', 'room'], title: 'Your timetable' }, { target: 'classes', fields: ['title', 'room'] }] }] };
const P = A.packParse(JSON.stringify(PK)); const pw = J(P.warnings).join(' | ');
assert.ok(/fills “teacher”/.test(pw) && /fills “icon”/.test(pw), 'a field that cannot be written is reported and left out of the action: ' + pw); assert.ok(/needs permissions the pack does not ask for \(templates\.create_record\)/.test(pw), 'an action without its permission is left out');
const pk = J(P.pack); const acts = pk.sections[0].actions; assert.deepEqual(acts.map(a => a.id), ['mk', 'room', 'rm', 'hab', 'bad'], 'the others were kept'); assert.deepEqual(Object.keys(acts.find(a => a.id === 'bad').map), ['title'], 'only the writable part of "bad" is kept');
assert.equal(A.__run(`packFormatNeeded(${q(pk)})`), 5, 'this is format 5'); assert.equal(pk.sections[0].related[0].show, 'all'); assert.equal(pk.sections[0].related[0].limit, 5);
assert.equal(pk.permissions.sections.find(s => s.id === 'classes').capabilities.find(c => c.id === 'update_specific_fields').scope.records, 'all', 'the scope "all" is kept when the pack asks for it');
assert.equal(pk.permissions.sections.find(s => s.id === 'lists').capabilities.some(c => c.id === 'delete_records'), false, 'a permission OpenTick does not offer on that section is refused: ' + pw); assert.ok(/does not exist in this version/.test(pw) || /delete_records/.test(pw));
const odd = J(A.packParse(JSON.stringify({ ...PK, id: 'odd', permissions: { sections: [{ id: 'classes', capabilities: [{ id: 'update_specific_fields', scope: { records: 'everything', fields: ['room'] } }, { id: 'delete_records', scope: { records: 'all' } }] }] } })).warnings).join(' | '); assert.ok(/everything/.test(odd), 'an unknown scope is refused, not widened: ' + odd);
// nothing published before changes its format
{ const dir = (process.env.OPENTICK_PACKS_DIR || new URL('../../OpenTick-Packs/', import.meta.url).pathname.replace(/\/$/, '')) + '/packs'; let n = 0; try { for (const f of readdirSync(dir).filter(f => f.endsWith('.json'))) { const j = JSON.parse(readFileSync(dir + '/' + f, 'utf8')), r = A.packParse(JSON.stringify(j)); const f2 = A.__run(`packFormatNeeded(${q(J(r.pack))})`); assert.ok(f2 <= j.format, `${f}: still needs format ${f2}, declares ${j.format}`); n++; } assert.ok(n >= 10, 'checked the published packs: ' + n); } catch (e) { if (e.code !== 'ENOENT') throw e; console.log('(published packs not found next to this repository: skipped)'); } }

/* ---------- 8. the declared actions, end to end (as the buttons run them) ---------- */
A.packInstall(P.pack, { kind: 'file' }); A.flush();
const sec = () => S().csections.find(s => s.packId === 'plan'), entry = () => S().centries.find(e => e.sid === sec().id);
const act = id => J(sec().actions.find(a => a.id === id));
const go = id => run(`pkaRun(S.csections.find(s => s.packId === 'plan'), S.centries.find(e => e.title === 'Week 1'), ${q(act(id))})`);
const hits = go('mk'); assert.equal(hits.ok, false, 'nothing is allowed yet'); assert.match(hits.why, /not allowed|have not allowed/i);
for (const [key, scope] of [['classes.create_record', {}], ['classes.search_records', { fields: ['title'] }], ['classes.view_record_summary', { fields: ['title', 'room'] }], ['classes.update_specific_fields', { records: 'pack-created', fields: ['room'] }], ['classes.delete_records', { records: 'pack-created' }], ['habits.view_relationships', {}], ['habits.complete_record', { records: 'pack-linked' }], ['habits.link_records', {}], ['lessons.list_records', {}], ['lessons.view_record_summary', { fields: ['title', 'day', 'start', 'end', 'room'] }]]) grant('plan', key, scope);
const made = go('mk'); assert.equal(made.ok, true, JSON.stringify(made)); const mc = S().school.find(r => r.id === made.made); assert.deepEqual(J([mc.name, mc.room]), ['Week 1', 'A1'], 'create_record fills the new class from the entry');
// edit: the pack made this class, so the narrow scope covers it; the person's own class is refused until "all" is allowed
const myCls = run("(() => { const s = { id: 'mine1', k: 'subject', name: 'Physics', short: '', room: 'P1', teacherId: '', color: '#4772fa', icon: '' }; S.school.push(s); return s.id; })()");
const ed = (id) => run(`pkaRunPicked(S.csections.find(s => s.packId === 'plan'), S.centries.find(e => e.title === 'Week 1'), ${q(act('room'))}, ${q(id)})`);
assert.equal(ed(made.made).ok, true); assert.equal(S().school.find(r => r.id === made.made).room, 'Algebra', 'edit_record fills fields from the entry'); const nope = ed(myCls); assert.equal(nope.ok, false); assert.equal(S().school.find(r => r.id === myCls).room, 'P1', 'your own class is untouched under the narrow scope');
grant('plan', 'classes.update_specific_fields', { records: 'all', fields: ['room'] }); const ok2 = ed(myCls); assert.equal(ok2.ok, true); assert.equal(S().school.find(r => r.id === myCls).room, 'Algebra'); assert.equal(typeof A.__run('typeof 0'), 'string');
// the confirmation says what will happen, in words, naming the record and the values
const ct1 = run(`pkaConfirmText(S.csections.find(s => s.packId === 'plan'), S.centries.find(e => e.title === 'Week 1'), ${q(act('room'))}, ${q(myCls)})`); assert.match(ct1, /Change “Physics” in Classes\?/); assert.match(ct1, /usual room: Algebra/);
const ct2 = run(`pkaConfirmText(S.csections.find(s => s.packId === 'plan'), S.centries.find(e => e.title === 'Week 1'), ${q(act('rm'))}, ${q(myCls)})`); assert.match(ct2, /Delete “Physics” from Classes\?/); assert.match(ct2, /undo it straight afterwards/);
assert.equal(run(`pkaAsksFirst(${q(act('room'))}) && pkaAsksFirst(${q(act('rm'))}) && !pkaAsksFirst(${q(act('mk'))})`), true, 'edit and delete ask first; create does not need to');
// delete a record that is not the pack’s: refused under the narrow scope, done (and undoable) once "all" is allowed
const rmv = id => run(`(() => { globalThis.__r = pkaRunPicked(S.csections.find(s => s.packId === 'plan'), S.centries.find(e => e.title === 'Week 1'), ${q(act('rm'))}, ${q(id)}); return { ok: __r.ok, why: __r.why, undo: typeof __r.undo }; })()`);
assert.equal(rmv(myCls).ok, false); assert.ok(S().school.some(r => r.id === myCls), 'not deleted'); grant('plan', 'classes.delete_records', { records: 'all' }); const rr = rmv(myCls); assert.equal(rr.ok, true, JSON.stringify(rr)); assert.equal(rr.undo, 'function'); assert.ok(!S().school.some(r => r.id === myCls));
assert.equal(A.__run('globalThis.__r.undo()') >= 1, true); assert.ok(S().school.some(r => r.id === myCls), 'Undo put it back');
// Undo never overwrites newer work: change it again after, and Undo leaves it alone
const rr2 = rmv(myCls); assert.equal(rr2.ok, true); A.__run(`S.school.push({ id: ${q(myCls)}, k: 'subject', name: 'Physics (re-made by me)', short: '', room: '', teacherId: '', color: '#4772fa', icon: '' })`); A.__run('globalThis.__r.undo()'); assert.equal(S().school.filter(r => r.id === myCls).length, 1, 'no duplicate'); assert.equal(S().school.find(r => r.id === myCls).name, 'Physics (re-made by me)', 'what the person did after is not overwritten');
// check-in through a link
const hl = S().habits.find(h => h.id === 'h2'); A.__run(`(() => { const e = S.centries.find(e => e.title === 'Week 1'); e.links = [{ t: 'habits', id: 'h2' }]; })()`); const ck = go('hab'); assert.equal(ck.ok, true, JSON.stringify(ck)); assert.equal(S().habits.find(h => h.id === 'h2').log[A.__run('todayStr()')], 1, 'complete_linked works on habits too'); void hl;
// update_linked: only what the entry is linked to, only the fields allowed, each record checked again; a refusal on one does not stop the others
grant('plan', 'habits.update_specific_fields', { records: 'pack-linked', fields: ['title'] });
{ const ul = { id: 'ul', name: 'Rename habits', op: 'update_linked', target: 'habits', map: { title: 'Habit: {title}' } }, runUl = () => run(`pkaRun(S.csections.find(s => s.packId === 'plan'), S.centries.find(e => e.title === 'Week 1'), ${q(ul)})`);
  const r = runUl(); assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.changed, 1); assert.equal(S().habits.find(h => h.id === 'h2').name, 'Habit: Week 1', 'the linked habit was renamed'); assert.equal(S().habits.find(h => h.id === mkH).name, 'Run daily', 'one that is not linked was not touched');
  assert.match(run(`pkaConfirmText(S.csections.find(s => s.packId === 'plan'), S.centries.find(e => e.title === 'Week 1'), ${q(ul)}, '')`), /Change the 1 habits linked to this entry\? .* will set: name: Habit: Week 1/);
  A.__run(`globalThis.__e = S.centries.find(e => e.title === 'Week 1'); __e.links.push({ t: 'habits', id: ${q(mkH)} })`); const r2 = runUl(); assert.equal(r2.changed, 2, 'two are linked now (the scope is "linked")'); assert.equal(S().habits.find(h => h.id === mkH).name, 'Habit: Week 1');
  revoke('plan', 'habits.update_specific_fields'); const r3 = runUl(); assert.equal(r3.ok, false); assert.equal(S().habits.find(h => h.id === 'h2').name, 'Habit: Week 1'); }
// panels: a whole section, cut to the fields allowed, with a reason when not
A.__run(`S.school.push({ id: 'per1', k: 'period', start: '08:00', end: '08:45', brk: false, label: 'P1' }, { id: 'sub1', k: 'subject', name: 'Maths', short: '', room: 'B', teacherId: '', color: '#4772fa', icon: '' }, { id: 'les1', k: 'lesson', day: 3, periodId: 'per1', subjectId: 'sub1', room: 'B', teacherId: '', week: 0 })`);
const html = run(`pkpRelatedHtml(S.csections.find(s => s.packId === 'plan'), S.centries.find(e => e.title === 'Week 1'))`); assert.match(html, /Your timetable/); assert.match(html, /Maths/); assert.match(html, /start: 08:00/); assert.match(html, /day: 3/, 'the section is shown, cut to the fields allowed');
revoke('plan', 'lessons.list_records'); const html2 = run(`pkpRelatedHtml(S.csections.find(s => s.packId === 'plan'), S.centries.find(e => e.title === 'Week 1'))`); assert.ok(!/Maths/.test(html2.split('Your timetable')[1].split('Classes')[0] || ''), 'refused → nothing shown'); assert.match(html2, /Review permissions/);

// a section exported as a pack asks for exactly what its actions fill, never for wider records than the default
{ const pm = run(`pkaPermsFor([{ actions: [{ id: 'a', name: 'x', op: 'edit_record', target: 'classes', map: { room: 'x' } }, { id: 'b', name: 'y', op: 'delete_record', target: 'classes', map: {} }], related: [] }])`), cl = pm.sections.find(x => x.id === 'classes').capabilities;
  assert.deepEqual(cl.find(c => c.id === 'update_specific_fields').scope.fields.sort(), ['room', 'title'], 'the fields it fills are in the permission'); assert.notEqual(cl.find(c => c.id === 'update_specific_fields').scope.records, 'all', 'and the records stay at the narrow default'); assert.notEqual((cl.find(c => c.id === 'delete_records').scope || {}).records, 'all'); }
// a reference field can point at every built-in section, the new ones needing format 5 (and the old ones still format 4)
for (const to of ['classes', 'lessons', 'periods', 'timezones', 'templates', 'lists', 'slots', 'contacts', 'habits']) {
  const r = A.packParse(JSON.stringify({ opentick: 'pack', format: 5, id: 'refto-' + to, name: 'r', version: '1.0.0', sections: [{ key: 's', name: 'S', fields: [{ key: 'r', name: 'R', type: 'reference', ref: { to } }] }] }));
  assert.deepEqual(J(r.warnings), [], to + ': read without a warning'); assert.equal(r.pack.sections[0].fields[0].type, 'reference', to + ' stays a reference field, not text'); assert.equal(r.pack.sections[0].fields[0].ref.to, to);
  assert.equal(A.packFormatNeeded(r.pack), /^(contacts|habits)$/.test(to) ? 4 : 5, to + ': the format it needs');
}
/* ---------- 9. the install screen: wide is never pre-ticked, and says so ---------- */
const blk = run(`pkpInstallBlock(${q({ ...pk, id: 'plan-new' })})`); // (a pack that is not installed yet: for the installed one these are already allowed)
 assert.match(blk, /Wide: any of your records/); const required = /<input type="checkbox" data-pkp="contacts\.view_record_summary"( checked)?/.exec(blk); assert.ok(required, 'listed'); assert.ok(!required[1], 'a required permission that shows personal details is not pre-ticked');
assert.match(blk, /Personal details/); assert.ok(!/data-pkp="classes\.update_specific_fields"[^>]*checked/.test(blk), 'a wide permission starts un-ticked');
const mgr = run("(() => { pksRec('plan'); return pkpManagerHtml('plan'); })()"); assert.match(mgr, /data-pkr=/); assert.match(mgr, /Which records/);

/* ---------- 10. the merge laws with the new scope: access never widens by merging ---------- */
const cap = (gr, e, rv, scope) => ({ rv, rk: rv ? 'r' : '', gr, e, scope, ver: '1', dev: 'd' });
const mrg = (a, b) => run(`pkpMergeCap(${q(a)}, ${q(b)})`);
const m = mrg(cap(10, 0, 0, { records: 'all', fields: ['room'] }), cap(11, 0, 0, { records: 'pack-created', fields: ['room'] })); assert.equal(m.scope.records, 'pack-created', 'two copies of a grant meet at the narrower scope');
assert.deepEqual(mrg(cap(10, 0, 0, { records: 'all' }), cap(11, 0, 0, { records: 'pack-linked' })).scope, { records: 'pack-linked' }); assert.deepEqual(mrg(cap(11, 0, 0, { records: 'pack-linked' }), cap(10, 0, 0, { records: 'all' })).scope, { records: 'pack-linked' }, 'commutative');
const rv = mrg(cap(10, 0, 0, { records: 'all' }), { rv: 20, rk: 'r', gr: 0, e: 0, scope: {}, ver: '1', dev: 'e' }); assert.equal(rv.gr, 0, 'a revocation on any device wins over a wide grant made before it');
assert.equal(run(`pkpNormCap(${q({ gr: 5, e: 0, rv: 0, scope: { records: 'all' } })}).scope.records`), 'all'); assert.equal(A.__run(`pkpNormCap(${q({ gr: 5, e: 0, rv: 0, scope: { records: 'whatever' } })}).scope.records`) || '', '', 'an unknown records scope is dropped');

/* ---------- 11. undo of a record a pack made in any built-in section ---------- */
const hh = api('probe', 'create', 'habits', { title: 'Undo me' }); const ev = run(`S.pkact.find(e => e.op === 'create' && e.rec === ${q(hh.id)})`); assert.equal(run(`pkpUndo(${q(ev.id)})`).ok, true); assert.ok(!S().habits.some(h => h.id === hh.id), 'the activity list can undo what a pack made in any section');
const kc = api('probe', 'create', 'classes', { title: 'Undo me too' }); const ev2 = run(`S.pkact.find(e => e.op === 'create' && e.rec === ${q(kc.id)})`); assert.equal(run(`pkpUndo(${q(ev2.id)})`).ok, true); assert.ok(!S().school.some(r => r.id === kc.id));

console.log('all-sections tests passed (13 sections: deny by default, read/write/tick off/delete, scopes made/linked/all, personal details, values that do not fit, cascades and Undo, format 5, panels, consent screens, merge laws)');
