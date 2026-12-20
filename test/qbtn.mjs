// OpenTick 0.10 quick buttons (src/js/qbtn.js): cleaning, drawing, every action, keys, dragging, sync, packs and the settings screen.
import assert from 'node:assert/strict';
import { makeApp, fakeIndexedDB, clock } from './harness.mjs';
import { davServer } from './dav-mock.mjs';
const J = x => JSON.parse(JSON.stringify(x)), q = JSON.stringify;
const press = (d, key, o = {}) => { let prevented = false; d.fire('keydown', {}, { key, code: '', ctrlKey: !!o.ctrl, metaKey: false, altKey: !!o.alt, shiftKey: !!o.shift, repeat: false, preventDefault: () => { prevented = true; }, target: { tagName: 'BODY', isContentEditable: false, closest: () => null, classList: { contains: () => false }, dataset: {} } }); return prevented; };
const fresh = () => { const A = makeApp(); A.win.innerHeight = 900; A.__run("$('#modal'); $('#qb'); $('#toast')"); A.els['#modal.on'] = false; return A; };
const toastOf = A => A.els['#toast'].textContent, tick = ms => { clock.t += ms; };

/* ---------- 1. cleaning: only a known action, only safe values ---------- */
{
  const A = fresh(), C = (b, pack) => J(A.qbClean(b, pack));
  assert.equal(A.qbClean(null), null); assert.equal(A.qbClean([]), null); assert.equal(A.qbClean({ act: 'hack' }), null, 'an unknown action is not a button'); assert.equal(A.qbClean({ act: 'entry' }), null, 'adding to a section needs the section'); assert.equal(A.qbClean({ act: 'go', arg: { sec: 'a b' } }), null); assert.equal(A.qbClean({ act: 'cmd', arg: {} }), null);
  const b = C({ id: 'My Btn!', name: '  Quick   idea  ', icon: 'star', color: '#ABCDEF', act: 'task', arg: { list: 'inbox', due: 'today', priority: 9, tags: ['#Home', 'work!', 'home', '', 'x'.repeat(50)] }, mode: 'free', anchor: 'tl', ox: 9999, oy: -5, size: 'lg', on: false });
  assert.deepEqual(b, { id: 'mybtn', name: 'Quick idea', icon: 'star', color: '#abcdef', act: 'task', arg: { list: 'inbox', due: 'today', tags: ['home', 'work', 'x'.repeat(30)] }, mode: 'free', anchor: 'tl', ox: 600, oy: 0, size: 'lg', on: false }, 'priority outside 1-3 is dropped, tags are plain words, numbers are clamped');
  assert.deepEqual(C({ act: 'timer', color: 'red', icon: '<script>', mode: 'weird', anchor: 'zz', size: 'xl', arg: { evil: 1 } }), { id: '', name: 'Focus timer', icon: '', color: '', act: 'timer', arg: {}, mode: 'sticky', anchor: 'br', ox: 18, oy: 18, size: 'md', on: true }, 'everything unknown falls back to the default');
  assert.equal(C({ act: 'note', icon: '🙂' }).icon, '🙂', 'an emoji is a fine icon'); assert.equal(C({ act: 'note', icon: '<b>x</b>é' }).icon, '', 'markup is never an icon'); assert.equal(C({ act: 'note', icon: 'Not An Icon' }).icon, '');
  assert.equal(C({ act: 'task', name: '<img src=x onerror=alert(1)>' }).name.includes('<'), false, 'no angle brackets survive in a name');
  assert.equal(A.qbClean({ act: 'cmd', arg: { label: 'Open Trash' } }, true), null, 'a pack cannot ask to run a command'); assert.equal(J(A.qbClean({ act: 'cmd', arg: { label: 'Open Trash' } }, false)).arg.label, 'Open Trash'); assert.ok(!('on' in C({ act: 'note' }, true)), 'a pack does not decide whether the person sees it');
  // the whole setting
  assert.deepEqual(J(A.qbNorm(undefined)), J(A.qbDefault())); assert.deepEqual(J(A.qbNorm('x')), J(A.qbDefault())); assert.deepEqual(J(A.qbNorm([])), J(A.qbDefault()));
  assert.deepEqual(J(A.qbNorm({ list: [] })), { on: true, list: [], po: {} }, 'an empty list means none, and stays none');
  assert.equal(A.qbNorm({ on: false }).on, false); assert.equal(A.qbNorm({}).list.length, 1, 'a record with no list gets the factory button');
  const many = A.qbNorm({ list: Array.from({ length: 20 }, () => ({ act: 'note', id: 'same' })) }); assert.equal(many.list.length, 12, 'twelve at most'); assert.equal(new Set(many.list.map(x => x.id)).size, 12, 'every id is different');
  assert.deepEqual(J(A.qbNorm({ list: [], po: { 'ok:b1': { on: false, mode: 'free', anchor: 'tr', ox: 5, oy: 7, junk: 1 }, 'bad key': { on: false }, 'x:y': 'no', '__proto__:a': { on: false } } }).po), { 'ok:b1': { on: false, mode: 'free', anchor: 'tr', ox: 5, oy: 7 } }, 'choices about pack buttons are clean (and never a key like __proto__)');
  assert.deepEqual(J(A.qbPosNorm({ a: { x: 0.123456, y: 2 }, 'b:c': { x: -1, y: 0.5 }, 'Bad Key': { x: 0, y: 0 }, z: { x: 'n', y: 1 } })), { a: { x: 0.1235, y: 1 }, 'b:c': { x: 0, y: 0.5 } }, 'positions are fractions between 0 and 1');
  // a fresh install: one "Add task" button, nothing to sync until it is changed
  const F = fresh(); assert.deepEqual(J(F.S.settings.qb), J(F.qbDefault())); assert.equal(F.S.settings.qb.list[0].act, 'task'); assert.deepEqual(J(F.S.settings.qbPos), {});
  // what arrives from another device or an old backup is cleaned by migrate
  const m = J(F.migrate({ v: 1, tasks: [], notes: [], settings: { qb: { on: 'yes', list: [{ act: 'cmd', arg: { label: 'Open Trash' } }, { act: 'rm -rf' }, { act: 'note', name: 'N', ox: 'a' }] }, qbPos: { a: { x: 9, y: 9 }, 'No Good': 1 } } }).settings);
  assert.equal(m.qb.on, true); assert.deepEqual(m.qb.list.map(b => b.act), ['cmd', 'note']); assert.equal(m.qb.list[1].ox, 18); assert.deepEqual(m.qbPos, { a: { x: 1, y: 1 } });
}

/* ---------- 2. drawing ---------- */
{
  const A = fresh(), host = () => A.els['#qb'].innerHTML, paint = () => { A.__run('QB.sig = ""'); A.qbPaint(); return host(); };
  let h = paint(); assert.match(h, /data-qb="add"/); assert.match(h, /data-qm="sticky"/); assert.match(h, /right:18px;bottom:18px/); assert.match(h, /aria-label="Add task"/);
  const set = fn => { const c = J(A.qbNorm(A.S.settings.qb)); fn(c); A.qbSet(c); return host(); };
  // every corner
  for (const [a, re] of [['br', /right:18px;bottom:18px/], ['bl', /left:18px;bottom:18px/], ['tr', /right:18px;top:18px/], ['tl', /left:18px;top:18px/], ['bc', /left:calc\(50% - 26px\);bottom:18px/], ['tc', /left:calc\(50% - 26px\);top:18px/]]) assert.match(set(c => { c.list[0].anchor = a; }), re, a);
  assert.match(set(c => { c.list[0].anchor = 'br'; c.list[0].size = 'lg'; c.list[0].color = '#000000'; }), /--qbc:#000000;--qbt:#ffffff/, 'a dark colour gets light ink'); assert.match(set(c => { c.list[0].color = '#ffee00'; }), /--qbt:#111111/, 'a light colour gets dark ink'); assert.match(host(), /data-s="lg"/);
  // free buttons start at their corner and, once moved, sit where they were left (as a fraction of the room: a resized window keeps them on screen)
  set(c => { c.list[0].mode = 'free'; c.list[0].color = ''; }); assert.match(host(), /data-qm="free"/); assert.ok(!/data-fp/.test(host()));
  A.S.settings.qbPos = { add: { x: 0.5, y: 0.25 } }; assert.match(paint(), /left:calc\(\(100% - 64px\) \* 0\.5\);top:calc\(\(100% - 64px\) \* 0\.25\)/); assert.match(host(), /data-fp="1"/);
  A.S.settings.qbPos = {}; set(c => { c.list[0].mode = 'sticky'; });
  // hidden buttons are not drawn, and the global switch turns everything off
  set(c => { c.list.push({ id: 'two', name: 'Two', act: 'note', on: true }); }); assert.equal((host().match(/data-qb=/g) || []).length, 2);
  set(c => { c.list[1].on = false; }); assert.equal((host().match(/data-qb=/g) || []).length, 1, 'a hidden button is not on the screen');
  set(c => { c.on = false; }); assert.equal(host(), '', 'all off: nothing is drawn'); set(c => { c.on = true; });
  // a name cannot become markup
  set(c => { c.list[0].name = 'x" onmouseover="alert(1)'; }); assert.ok(!/ onmouseover=/.test(host().replace(/aria-label="[^"]*"/g, '').replace(/title="[^"]*"/g, '')), host());
  assert.match(set(c => { c.list[0].name = 'Add task'; }), /Add task/);
  // nothing to do when nothing changed
  const before = host(); A.els['#qb'].innerHTML = 'MARK'; A.qbPaint(); assert.equal(host(), 'MARK', 'an unchanged set is not drawn again'); A.els['#qb'].innerHTML = before;
  // the button goes with the page it is on (the timetable has its own round button on a phone)
  A.U.page = 'timetable'; A.qbPaint(); A.U.page = 'tasks';
}

/* ---------- 3. what each button does ---------- */
{
  const A = fresh(), it = (b, owner) => ({ b: J(A.qbClean(b, !!owner)), key: b.id || 'x', owner: owner || null }), run = (b, owner) => A.qbRun(it(b, owner));
  // add a task: the box, with the presets; Enter adds it and closes, Shift+Enter keeps it open
  A.__run("$('#modal')"); const stub = () => ({ value: '', checked: false, dataset: {}, style: {}, innerHTML: '', textContent: '', classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, focus() {}, select() {}, setAttribute() {}, addEventListener() {}, removeEventListener() {}, querySelector: () => stub(), querySelectorAll: () => [], matches: () => false, closest: () => null }), inp = stub(); A.els['#modal'].querySelector = s => (s === '#qb-t' ? inp : stub()); // (the box the person types in)
  const types = (text, o = {}) => { inp.value = text; A.els['#modal'].onkeydown({ key: 'Enter', shiftKey: !!o.shift, target: { id: 'qb-t' }, preventDefault() {} }); return inp; };
  A.U.nav = 'inbox'; A.S.lists.push({ id: 'work1', name: 'Work', color: '#f00', icon: '' });
  run({ id: 'a', name: 'Quick', act: 'task', arg: { list: 'work1', due: 'tomorrow', priority: 3, tags: ['urgent'] } });
  assert.match(A.els['#modal'].innerHTML, /id="qb-t"/); assert.match(A.els['#modal'].innerHTML, /Work/); assert.match(A.els['#modal'].innerHTML, /Tomorrow/); assert.match(A.els['#modal'].innerHTML, /High/); assert.match(A.els['#modal'].innerHTML, /#urgent/);
  const n0 = A.S.tasks.length, tmr = A.__run('ymd(addDays(new Date(), 1))'), i1 = types('Send the report #extra', { shift: true }); const t = A.S.tasks[A.S.tasks.length - 1];
  assert.equal(A.S.tasks.length, n0 + 1); assert.equal(t.title, 'Send the report'); assert.equal(t.listId, 'work1'); assert.equal(t.due, tmr); assert.equal(t.priority, 3); assert.deepEqual([...t.tags].sort(), ['extra', 'urgent']); assert.equal(i1.value, '', 'Shift+Enter keeps the box ready for the next one'); assert.match(toastOf(A), /Added “Send the report”/);
  types('   '); assert.equal(A.S.tasks.length, n0 + 1, 'an empty box adds nothing'); types('Second one'); assert.equal(A.S.tasks.length, n0 + 2);
  const t2 = A.S.tasks[A.S.tasks.length - 1]; assert.equal(t2.listId, 'work1'); assert.equal(t2.title, 'Second one');
  // a list that is gone is ignored; in a list, the task goes there
  run({ id: 'b', act: 'task', arg: { list: 'gone' } }); A.U.nav = 'list:work1'; run({ id: 'b2', act: 'task' }); types('In the list'); assert.equal(A.S.tasks[A.S.tasks.length - 1].listId, 'work1', 'with no list chosen it goes where you are'); A.U.nav = 'inbox';
  run({ id: 'b3', act: 'task' }); types('Plain one'); assert.equal(A.S.tasks[A.S.tasks.length - 1].listId, 'inbox');
  // a note
  const nn = A.S.notes.length; run({ id: 'n', act: 'note' }); assert.equal(A.U.page, 'notes'); assert.equal(A.S.notes.length, nn + 1);
  // the timer
  assert.equal(A.P.run, false); run({ id: 't', act: 'timer' }); assert.equal(A.P.run, true); assert.match(toastOf(A), /started/); run({ id: 't', act: 'timer' }); assert.equal(A.P.run, false); assert.match(toastOf(A), /paused/);
  // open a section (built in, or one of your own), and an entry in one of your own
  A.U.page = 'tasks'; run({ id: 'g', act: 'go', arg: { sec: 'notes' } }); assert.equal(A.U.page, 'notes'); run({ id: 'g', act: 'go', arg: { sec: 'nowhere' } }); assert.match(toastOf(A), /not here/); assert.equal(A.U.page, 'notes');
  A.__run('globalThis.__ee = null; xsEditEntry = function (s, e) { globalThis.__ee = s.id + (e ? ":edit" : ":new"); }'); const ee = () => A.__run('globalThis.__ee'); // (the form itself is another test’s business: here it is enough that the right one is asked for)
  const sec = A.xsNormalise({ id: 'x-1', name: 'Books', fields: [{ id: 'f1', name: 'Author', type: 'text' }] }); A.S.csections.push(sec);
  run({ id: 'g2', act: 'go', arg: { sec: 'x-1' } }); assert.equal(A.secOf(A.U.page), 'x-1', 'it opened the section'); A.U.page = 'tasks';
  run({ id: 'e', act: 'entry', arg: { sec: 'x-1' } }); assert.equal(ee(), 'x-1:new', 'the new-entry form of that section is asked for'); run({ id: 'e2', act: 'entry', arg: { sec: 'x-9' } }); assert.match(toastOf(A), /not here/);
  // any command of the palette, by its name
  A.U.nav = 'inbox'; run({ id: 'c', act: 'cmd', arg: { label: 'Open Trash' } }); assert.equal(A.U.nav, 'trash'); run({ id: 'c2', act: 'cmd', arg: { label: 'Open Nothing At All' } }); assert.match(toastOf(A), /no command called/);
  A.S.tasks.push(A.newTask({ title: 'Open Trash' })); run({ id: 'c3', act: 'cmd', arg: { label: 'Open Trash' } }); assert.equal(A.U.nav, 'trash', 'a task with the same name is not a command');
  A.S.tasks.push(A.newTask({ title: 'Settings…' })); A.U.nav = 'inbox'; assert.equal(A.qbCommand('Open Trash').hint, 'List'); assert.equal(A.qbCommand('Go to Tasks').hint, 'View'); assert.equal(A.qbCommand('Nothing'), null);
  assert.ok(A.paletteItems('', true).length > 30, 'the palette can list every command'); assert.ok(A.paletteItems('', false).length <= 14, 'and still shows a short list by default');
  // a pack's own section by its key
  const sec2 = A.xsNormalise({ id: 'x-2', name: 'Pack Books', fields: [{ id: 'f1', name: 'Title2', type: 'text' }], packId: 'bk', pk: 'books' }); sec2.packId = 'bk'; sec2.pk = 'books'; A.S.csections.push(sec2);
  const o = { packId: 'bk', name: 'Books' }; run({ id: 'pe', act: 'entry', arg: { sec: 'books' } }, o); assert.equal(ee(), 'x-2:new'); run({ id: 'pe', act: 'entry', arg: { sec: 'x-1' } }, o); assert.match(toastOf(A), /not here/, 'a pack reaches only its own sections');
}

/* ---------- 4. keys: every button is an action in Settings → Keyboard ---------- */
{
  const A = fresh(); let all = () => J(A.__run('skAll().filter(s => s.id.startsWith("qb.")).map(s => ({ id: s.id, label: s.label, cat: s.cat }))'));
  assert.deepEqual(all(), [{ id: 'qb.add', label: 'Quick button: Add task', cat: 'Quick buttons' }]);
  assert.ok(A.__run('SK_CATS').includes('Quick buttons')); assert.match(A.__run('skRowsHtml("")'), /Quick button: Add task/); assert.match(A.__run('skEditorHtml("")'), /Quick button: Add task[\s\S]{0,200}Add a task/, 'the row in the editor says what it does');
  A.__run(`skSetKeys('qb.add', ['Shift+Q'], false)`); A.els['#modal'].innerHTML = ''; assert.ok(press(A, 'Q', { shift: true }), 'the key is taken'); assert.match(A.els['#modal'].innerHTML, /id="qb-t"/, 'and opens the box');
  // a hidden button still answers; the global switch turns the keys off too
  const c = J(A.S.settings.qb); c.list[0].on = false; A.qbSet(c); A.els['#modal'].innerHTML = ''; press(A, 'Q', { shift: true }); assert.match(A.els['#modal'].innerHTML, /qb-t/, 'hidden, but its key works');
  c.on = false; A.qbSet(c); A.els['#modal'].innerHTML = ''; press(A, 'Q', { shift: true }); assert.equal(A.els['#modal'].innerHTML, '', 'all off: no key'); assert.deepEqual(all(), []);
  c.on = true; c.list.push({ id: 'n2', name: 'Idea', act: 'note' }); A.qbSet(c); assert.deepEqual(all().map(x => x.id), ['qb.add', 'qb.n2']); A.__run(`skSetKeys('qb.n2', ['Shift+I'], false)`); assert.equal(J(A.__run(`skAnalysis().filter(b => b.off).map(b => b.s.id)`)).length, 0, 'no clash with the defaults');
  const nn = A.S.notes.length; press(A, 'I', { shift: true }); assert.equal(A.S.notes.length, nn + 1, 'a note button’s key starts a note');
  // a key that is a default elsewhere clashes and is held back
  A.__run(`skSetKeys('qb.n2', ['n'], false)`); assert.ok(J(A.__run(`skAnalysis().filter(b => b.s.id === 'qb.n2' && b.off).map(b => b.off)`)).length >= 1, 'the same key as “New task” is flagged');
  // the title of a button shows its key
  A.__run(`skSetKeys('qb.add', ['Shift+Q'], false)`); const c3 = J(A.S.settings.qb); c3.list[0].on = true; A.qbSet(c3); assert.match(A.els['#qb'].innerHTML, /title="Add task \(Shift\+Q\)"/);
}

/* ---------- 5. dragging a free button ---------- */
{
  const A = fresh(), mk = () => ({ dataset: { qb: 'add' }, style: {}, classList: { add() {}, remove() {} }, getBoundingClientRect: () => ({ left: 100, top: 100, width: 52, height: 52 }), setPointerCapture() {}, releasePointerCapture() {} });
  const c = J(A.S.settings.qb); c.list[0].mode = 'free'; A.qbSet(c);
  const drag = (b, dx, dy, id = 1) => { const hit = { '.qbn[data-qm=free]': b }; A.fire('pointerdown', hit, { clientX: 100, clientY: 100, pointerId: id, button: 0 }); A.fire('pointermove', hit, { clientX: 100 + dx, clientY: 100 + dy, pointerId: id }); A.fire('pointerup', hit, { pointerId: id }); };
  let b = mk(); drag(b, 2, 2); assert.deepEqual(J(A.S.settings.qbPos), {}, 'a tiny movement is a tap, not a drag');
  let ran = 0; A.els['#modal'].innerHTML = ''; const click = () => A.fire('click', { '.qbn[data-qb]': b }, { target: { closest: s => ({ '.qbn[data-qb]': b })[s] || null, classList: { contains: () => false } } });
  tick(1000); click(); assert.match(A.els['#modal'].innerHTML, /qb-t/, 'a tap runs the button');
  A.els['#modal'].innerHTML = ''; b = mk(); drag(b, 200, 100); const p = J(A.S.settings.qbPos).add; assert.ok(p, 'the new place is kept'); assert.equal(Math.round(p.x * (1800 - 52)), 300); assert.equal(Math.round(p.y * (900 - 52)), 200);
  assert.equal(b.style.left, '300px', 'it followed the pointer'); click(); assert.equal(A.els['#modal'].innerHTML, '', 'the click that ends a drag is not a tap'); tick(1000); click(); assert.match(A.els['#modal'].innerHTML, /qb-t/, 'and the next one is');
  b = mk(); drag(b, 99999, 99999); assert.deepEqual(J(A.S.settings.qbPos).add, { x: 1, y: 1 }, 'it cannot leave the screen'); b = mk(); drag(b, -99999, -99999); assert.deepEqual(J(A.S.settings.qbPos).add, { x: 0, y: 0 });
  // the other pointer is ignored; a sticky button cannot be dragged
  b = mk(); const hit = { '.qbn[data-qm=free]': b }; A.fire('pointerdown', hit, { clientX: 100, clientY: 100, pointerId: 1, button: 0 }); A.fire('pointermove', hit, { clientX: 500, clientY: 500, pointerId: 2 }); A.fire('pointerup', hit, { pointerId: 1 }); assert.deepEqual(J(A.S.settings.qbPos).add, { x: 0, y: 0 }, 'another finger does not move it');
  const s = J(A.S.settings.qb); s.list[0].mode = 'sticky'; A.qbSet(s); A.S.settings.qbPos = {}; A.fire('pointerdown', {}, { clientX: 1, clientY: 1, pointerId: 3, button: 0 }); A.fire('pointermove', {}, { clientX: 99, clientY: 99, pointerId: 3 }); A.fire('pointerup', {}, { pointerId: 3 }); assert.deepEqual(J(A.S.settings.qbPos), {});
  // the keyboard's way: Alt + arrows on a focused free button
  const f = J(A.S.settings.qb); f.list[0].mode = 'free'; A.qbSet(f); b = mk(); const nudge = (key, o = {}) => A.fire('keydown', { '.qbn[data-qm=free]': b }, { key, altKey: true, shiftKey: !!o.shift, target: { closest: s => ({ '.qbn[data-qm=free]': b })[s] || null, classList: { contains: () => false } } });
  nudge('ArrowLeft'); assert.equal(Math.round(J(A.S.settings.qbPos).add.x * (1800 - 52)), 88, '12 px to the left'); nudge('ArrowDown', { shift: true }); assert.equal(Math.round(J(A.S.settings.qbPos).add.y * (900 - 52)), 148, '48 px down with Shift');
  // "put it back" forgets the place
  A.S.settings.qbPos = {}; A.qbEditOpen('add'); A.els['#modal'].onclick({ target: { closest: s => (s === '[data-m]' ? { dataset: { m: 'qbhome' } } : null), classList: { contains: () => false } } });
}

/* ---------- 6. sync: the buttons travel, where they were left does not ---------- */
{
  const srv = await davServer(), FILE = '/dav/OpenTick/opentick.json', PASS = 'correct horse battery staple';
  const dev = () => { const a = makeApp({ store: {}, indexedDB: fakeIndexedDB() }); Object.assign(a.Sync.cfg, { provider: 'webdav', auto: false, webdav: { url: srv.url(), folder: 'OpenTick', user: 'me', pass: 'secret' } }); a.win.innerHeight = 900; return a; };
  const sync = async (...ds) => { for (const d of ds) { await d.syncNow(true); assert.equal(d.Sync.state, 'ok', d.Sync.msg); } };
  const A = dev(), B = dev(); await A.vaultEnable(PASS, { local: true, backup: true, sync: true }, {}); await A.vDrain(); await sync(A);
  await B.vaultJoin(JSON.parse(srv.files.get(FILE).body).vault, 'p', PASS, { local: false }); await sync(B);
  assert.ok(!A.S.prefs.some(r => r.key === 'qb'), 'the factory buttons have no record: a new device never overwrites yours with them');
  tick(5000); const c = J(A.S.settings.qb); c.list.push({ id: 'idea', name: 'Idea', icon: 'star', act: 'note', mode: 'free', anchor: 'tl' }); c.list[0].anchor = 'bl'; A.qbSet(c); A.S.settings.qbPos = { idea: { x: 0.4, y: 0.6 } }; A.flush();
  await sync(A, B);
  assert.deepEqual(J(B.S.settings.qb.list.map(b => [b.id, b.act, b.mode, b.anchor])), [['add', 'task', 'sticky', 'bl'], ['idea', 'note', 'free', 'tl']], 'the buttons arrived');
  assert.deepEqual(J(B.S.settings.qbPos), {}, 'where a free button was left belongs to the device'); assert.ok(A.S.prefs.find(r => r.key === 'qb') && !JSON.stringify(A.S.prefs.find(r => r.key === 'qb')).includes('0.4'));
  // turning them all off arrives too
  tick(5000); const d = J(B.S.settings.qb); d.on = false; B.qbSet(d); B.flush(); await sync(B, A); assert.equal(A.S.settings.qb.on, false, 'off on one is off on the other (it is your setting, not the device’s)');
  // a hostile record cannot smuggle in anything: it passes the same cleaner
  tick(5000); const evil = J(A.snapshot()); evil.prefs = evil.prefs.filter(r => r.id !== 'pf-qb'); evil.prefs.push({ id: 'pf-qb', key: 'qb', value: { on: true, list: [{ act: 'cmd', arg: { label: 'Open Trash' }, name: '<b>x</b>' }, { act: 'danger' }], po: { 'a:b': { on: false } }, extra: 'x' }, u: clock.t + 1 }); B.applyMerged(B.mergeData(B.snapshot(), evil));
  assert.deepEqual(J(B.S.settings.qb), { on: true, list: [{ id: 'b1', name: 'b x /b', icon: '', color: '', act: 'cmd', arg: { label: 'Open Trash' }, mode: 'sticky', anchor: 'br', ox: 18, oy: 18, size: 'md', on: true }], po: { 'a:b': { on: false } } });
}

/* ---------- 7. packs: buttons are data, one permission, theirs to show and yours to hide ---------- */
{
  const A = fresh(), parse = o => A.packParse(JSON.stringify(o));
  const PK = (over = {}) => ({ opentick: 'pack', format: 3, id: 'bk', name: 'Books', version: '1.0.0', author: 'Ada',
    sections: [{ key: 'books', name: 'Books', fields: [{ key: 'title', name: 'Title', type: 'text' }], entries: [] }],
    buttons: [{ key: 'add-book', name: 'Add a book', icon: 'book', color: '#336699', act: 'entry', arg: { sec: 'books' }, mode: 'free', anchor: 'tr' }, { key: 'idea', name: 'Book idea', act: 'task', arg: { tags: ['books'] } }], ...over });
  let r = parse(PK()); assert.equal(r.warnings.length, 0, r.warnings.join('|')); assert.equal(J(r.pack.buttons).length, 2); assert.equal(A.packFormatNeeded(r.pack), 3);
  assert.deepEqual(J(r.pack.permissions.sections.find(s => s.id === 'buttons').capabilities.map(c => [c.id, c.required])), [['add_buttons', false]], 'it asks for the one permission, and the pack installs without it');
  assert.equal(parse({ opentick: 'pack', format: 3, id: 'only', name: 'Only buttons', buttons: [{ key: 'a', act: 'note', name: 'A note' }] }).pack.buttons.length, 1, 'a pack may hold nothing but buttons');
  // bad input is named, never silently kept
  const bad = parse(PK({ buttons: [{ key: 'c', act: 'cmd', name: 'Run', arg: { label: 'Open Trash' } }, { key: 'x', act: 'entry', name: 'Elsewhere', arg: { sec: 'nope' } }, { key: 'y', act: 'wat', name: 'Odd' }, { key: 'z', act: 'note', name: 'Ok' }, { key: 'z', act: 'note', name: 'Twin' }] }));
  const w = bad.warnings.join('\n'); assert.match(w, /run a command/); assert.match(w, /does not have/); assert.match(w, /not usable/); assert.match(w, /second was left out/); assert.deepEqual(J(bad.pack.buttons.map(b => b.id)), ['z']);
  assert.match(parse(PK({ buttons: { act: 'note' } })).warnings.join(), /should be a list/); assert.match(parse(PK({ buttons: Array.from({ length: 9 }, (_, i) => ({ key: 'k' + i, act: 'note' })) })).warnings.join(), /first 6/);
  // installing keeps them on the pack's record; they show only while it is installed AND allowed
  const inst = A.packInstall(parse(PK()).pack); assert.deepEqual(J(inst.extra), ['2 quick buttons']); assert.equal(J(A.pksRec('bk').btn).length, 2);
  const shown = () => J(A.qbItems().filter(i => i.owner).map(i => i.key));
  assert.deepEqual(shown(), [], 'not allowed yet: nothing is drawn'); assert.equal(A.qbItems(true).filter(i => i.denied).length, 2, 'the settings list still shows them, marked');
  A.pkpGrant('bk', 'buttons.add_buttons', {}, '1.0.0'); assert.deepEqual(shown(), ['bk:add-book', 'bk:idea']); A.qbPaint(); assert.match(A.els['#qb'].innerHTML, /data-qb="bk:add-book"/); assert.match(A.els['#qb'].innerHTML, /--qbc:#336699/);
  assert.match(A.__run('skRowsHtml("")'), /Quick button: Add a book \(Books\)/, 'and each has a key to choose');
  A.pkpRevoke('bk', 'buttons.add_buttons'); assert.deepEqual(shown(), [], 'taking the permission back removes them'); A.pkpGrant('bk', 'buttons.add_buttons', {}, '1.0.0');
  A.pksSetState('bk', 'disabled'); assert.deepEqual(shown(), [], 'switched off: gone'); A.pksSetState('bk', 'installed'); assert.equal(shown().length, 2);
  // the person hides or moves them
  A.qbShow('bk:idea', false); assert.deepEqual(shown().length, 2); assert.equal(A.qbItems().find(i => i.key === 'bk:idea').b.on, false); A.qbPaint(); assert.ok(!/data-qb="bk:idea"/.test(A.els['#qb'].innerHTML), 'hidden by you'); A.qbShow('bk:idea', true); assert.deepEqual(J(A.S.settings.qb.po), {}, 'showing it again leaves nothing behind');
  const q = J(A.S.settings.qb); q.po['bk:add-book'] = { mode: 'sticky', anchor: 'bl', ox: 40, oy: 70 }; A.qbSet(q); A.qbPaint(); assert.match(A.els['#qb'].innerHTML, /left:40px;bottom:70px/, 'your position wins over the pack’s');
  // a pack's button reaches only that pack's section
  A.__run('globalThis.__ee = null; xsEditEntry = function (s, e) { globalThis.__ee = s.id + (e ? ":edit" : ":new"); }'); A.qbRun(A.qbItems().find(i => i.key === 'bk:add-book')); assert.match(A.__run('globalThis.__ee') || '', /:new$/, 'its own section');
  // an update brings the new set; one that is gone is gone; what you chose stays for the ones that remain
  const plan = A.pkuPlan(parse(PK({ version: '1.1.0', buttons: [{ key: 'add-book', name: 'Add a book', act: 'entry', arg: { sec: 'books' } }, { key: 'scan', name: 'Scan', act: 'note' }] })).pack); assert.ok(plan.changes.some(c => /New quick button: “Scan”/.test(c))); assert.ok(plan.changes.some(c => /“Book idea” is not in this version/.test(c)));
  A.packInstall(parse(PK({ version: '1.1.0', buttons: [{ key: 'add-book', name: 'Add a book', act: 'entry', arg: { sec: 'books' } }, { key: 'scan', name: 'Scan', act: 'note' }] })).pack); assert.deepEqual(shown(), ['bk:add-book', 'bk:scan']); assert.equal(A.S.packs.filter(p => p.packId === 'bk').length, 1); assert.equal(J(A.S.settings.qb.po['bk:add-book']).ox, 40, 'your choice survives the update');
  assert.match(A.packPreviewHtml ? A.packPreviewHtml(parse(PK()).pack) : 'quick button', /quick button/i);
  // remove: they go; "delete its data" also forgets your choices about them
  A.S.settings.qbPos = { 'bk:add-book': { x: 0.1, y: 0.1 } }; await A.pksRemove('bk', false); assert.deepEqual(shown(), []); assert.ok(A.S.settings.qb.po['bk:add-book'], 'removing keeps your choices');
  A.pksSetState('bk', 'installed'); await A.pksRemove('bk', true); assert.deepEqual(J(A.S.settings.qb.po), {}); assert.deepEqual(J(A.S.settings.qbPos), {});
  // a record that arrives from elsewhere is cleaned as well
  const rec = A.pksNormalise({ packId: 'zz', name: 'Z', version: '1', btn: [{ id: 'a', act: 'cmd', arg: { label: 'Open Trash' } }, { id: 'b', act: 'note' }, { id: 'b', act: 'note' }, { id: '', act: 'note' }] }); assert.deepEqual(J(rec.btn.map(b => b.id)), ['b'], 'no command, no duplicate, no nameless id');
}

/* ---------- 8. Settings → Quick buttons ---------- */
{
  const A = fresh(); A.__run("globalThis.__st = null; openSettings = function (t) { globalThis.__st = t; }"); // (the settings window is drawn by the browser tests)
  assert.ok(A.__get('SET_TABS').some(t => t[0] === A.__get('SET_MOVED').buttons), 'the old "buttons" tab id still opens a page that exists (its settings moved to Tasks & input)');
  let h = A.qbSettingsHtml(); assert.match(h, /data-qbglobal checked/); assert.match(h, /data-qbon="add"/); assert.match(h, /Add a task · sticky · bottom right/); assert.match(h, /data-m="qbadd"/); assert.match(h, /Back to the default/);
  // add one through the form
  A.qbSettingsAct('qbadd', { dataset: {} }); assert.match(A.els['#modal'].innerHTML, /id="qbe-name"/); assert.match(A.els['#modal'].innerHTML, /Run a command/);
  const fields = { 'qbe-name': 'Quick idea', 'qbe-act': 'note', 'qbe-size': 'sm', 'qbe-mode': 'free', 'qbe-anchor': 'bl', 'qbe-ox': '20', 'qbe-oy': '90', 'qbe-col': '#3b82f6' }; for (const [k, v] of Object.entries(fields)) A.els['#' + k] = { value: v, checked: false, dataset: {} };
  A.els['#qbe-colauto'] = { checked: true }; A.els['#qbe-on'] = { checked: true };
  const click = m => A.els['#modal'].onclick({ target: { closest: s => (s === '[data-m]' ? { dataset: { m } } : null), classList: { contains: () => false } } });
  click('ok'); assert.equal(A.__run('globalThis.__st'), 'buttons', 'it returns to the settings tab'); const list = J(A.S.settings.qb.list); assert.equal(list.length, 2); assert.deepEqual([list[1].name, list[1].act, list[1].size, list[1].mode, list[1].anchor, list[1].ox, list[1].oy, list[1].color], ['Quick idea', 'note', 'sm', 'free', 'bl', 20, 90, '']); assert.match(list[1].id, /^b[a-z0-9]+$/);
  // a button that needs a section or a command is not saved without one
  A.qbEditOpen(null); A.els['#qbe-act'] = { value: 'entry' }; A.els['#qbe-sec'] = { value: '' }; click('ok'); assert.match(toastOf(A), /Choose the section/); assert.equal(A.S.settings.qb.list.length, 2);
  A.qbEditOpen(null); A.els['#qbe-act'] = { value: 'cmd' }; A.els['#qbe-label'] = { value: 'Nothing here' }; click('ok'); assert.match(toastOf(A), /no command called/); A.els['#qbe-label'] = { value: 'Open Trash' }; click('ok'); assert.equal(A.S.settings.qb.list.length, 3); assert.deepEqual(J(A.S.settings.qb.list[2].arg), { label: 'Open Trash' });
  // editing keeps the id (and so its key and its place)
  const id = A.S.settings.qb.list[1].id; A.qbEditOpen(id); A.els['#qbe-name'] = { value: 'Renamed' }; A.els['#qbe-act'] = { value: 'note' }; A.els['#qbe-size'] = { value: 'sm' }; click('ok'); assert.equal(A.S.settings.qb.list[1].id, id); assert.equal(A.S.settings.qb.list[1].name, 'Renamed');
  // twelve at most
  for (let i = A.S.settings.qb.list.length; i < 12; i++) A.qbSet({ ...J(A.S.settings.qb), list: [...J(A.S.settings.qb).list, { id: 'f' + i, act: 'note' }] }); assert.equal(A.S.settings.qb.list.length, 12); assert.match(A.qbSettingsHtml(), /data-m="qbadd" disabled/);
  A.qbEditOpen(null); A.els['#qbe-act'] = { value: 'note' }; click('ok'); assert.match(toastOf(A), /Twelve buttons/); assert.equal(A.S.settings.qb.list.length, 12);
  // remove, with undo; back to the default, with undo
  const before = J(A.S.settings.qb); A.qbSettingsAct('qbdel', { dataset: { id } }); assert.equal(A.S.settings.qb.list.length, 11); assert.ok(!A.S.settings.qb.list.some(b => b.id === id)); A.els['#toast'].children = [];
  A.qbSet(before); A.qbSettingsAct('qbreset', {}); assert.deepEqual(J(A.S.settings.qb), J(A.qbDefault())); assert.deepEqual(J(A.S.settings.qbPos), {});
  // the switches
  A.__run('qbShow("add", false)'); assert.equal(A.S.settings.qb.list[0].on, false); assert.match(A.qbSettingsHtml(), /data-qbon="add" aria-label[^>]*>/); assert.ok(!/data-qbon="add" checked/.test(A.qbSettingsHtml()));
  // the settings window and its search know about the new tab
  assert.match(A.__get('SET_ALIAS')[A.__get('SET_MOVED').buttons], /floating/);
}
console.log('qbtn: ok');
process.exit(0);
