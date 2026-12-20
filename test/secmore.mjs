// 0.11.0 (pack format 6): packs can reach the rest of the app too: Focus, Calendar, Statistics, History, Boards, Days off, Files, Tags and a short list of Settings.
// Every section is deny by default, read in scope, written only through a field that exists, and nothing else about the app has a name a pack could use.
import assert from 'node:assert/strict';
import { makeApp, fakeIndexedDB, clock } from './harness.mjs';
const J = o => (o === undefined ? undefined : JSON.parse(JSON.stringify(o))), q = JSON.stringify;
const A = makeApp({ store: {}, indexedDB: fakeIndexedDB() });
const run = code => J(A.__run(code));
const api = (pk, m, ...a) => run(`pkApi(${q(pk)}).${m}(...${q(a)})`);
const grant = (pk, key, scope = {}) => A.__run(`pkpGrant(${q(pk)}, ${q(key)}, ${q(scope)}, '1.0.0')`);
const S = () => A.S, caps = t => Object.keys(run(`pkpTarget(${q(t)}).caps`));
A.packInstall(A.packParse(JSON.stringify({ opentick: 'pack', format: 6, id: 'probe', name: 'Probe', version: '1.0.0', sections: [{ key: 'main', name: 'Main', fields: [{ key: 'txt', name: 'Text', type: 'text' }], entries: [] }] })).pack, { kind: 'file' }); A.flush();
A.__run('tfRepaint = function () {}'); // (the fake page of this test cannot build the drop-down list of times; the real one is covered in the browser tests)
const NEW = ['focus', 'calendar', 'stats', 'history', 'boards', 'daysoff', 'files', 'tags', 'settings'];
const td = A.__run('todayStr()'), add = (iso, n) => A.__run(`ymd(addDays(new Date(${q(iso)} + 'T12:00:00'), ${n}))`);

/* 1. every new section is a target with an adapter, and the capabilities that exist are the ones that really work */
const found = run('saTargets().map(t => t.target)'); for (const t of NEW) { assert.ok(found.includes(t), t + ' is discovered'); assert.ok(run(`saAdapter(${q(t)}).fields().length`) > 0, t + ' has fields'); assert.ok(run(`saTargetOk(${q(t)})`) && run(`saRefParse(${q(t + '/x1')})`), t + ' is a valid target and reference'); }
for (const t of ['calendar', 'stats', 'history', 'files']) for (const c of ['create_record', 'update_specific_fields', 'delete_records', 'delete_own_records']) assert.ok(!caps(t).includes(c), `${t} is read only: no ${c}`);
for (const t of ['focus', 'boards', 'settings']) assert.ok(!caps(t).includes('delete_records') && !caps(t).includes('delete_own_records'), t + ' cannot be deleted by a pack');
assert.deepEqual(run("pkpTarget('settings').caps.update_specific_fields.records"), ['all'], 'a setting has no "records a pack made": a change is always wide');
assert.deepEqual(run("pkpTarget('focus').caps.update_specific_fields.records"), ['all']);
assert.match(run("pkpLine('settings.update_specific_fields', { fields: ['theme'], records: 'all' }).wide"), /Wide/, 'and the permission screen says so');
// settings: the allow-list and nothing else
assert.deepEqual(run("saAdapter('settings').fields().map(f => f.key)").sort(), ['date-style', 'reduce-effects', 'sound', 'spacing', 'theme', 'time-format', 'title', 'volume', 'week-start']);
for (const secret of ['password', 'passphrase', 'token', 'key', 'sync', 'backup', 'vault', 'encryption', 'library', 'account', 'diagnostics', 'webdav']) assert.equal(run(`saAdapter('settings').get({ id: 'app' }, ${q(secret)})`), undefined, secret + ' has no name');
assert.ok(!JSON.stringify(run("saAdapter('settings').fields()")).match(/token|passw|secret|webdav|sync/i), 'no field mentions anything secret');

/* 2. deny by default: every call on every new section */
for (const t of NEW) for (const [m, args] of [['discover', [t]], ['fields', [t]], ['list', [t]], ['search', [t, 'a']], ['browse', [t]], ['summary', [t, 'x']], ['details', [t, 'x']], ['create', [t, { title: 'x' }]], ['update', [t, 'x', { title: 'x' }]], ['remove', [t, 'x']]]) {
  const r = api('probe', m, ...args); assert.equal(r.ok, false, `${t}.${m} is refused by default`); assert.ok(r.why && r.missing, `${t}.${m} says what is missing`); assert.equal(r.records, undefined); assert.equal(r.record, undefined);
}

/* 3. Focus */
for (const c of ['list_records', 'search_records', 'view_record_summary']) grant('probe', 'focus.' + c, c === 'list_records' ? {} : { fields: ['title', 'state', 'mode', 'seconds-left', 'total-seconds', 'running', 'sessions-today', 'minutes-today', 'minutes', 'date', 'task', 'focus-minutes'] });
const tm = api('probe', 'summary', 'focus', 'timer', ['title', 'state', 'mode', 'seconds-left', 'running', 'sessions-today']).record; assert.deepEqual([tm.state, tm.mode, tm.running, tm.seconds_left, tm['seconds-left']].slice(0, 3), ['ready', 'focus', false], JSON.stringify(tm)); assert.equal(tm['seconds-left'], 1500);
assert.equal(api('probe', 'update', 'focus', 'timer', { running: true }).ok, false, 'starting the timer is refused without permission');
grant('probe', 'focus.update_specific_fields', { records: 'all', fields: ['mode', 'running', 'command', 'task', 'focus-minutes'] });
assert.equal(api('probe', 'update', 'focus', 'timer', { running: true }).ok, true); assert.equal(run('P.run'), true, 'the timer is running'); assert.equal(api('probe', 'summary', 'focus', 'timer', ['state']).record.state, 'running');
assert.equal(api('probe', 'update', 'focus', 'timer', { running: false }).ok, true); assert.equal(run('P.run'), false, 'and paused');
assert.equal(api('probe', 'update', 'focus', 'timer', { mode: 'long' }).ok, true); assert.equal(run('P.mode'), 'long'); assert.equal(run('P.left'), 900);
assert.equal(api('probe', 'update', 'focus', 'timer', { mode: 'banana' }).ok, false, 'a mode that does not exist is refused'); assert.equal(run('P.mode'), 'long', 'and nothing changed');
assert.equal(api('probe', 'update', 'focus', 'timer', { command: 'skip' }).ok, true); assert.equal(run('P.mode'), 'focus', 'skip goes on to the next period'); assert.equal(api('probe', 'update', 'focus', 'timer', { command: 'reset' }).ok, true);
assert.equal(api('probe', 'update', 'focus', 'timer', { 'focus-minutes': 40 }).ok, true); assert.equal(run('S.settings.pomo.focus'), 40); assert.equal(run('P.left'), 2400, 'the idle timer takes the new length'); assert.equal(api('probe', 'update', 'focus', 'timer', { 'focus-minutes': 999 }).ok, false); assert.equal(run('S.settings.pomo.focus'), 40);
assert.equal(api('probe', 'update', 'focus', 'timer', { title: 'x' }).ok, false, 'the name is not writable'); assert.equal(api('probe', 'update', 'focus', 'timer', { 'seconds-left': 1 }).ok, false, 'time left cannot be set directly');
const tk = A.newTask({ title: 'Essay' }); S().tasks.push(tk); A.flush(); assert.equal(api('probe', 'update', 'focus', 'timer', { task: 'tasks/' + tk.id }).ok, true); assert.equal(run('P.task'), tk.id); assert.equal(api('probe', 'update', 'focus', 'timer', { task: 'tasks/nope' }).ok, false); assert.equal(run('P.task'), tk.id);
// logging a session
grant('probe', 'focus.create_record'); const n0 = S().pomo.length;
assert.equal(api('probe', 'create', 'focus', { minutes: 0 }).ok, false); assert.equal(api('probe', 'create', 'focus', { minutes: 25, date: '2027-02-30' }).ok, false); assert.equal(api('probe', 'create', 'focus', { minutes: 25, task: 'tasks/nope' }).ok, false); assert.equal(S().pomo.length, n0, 'a bad session logs nothing');
const ls = api('probe', 'create', 'focus', { minutes: 25, task: 'tasks/' + tk.id }); assert.equal(ls.ok, true, JSON.stringify(ls)); assert.equal(S().pomo.length, n0 + 1); assert.equal(api('probe', 'summary', 'focus', ls.id, ['minutes', 'date']).record.minutes, 25);
assert.equal(api('probe', 'summary', 'focus', 'timer', ['sessions-today']).record['sessions-today'] >= 1, true, 'and it counts today');
assert.equal(api('probe', 'list', 'focus').records.length >= 2, true, 'the timer and the session are listed');
const ev = run('S.pkact.filter(e => e.ok && e.op === "create" && e.target === "focus").map(e => e.id)'); assert.equal(run(`pkpUndo(${q(ev[0])}).ok`), true, 'a session a pack logged can be taken back'); assert.equal(S().pomo.length, n0);

/* 4. Calendar (read only) */
const slot = run(`(() => { const s = { id: 'sl1', title: 'Choir', days: [new Date().getDay()], start: '18:00', end: '19:00', color: '#4772fa', loc: '', notes: '', remind: null, created: 1 }; S.slots.push(s); return s.id; })()`);
const due = A.newTask({ title: 'Hand in essay', due: td, time: '09:30' }); S().tasks.push(due); S().countdowns.push(A.cdNormalise({ id: 'cd1', name: 'Concert', date: add(td, 3), time: '19:00', created: 1 })); A.flush();
for (const c of ['list_records', 'search_records', 'view_record_summary']) grant('probe', 'calendar.' + c, c === 'list_records' ? {} : { fields: ['title', 'date', 'start', 'end', 'kind', 'source'] });
const evs = api('probe', 'browse', 'calendar', { limit: 50 }).records; const kinds = evs.map(e => e.kind + ':' + e.title); assert.ok(kinds.includes('task:Hand in essay') && kinds.includes('slot:Choir') && kinds.includes('countdown:Concert'), kinds.join(' | '));
const e1 = evs.find(e => e.kind === 'task'); assert.deepEqual([e1.date, e1.start, e1.source], [td, '09:30', 'tasks/' + due.id]); assert.equal(api('probe', 'summary', 'calendar', e1.id, ['title']).record.title, 'Hand in essay', 'an event is found again by its id');
assert.equal(api('probe', 'update', 'calendar', e1.id, { title: 'x' }).ok, false, 'a calendar event cannot be written (change the task itself)'); assert.equal(api('probe', 'create', 'calendar', { title: 'x' }).ok, false);
due.status = 'done'; A.flush(); assert.ok(!api('probe', 'browse', 'calendar', { limit: 50 }).records.some(e => e.title === 'Hand in essay'), 'a finished task leaves the calendar');

/* 5. Statistics (read only) */
A.__run("(() => { const d = newTask({ title: 'Done today' }); d.status = 'done'; d.doneAt = Date.now(); S.tasks.push(d); })()"); S().tasks.push(A.newTask({ title: 'Late', due: add(td, -2) })); A.flush();
for (const c of ['list_records', 'view_record_summary']) grant('probe', 'stats.' + c, c === 'list_records' ? {} : { fields: ['title', 'tasks-done', 'tasks-open', 'tasks-overdue', 'focus-minutes', 'focus-sessions', 'habit-check-ins'] });
assert.deepEqual(api('probe', 'list', 'stats').records.map(r => r.id), ['today', 'week', 'month', 'all']);
const st = api('probe', 'summary', 'stats', 'today', ['tasks-done', 'tasks-overdue', 'focus-minutes']).record; assert.equal(st['tasks-done'], 1); assert.equal(st['tasks-overdue'], 1); assert.ok(st['focus-minutes'] >= 0);
assert.equal(api('probe', 'summary', 'stats', 'all', ['tasks-open']).record['tasks-open'] >= 1, true); assert.equal(api('probe', 'summary', 'stats', 'today', ['notes']).ok, false, 'only the fields the section has');

/* 6. History (titles, never contents) */
A.__run("S.history.push({ t: Date.now(), k: 'task', a: 'add', id: 'x1', n: 'Water the plants' })"); A.flush();
for (const c of ['list_records', 'view_record_summary']) grant('probe', 'history.' + c, c === 'list_records' ? {} : { fields: ['title', 'action', 'kind', 'date', 'time'] });
const hs = api('probe', 'browse', 'history', { limit: 5 }).records; assert.equal(hs[0].title, 'Water the plants'); assert.deepEqual([hs[0].action, hs[0].kind, hs[0].date], ['add', 'task', td]);
assert.deepEqual(run("saAdapter('history').fields().map(f => f.key)").sort(), ['action', 'date', 'kind', 'time', 'title'], 'no field holds a record’s contents');

/* 7. Boards */
const bd = run(`(() => { const b = kbNormalise({ id: 'b1', name: 'Plan', cols: [{ id: 'c1', name: 'To do' }, { id: 'c2', name: 'Doing' }, { id: 'c3', name: 'Done', done: true }] }); S.boards.push(b); return b.id; })()`);
const c1 = A.newTask({ title: 'Card one' }); c1.kb = { [bd]: 'c1' }; S().tasks.push(c1); A.flush();
for (const c of ['list_records', 'view_record_summary']) grant('probe', 'boards.' + c, c === 'list_records' ? {} : { fields: ['title', 'columns', 'cards'] });
const b0 = api('probe', 'summary', 'boards', bd, ['title', 'columns', 'cards']).record; assert.deepEqual([b0.title, b0.columns, b0.cards], ['Plan', ['To do', 'Doing', 'Done'], 1]);
grant('probe', 'boards.update_specific_fields', { records: 'all', fields: ['title', 'move-card'] });
assert.equal(api('probe', 'update', 'boards', bd, { 'move-card': c1.id + '|doing' }).ok, true); assert.equal(S().tasks.find(t => t.id === c1.id).kb[bd], 'c2', 'a card moves by column name');
assert.equal(api('probe', 'update', 'boards', bd, { 'move-card': c1.id + '|Nowhere' }).ok, false); assert.equal(api('probe', 'update', 'boards', bd, { 'move-card': 'nope|Done' }).ok, false); assert.equal(S().tasks.find(t => t.id === c1.id).kb[bd], 'c2', 'a bad move changes nothing');
assert.equal(api('probe', 'update', 'boards', bd, { 'move-card': c1.id + '|Done' }).ok, true); assert.equal(S().tasks.find(t => t.id === c1.id).status, 'done', 'a card moved to a finished column is ticked off, as moving it yourself does');
assert.equal(api('probe', 'update', 'boards', bd, { title: 'Sprint' }).ok, true); assert.equal(S().boards.find(b => b.id === bd).name, 'Sprint');

/* 8. Days off and cancelled lessons */
for (const c of ['list_records', 'view_record_summary', 'create_record']) grant('probe', 'daysoff.' + c, c === 'view_record_summary' ? { fields: ['title', 'kind', 'from', 'to', 'lesson', 'date', 'color'] } : {});
grant('probe', 'daysoff.update_specific_fields', { records: 'all', fields: ['title', 'to'] }); grant('probe', 'daysoff.delete_records', { records: 'all' });
const off = api('probe', 'create', 'daysoff', { title: 'Half term', from: '2027-02-15', to: '2027-02-19' }); assert.equal(off.ok, true, JSON.stringify(off)); assert.equal(api('probe', 'summary', 'daysoff', off.id, ['kind', 'from', 'to']).record.kind, 'day-off');
assert.equal(api('probe', 'create', 'daysoff', { title: 'x', from: '2027-02-15', to: '2027-02-10' }).ok, false, 'a day off cannot end before it starts'); assert.equal(api('probe', 'create', 'daysoff', { title: 'x' }).ok, false);
assert.equal(api('probe', 'update', 'daysoff', off.id, { to: '2027-02-12' }).ok, false, 'nor be changed to do so'); assert.equal(api('probe', 'update', 'daysoff', off.id, { to: '2027-02-26' }).ok, true);
assert.equal(api('probe', 'create', 'daysoff', { lesson: 'lessons/none', date: '2027-02-15' }).ok, false, 'a cancelled lesson needs a real lesson');
assert.equal(api('probe', 'remove', 'daysoff', off.id).ok, true); assert.ok(!S().school.some(r => r.id === off.id));

/* 9. Files (metadata only) */
const ft = A.newTask({ title: 'With file' }); ft.files = [{ id: 'f1', name: 'notes.pdf', type: 'application/pdf', size: 2048, added: Date.now() }]; S().tasks.push(ft); A.flush();
for (const c of ['list_records', 'view_record_summary']) grant('probe', 'files.' + c, c === 'list_records' ? {} : { fields: ['title', 'type', 'size', 'added', 'attached-to'] });
const fr = api('probe', 'summary', 'files', 'f1', ['title', 'type', 'size', 'attached-to']).record; assert.deepEqual([fr.title, fr.size, fr['attached-to']], ['notes.pdf', 2048, 'tasks/' + ft.id]); assert.equal(fr.type, 'PDF');
assert.deepEqual(run("saAdapter('files').fields().map(f => f.key)").sort(), ['added', 'attached-to', 'size', 'title', 'type'], 'never the bytes'); assert.equal(api('probe', 'update', 'files', 'f1', { title: 'x' }).ok, false);

/* 10. Tags */
const tt = A.newTask({ title: 'Tagged', tags: ['maths'] }); S().tasks.push(tt); A.flush();
for (const c of ['list_records', 'view_record_summary', 'create_record']) grant('probe', 'tags.' + c, c === 'view_record_summary' ? { fields: ['title', 'color', 'uses'] } : {}); grant('probe', 'tags.update_specific_fields', { records: 'all', fields: ['title', 'color'] });
assert.equal(api('probe', 'summary', 'tags', 'tag-maths', ['title', 'uses']).record.uses, 1);
assert.equal(api('probe', 'create', 'tags', { title: 'exam' }).ok, false, 'a new tag needs a colour'); assert.equal(api('probe', 'create', 'tags', { title: 'exam', color: 'red' }).ok, false); assert.equal(api('probe', 'create', 'tags', { title: 'exam', color: '#e5484d' }).ok, true); assert.equal(run("tagColor('exam')"), '#e5484d');
assert.equal(api('probe', 'update', 'tags', 'tag-maths', { color: '#12a9c7' }).ok, true); assert.equal(run("tagColor('maths')"), '#12a9c7');
assert.equal(api('probe', 'update', 'tags', 'tag-maths', { title: 'math' }).ok, true); assert.deepEqual(J(S().tasks.find(t => t.id === tt.id).tags), ['math'], 'renaming a tag renames it everywhere'); assert.equal(api('probe', 'update', 'tags', 'tag-math', { title: 'exam' }).ok, false, 'onto a tag that exists is refused');

/* 11. Settings: a short allow-list, written one by one, Undo puts them back */
for (const c of ['list_records', 'view_record_summary']) grant('probe', 'settings.' + c, c === 'list_records' ? {} : { fields: ['theme', 'time-format', 'week-start', 'date-style', 'spacing', 'sound', 'volume', 'reduce-effects'] });
const s0 = api('probe', 'summary', 'settings', 'app', ['theme', 'time-format', 'volume']).record; const tf0 = s0['time-format'], tf1 = tf0 === '24' ? '12' : '24'; assert.ok(['12', '24'].includes(tf0));
grant('probe', 'settings.update_specific_fields', { records: 'all', fields: ['theme', 'time-format', 'week-start', 'date-style', 'spacing', 'sound', 'volume', 'reduce-effects'] });
const theme0 = s0.theme, other = run('THEMES.map(t => t[0]).find(t => t !== S.settings.theme)');
assert.equal(api('probe', 'update', 'settings', 'app', { theme: 'no-such-theme' }).ok, false); assert.equal(run('S.settings.theme'), theme0, 'an unknown theme changes nothing');
assert.equal(api('probe', 'update', 'settings', 'app', { password: 'x' }).ok, false, 'a setting that has no name cannot be written');
const before = run('JSON.stringify(S.settings)'); const plan = run(`(() => { const p = pkaPlan('settings'); const r = pkApi('probe').update('settings', 'app', { theme: ${q(other)}, 'time-format': ${q(tf1)}, 'week-start': 'sunday', volume: 30, sound: false }); globalThis.__undo = p.done(); return r; })()`); assert.equal(plan.ok, true, JSON.stringify(plan));
assert.deepEqual(run("[S.settings.theme, S.settings.clock.h24, S.settings.weekStart, S.settings.sound.vol, S.settings.sound.on]"), [other, tf1 === '24', 0, 0.3, false]);
assert.equal(api('probe', 'update', 'settings', 'app', { volume: 150 }).ok, false); assert.equal(run('S.settings.sound.vol'), 0.3, 'out of range changes nothing');
assert.equal(run('globalThis.__undo()'), 5, 'Undo puts back the five that were changed'); assert.deepEqual(run("[S.settings.theme, S.settings.clock.h24, S.settings.weekStart, S.settings.sound.on]"), [theme0, tf0 === '24', +JSON.parse(before).weekStart, true]);
// undo never overwrites a newer choice
const p2 = run(`(() => { const p = pkaPlan('settings'); pkApi('probe').update('settings', 'app', { 'date-style': 'iso' }); globalThis.__u2 = p.done(); S.settings.dateFmt = 'dmy'; return 1; })()`); assert.equal(run('globalThis.__u2()'), 0); assert.equal(run('S.settings.dateFmt'), 'dmy', 'a setting you changed since is left alone'); void p2;
assert.ok(!JSON.stringify(S().pkact).match(/Water the plants|notes\.pdf/), 'the activity list never holds contents'); void clock;
console.log('more sections for packs passed (focus, calendar, statistics, history, boards, days off, files, tags, settings: deny by default, scope, writes, bad values, Undo)');
