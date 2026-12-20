// 0.11.0 (pack format 6): PANELS. A pack can draw things inside the app: embeds OpenTick draws itself (the real Focus timer, a list, a value, a drawing, words) and panels with the pack's own code
// that runs in a sandbox. Here: the file, the limits, what is kept, the consent for code (per device, per exact code), every call a panel can make (deny by default, only allowed names,
// only right after the person acted, deletes asked first, a budget), the page the sandbox is built from (the policy first, nothing breaks out of it), and what an embed shows (only what was allowed).
// The sandbox itself (the iframe, the Worker, the sanitiser) is tested in a real browser: test/browser/test_packpanels.py.
import assert from 'node:assert/strict';
import { makeApp, fakeIndexedDB } from './harness.mjs';
const J = o => (o === undefined ? undefined : JSON.parse(JSON.stringify(o))), q = JSON.stringify;
const A = makeApp({ store: {}, indexedDB: fakeIndexedDB() });
const run = code => J(A.__run(code));
const grant = (pk, key, scope = {}) => A.__run(`pkpGrant(${q(pk)}, ${q(key)}, ${q(scope)}, '1.0.0')`);
const call = async (pk, panel, m, args, o = {}) => J(await A.__run(`pkjCall(${q(pk)}, ${q(panel)}, ${q(m)}, ${q(args)}, ${q({ ...o, now: o.now })})`));
const S = () => A.S;
const SEC = { key: 'lessons', name: 'Lessons', fields: [{ key: 'topic', name: 'Topic', type: 'text' }], entries: [] };
const FILE = (extra = {}) => ({ opentick: 'pack', format: 6, id: 'test-panels', name: 'Test panels', version: '1.0.0', sections: [SEC],
  panels: [
    { id: 'timer', name: 'Focus timer', place: { section: 'lessons' }, embed: { type: 'focus.timer' } },
    { id: 'board', name: 'My code', place: { section: 'lessons', at: 'bottom' }, height: 300, html: '<div id="a">Hi</div>', css: 'p{color:red}', js: 'ot.render("<b>x</b>")' },
    { id: 'onfocus', name: 'On the Focus page', place: { page: 'focus' }, embed: { type: 'records', target: 'tasks', fields: ['title', 'due-date'], limit: 5, title: 'Next tasks' } },
  ], ...extra });

/* 1. the file */
let r = A.packParse(JSON.stringify(FILE())), pack = J(r.pack); assert.ok(pack, r.warnings); assert.deepEqual(J(r.warnings), []);
assert.equal(pack.panels.length, 3); assert.equal(pack.panels[0].embed.type, 'focus.timer'); assert.equal(pack.panels[0].embed.controls, true); assert.equal(pack.panels[1].height, 300); assert.equal(pack.panels[1].place.at, 'bottom'); assert.equal(pack.panels[2].place.page, 'focus'); assert.equal(pack.panels[2].embed.limit, 5);
assert.equal(A.__run(`packFormatNeeded(${q(pack)})`) >= 6, true, 'panels need format 6');
const only = A.packParse(JSON.stringify({ opentick: 'pack', format: 6, id: 'onlypanel', name: 'Only panel', version: '1.0.0', panels: [{ name: 'T', place: { page: 'focus' }, embed: { type: 'focus.timer' } }] })); assert.ok(only.pack, 'a pack that is only a panel is a pack'); assert.equal(J(only.pack).panels[0].id, 'panel-1', 'a panel without an id gets one');
// what is left out is said out loud
const bad1 = A.packParse(JSON.stringify(FILE({ panels: [
  { name: 'No place', embed: { type: 'text', text: 'x' }, place: { page: 'nowhere' } }, { name: 'Other section', place: { section: 'ghost' }, embed: { type: 'text', text: 'x' } }, { name: '', place: { page: 'focus' }, embed: { type: 'text', text: 'x' } },
  { name: 'Empty', place: { page: 'focus' } }, { name: 'Bad embed', place: { page: 'focus' }, embed: { type: 'rocket' } }, { name: 'Needs target', place: { page: 'focus' }, embed: { type: 'records' } }] })));
assert.equal(J(bad1.pack).panels, undefined, 'none of them is usable');
const bad2 = A.packParse(JSON.stringify(FILE({ panels: [{ name: 'Big code', place: { page: 'focus' }, js: 'x'.repeat(100001) }, { name: 'Both', place: { page: 'focus' }, embed: { type: 'text', text: 'both' }, js: 'ot.render(1)' }, { name: 'Default place', embed: { type: 'text', text: 'first section' } }] })));
const bp = J(bad2.pack).panels; assert.deepEqual(bp.map(p => p.name), ['Both', 'Default place'], bp.map(p => p.name).join(' | ')); assert.equal(bp[0].embed.type, 'text', 'an embed beats code'); assert.equal(bp[1].place.section, 'lessons', 'with no place a panel goes into the first section');
const w = J([...bad1.warnings, ...bad2.warnings]).join('\n'); for (const m of [/nowhere/, /ghost/, /without a name/, /neither an embed/, /rocket/, /needs the section/, /longer than/, /both an embed and code/]) assert.match(w, m, String(m));
assert.equal(J(A.packParse(JSON.stringify(FILE({ panels: Array.from({ length: 9 }, (_, i) => ({ id: 'p' + i, name: 'P' + i, place: { page: 'focus' }, embed: { type: 'text', text: 'x' } })) }))).pack).panels.length, 6, 'at most 6 panels');
const dup = J(A.packParse(JSON.stringify(FILE({ panels: [{ id: 'a', name: 'A', place: { page: 'focus' }, embed: { type: 'text', text: 'x' } }, { id: 'a', name: 'B', place: { page: 'focus' }, embed: { type: 'text', text: 'y' } }] }))).pack).panels; assert.notEqual(dup[0].id, dup[1].id, 'two panels never share an id');
const hurt = J(A.packParse(JSON.stringify(FILE({ panels: [{ name: 'Css', place: { page: 'focus' }, html: '<p>x</p>', css: '@import url(https://evil.example/x.css); p{background:url(https://evil.example/p.png);color:red}' }] }))).pack).panels[0];
assert.ok(!/evil|@import/.test(hurt.css), 'CSS that would load something is cleaned the way a theme’s is: ' + hurt.css);
assert.equal(J(A.packParse(JSON.stringify(FILE({ panels: [{ name: 'H', place: { page: 'focus' }, js: '1', height: 5000 }] }))).pack).panels[0].height, 900, 'the height is capped'); assert.equal(J(A.packParse(JSON.stringify(FILE({ panels: [{ name: 'H', place: { page: 'focus' }, js: '1', height: 1 }] }))).pack).panels[0].height, 80);
for (const [e, ok] of [[{ type: 'value', target: 'stats', id: 'today', field: 'tasks-done' }, true], [{ type: 'value', target: 'stats' }, false], [{ type: 'drawing', stencil: 'box' }, true], [{ type: 'drawing' }, false], [{ type: 'text', text: '  ' }, false], [{ type: 'records', target: 'tasks', fields: ['a', 'b', 'c', 'd', 'e', 'f'], limit: 99 }, true]]) {
  const rr = J(A.packParse(JSON.stringify(FILE({ panels: [{ name: 'E', place: { page: 'focus' }, embed: e }] }))).pack); assert.equal(!!(rr && rr.panels && rr.panels.length), ok, q(e));
  if (ok && e.type === 'records') assert.deepEqual([rr.panels[0].embed.fields.length, rr.panels[0].embed.limit], [4, 20], 'four fields and twenty rows at most');
}

/* 2. installing keeps the panels on the record; a damaged record is cleaned; an update replaces them */
A.packInstall(A.packParse(JSON.stringify(FILE())).pack, { kind: 'file' }); A.flush();
const rec = run("S.packs.find(r => r.packId === 'test-panels')"); assert.equal(rec.panels.length, 3); assert.equal(run('pkjSummary(S.packs[0].panels)'), '3 panels (1 runs its own code)'); assert.match(run('pkeSummary(S.packs[0].panels)'), /Focus timer/);
A.__run("S.packs.find(r => r.packId === 'test-panels').panels.push({ id: '<x>', name: '', place: { page: 'nope' }, js: 5 }, { id: 'ok', name: 'Fine', place: { section: 'lessons' }, embed: { type: 'text', text: 'hello', onclick: 'x' } }); migrate(S)");
const kept = run("S.packs.find(r => r.packId === 'test-panels').panels"); assert.deepEqual(kept.map(p => p.id), ['timer', 'board', 'onfocus', 'ok'], 'what is not a panel is dropped when the record is read'); assert.equal(kept[3].embed.onclick, undefined);
const upd = FILE(); upd.version = '1.1.0'; upd.panels = [{ id: 'timer', name: 'Timer', place: { section: 'lessons' }, embed: { type: 'focus.timer', controls: false } }]; A.packInstall(A.packParse(JSON.stringify(upd)).pack, { kind: 'file' }); A.flush();
assert.deepEqual(run("S.packs.find(r => r.packId === 'test-panels').panels.map(p => p.id)"), ['timer'], 'a new version brings its own panels'); assert.equal(run("S.packs.find(r => r.packId === 'test-panels').panels[0].embed.controls"), false);
A.packInstall(A.packParse(JSON.stringify(FILE())).pack, { kind: 'file' }); A.flush();

/* 3. consent: per panel, per device, for exactly this code */
const code = run("S.packs.find(r => r.packId === 'test-panels').panels.find(p => p.id === 'board')");
assert.equal(run(`pkjIsCode(${q(code)})`), true); assert.equal(run("pkjIsCode(S.packs.find(r => r.packId === 'test-panels').panels[0])"), false, 'an embed is not code');
assert.equal(run(`pkjAllowed('test-panels', ${q(code)})`), false, 'off until the person turns it on');
A.__run(`pkjAllow('test-panels', ${q(code)}, true)`); assert.equal(run(`pkjAllowed('test-panels', ${q(code)})`), true); assert.match(run('Object.values(S.settings.pnRun)[0]'), /^[0-9a-f]{16}$/);
assert.equal(run(`pkjAllowed('other', ${q(code)})`), false, 'for this pack only'); assert.equal(run(`pkjAllowed('test-panels', ${q({ ...code, id: 'x' })})`), false, 'and this panel');
assert.equal(run(`pkjAllowed('test-panels', ${q({ ...code, js: code.js + ' ' })})`), false, 'a new version of the code has to be turned on again'); assert.equal(run(`pkjAllowed('test-panels', ${q({ ...code, css: 'b{}' })})`), false); assert.equal(run(`pkjAllowed('test-panels', ${q({ ...code, html: '' })})`), false);
assert.equal(run(`pkjHash(${q(code)}) === pkjHash(${q({ ...code })})`), true); assert.notEqual(run(`pkjHash(${q(code)})`), run(`pkjHash(${q({ ...code, js: 'ot.render(2)' })})`));
A.flush(); assert.ok(run('S.settings.pnRun') && Object.keys(run('S.settings.pnRun')).length === 1);
A.__run("S.settings.pnRun = { 'a/b': 'zz', 'ok-pack/p1': '0123456789abcdef', '__proto__': 'x', ['x'.repeat(60) + '/p']: '0123456789abcdef' }; migrate(S)"); assert.deepEqual(run('S.settings.pnRun'), { 'ok-pack/p1': '0123456789abcdef' }, 'what is not a fingerprint of a panel is dropped');
A.__run("S.settings.pnRun = {}"); A.__run(`pkjAllow('test-panels', ${q(code)}, true)`);
assert.equal(run('Object.keys(S.settings).includes("pnRun")'), true); assert.equal(run('PREF_SYNC.pnRun'), undefined, 'consent is never synced (a device decides for itself)');

/* 4. calls: deny by default, only the names there are, only after the person acted, deletes asked first, a budget */
grant('test-panels', 'tasks.create_record'); A.__run("pkpGrant('test-panels', 'tasks.view_record_summary', { fields: ['title'] }, '1.0.0'); pkpGrant('test-panels', 'tasks.list_records', {}, '1.0.0')");
const ACT = { active: true, confirm: true };
assert.equal((await call('test-panels', 'board', 'list', ['tasks'])).ok, true, 'a read the pack was allowed to do');
assert.equal((await call('test-panels', 'board', 'list', ['notes'])).ok, false, 'a read it was not allowed to do'); assert.ok((await call('test-panels', 'board', 'list', ['notes'])).why);
for (const m of ['eval', 'constructor', '__proto__', 'toString', 'link', 'unlink', 'links', 'pkrMethods', 'reminders', 'hasOwnProperty', '']) { const rr = await call('test-panels', 'board', m, ['tasks']); assert.equal(rr.ok, false, 'no call called ' + q(m)); assert.match(rr.why, /no such call/); }
assert.equal((await call('test-panels', 'board', 'list', [])).ok, false); assert.equal((await call('test-panels', 'board', 'list', [{ a: 1 }])).ok, false); assert.equal((await call('test-panels', 'board', 'list', ['x'.repeat(61)])).ok, false);
assert.equal((await call('test-panels', 'board', 'list', ['tasks', 'y'.repeat(200001)])).ok, false, 'too much to send');
const n0 = S().tasks.length;
const noAct = await call('test-panels', 'board', 'create', ['tasks', { title: 'From a panel' }], { active: false }); assert.equal(noAct.ok, false); assert.match(noAct.why, /right after you/); assert.equal(S().tasks.length, n0, 'nothing is changed without a press');
const made = await call('test-panels', 'board', 'create', ['tasks', { title: 'From a panel' }], ACT); assert.equal(made.ok, true, q(made)); assert.equal(S().tasks.length, n0 + 1); assert.ok(S().pkact.some(e => e.packId === 'test-panels' && e.op === 'create' && e.ok), 'and it is written down as the pack’s doing');
assert.equal((await call('test-panels', 'board', 'update', ['tasks', made.id, { title: 'x' }], ACT)).ok, false, 'a change it was not allowed to make');
// delete: asked first, and only when the permission exists
let asked = ''; A.__run('globalThis.__asked = []'); const conf = async msg => { asked = msg; return false; };
grant('test-panels', 'tasks.delete_own_records'); A.__run(`globalThis.__c = 0`);
const origCall = async (ok) => J(await A.__run(`(async () => pkjCall('test-panels', 'board', 'remove', ['tasks', ${q(made.id)}], { active: true, now: Date.now() + 5000, confirm: async m => { globalThis.__asked.push(m); return ${ok}; } }))()`));
const no1 = await origCall(false); assert.equal(no1.ok, false); assert.match(no1.why, /said no/); assert.equal(run('__asked.length'), 1); assert.match(run('__asked[0]'), /From a panel/, 'the question names the task'); assert.ok(!S().tasks.find(t => t.id === made.id).deleted, 'still there');
const yes1 = await origCall(true); assert.equal(yes1.ok, true, q(yes1)); assert.ok(S().tasks.find(t => t.id === made.id).deleted, 'deleted after yes (to the trash)');
assert.equal((await call('test-panels', 'board', 'remove', ['tasks', made.id], { active: false })).ok, false, 'not without a press either'); void asked; void conf;
// a pack that is off or removed can do nothing, even with a frame left open
A.__run("S.packs.find(r => r.packId === 'test-panels').state = 'disabled'"); const off = await call('test-panels', 'board', 'list', ['tasks'], { now: Date.now() + 90000 }); assert.equal(off.ok, false); assert.match(off.why, /not on/); A.__run("S.packs.find(r => r.packId === 'test-panels').state = 'installed'");
// the budget: 20 a second, 240 a minute
let okN = 0, tooMany = 0; for (let i = 0; i < 30; i++) { const rr = await call('test-panels', 'budget', 'list', ['tasks'], { now: 1e9 + i }); if (rr.ok) okN++; else if (/too often/.test(rr.why)) tooMany++; } assert.equal(okN, 20); assert.equal(tooMany, 10);
assert.equal((await call('test-panels', 'budget', 'list', ['tasks'], { now: 1e9 + 1500 })).ok, true, 'a second later it may ask again');
// answers are plain data: nothing live crosses
const ans = await call('test-panels', 'board', 'list', ['tasks'], { now: 2e9 }); assert.deepEqual(Object.keys(ans).sort(), ['ok', 'records']);

/* 5. the page of the sandbox */
const doc = run(`pkjSrcdoc(${q({ html: '<p>x</p>', css: 'p{color:red}</style><script>alert(1)</script>', js: 'var s = "</script><script>alert(1)</script>"; ot.render("<b>1</b>")' })}, { '--bg': '#fff' }, false, 'abc123')`);
assert.ok(doc.indexOf('Content-Security-Policy') < doc.indexOf('<style>') && doc.indexOf('Content-Security-Policy') < doc.indexOf('<script'), 'the policy comes first');
const csp = /Content-Security-Policy" content="([^"]+)"/.exec(doc)[1]; for (const d of ["default-src 'none'", "connect-src 'none'", "frame-src 'none'", "object-src 'none'", "form-action 'none'", "base-uri 'none'", "img-src data:", "font-src data:", "script-src 'nonce-abc123' blob:"]) assert.ok(csp.includes(d), d);
assert.ok(!/unsafe-eval|https?:|\*/.test(csp), 'no eval, no hosts, no wildcards: ' + csp);
assert.equal((doc.match(/<script/g) || []).length, 1, 'one script in the page, and what the pack wrote never becomes another one'); assert.equal((doc.match(/<\/script>/g) || []).length, 1);
assert.ok(!/<\/style><script>alert/.test(doc), 'CSS cannot close its style tag'); assert.ok(!doc.includes('alert(1)</script>'));
assert.ok(/nonce="abc123"/.test(doc)); assert.ok(!/allow-same-origin/.test(doc));
// the code travels as data, and decodes to exactly what the pack wrote
const cfg = JSON.parse(/\)\((\{"html".*\})\);<\/script>/.exec(doc)[1]); assert.equal(cfg.js, 'var s = "</script><script>alert(1)</script>"; ot.render("<b>1</b>")'); assert.equal(cfg.html, '<p>x</p>'); assert.ok(cfg.boot.includes('Object.defineProperty') && cfg.boot.includes('fetch'));
for (const k of ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'importScripts', 'Worker', 'SharedWorker', 'indexedDB', 'caches', 'RTCPeerConnection']) assert.ok(cfg.boot.includes("'" + k + "'"), 'the Worker loses ' + k);
// the page's own code holds no host data and does not reach for the app
const boot = run('pkjFrameBoot.toString()'); assert.ok(!/localStorage|indexedDB|S\.settings|document\.cookie|eval\(|new Function|innerHTML\s*=|outerHTML|insertAdjacentHTML|document\.write/.test(boot), 'the sandbox page never builds markup from strings or reaches for storage');
assert.ok(/createElementNS/.test(boot) && /replaceChildren/.test(boot), 'it rebuilds from an allow-list');
// no line of the page or the Worker can name an event attribute
for (const bad of ['onclick', 'onerror', 'onload']) assert.ok(!new RegExp(`['"]${bad}['"]`).test(boot), bad + ' is never allowed');
// the theme travels as plain variables
assert.deepEqual(cfg.vars, { '--bg': '#fff' }); assert.equal(cfg.dark, false);

/* 6. what an embed shows: only what the pack was allowed to see */
const sec = run(`(() => { const s = S.csections.find(x => x.packId === 'test-panels'); return { id: s.id, pk: s.pk }; })()`); assert.equal(sec.pk, 'lessons');
let html = run(`pkeHtml('test-panels', { type: 'focus.timer', controls: true, today: true })`); assert.match(html, /pe-no/, 'with no permission it says so'); assert.match(html, /Review permissions/); assert.ok(!/pe-time/.test(html), 'and shows no time');
grant('test-panels', 'focus.view_record_summary', { fields: ['seconds-left', 'total-seconds'] }); html = run(`pkeHtml('test-panels', { type: 'focus.timer', controls: true, today: true })`);
assert.match(html, /pe-time[^>]*>25:00</, 'with two fields it shows the time'); assert.ok(!/data-op="toggle"/.test(html), 'no buttons without permission to read whether it runs'); assert.ok(!/sessions/.test(html), 'and no sessions: those fields were not allowed');
grant('test-panels', 'focus.view_record_summary', { fields: ['seconds-left', 'total-seconds', 'running', 'mode', 'sessions-today', 'minutes-today'] }); html = run(`pkeHtml('test-panels', { type: 'focus.timer', controls: true, today: true })`);
assert.ok(!/data-op="toggle"/.test(html), 'it reads, but may not change anything yet'); assert.match(html, /session/);
grant('test-panels', 'focus.update_specific_fields', { records: 'all', fields: ['running', 'command'] }); html = run(`pkeHtml('test-panels', { type: 'focus.timer', controls: true, today: true })`);
assert.match(html, /data-op="toggle"[^>]*>Start</); assert.match(html, /data-op="skip"/); assert.match(html, /data-op="reset"/);
assert.ok(!/data-op=/.test(run(`pkeHtml('test-panels', { type: 'focus.timer', controls: false })`)), 'a pack can show it without buttons');
// the buttons are the pack API: they need the permission and are written down
A.__run("PN_ACT.pketimer({ dataset: { pk: 'test-panels', op: 'toggle' } })"); assert.equal(run('P.run'), true, 'Start started the timer'); assert.ok(S().pkact.some(e => e.packId === 'test-panels' && e.target === 'focus' && e.op === 'update' && e.ok), 'in the pack’s activity list');
html = run(`pkeHtml('test-panels', { type: 'focus.timer', controls: true })`); assert.match(html, /data-op="toggle"[^>]*>Pause</); A.__run("PN_ACT.pketimer({ dataset: { pk: 'test-panels', op: 'toggle' } })"); assert.equal(run('P.run'), false);
A.__run("pkpRevoke ? 0 : 0"); const key = 'focus.update_specific_fields'; A.__run(`pkpRevoke('test-panels', ${q(key)})`); A.__run("PN_ACT.pketimer({ dataset: { pk: 'test-panels', op: 'toggle' } })"); assert.equal(run('P.run'), false, 'and turned off, the button does nothing');
// the reading of the timer is not written down on every refresh: only the pack API writes an event
const before = S().pkact.length; for (let i = 0; i < 20; i++) run(`pkeHtml('test-panels', { type: 'focus.timer', controls: true })`); assert.equal(S().pkact.length, before, 'a refresh writes nothing to the activity list');
// a list of records, a value, a drawing, words
S().tasks.push(A.newTask({ title: 'Read chapter 4', due: '2027-03-01' })); A.flush();
assert.match(run(`pkeHtml('test-panels', { type: 'records', target: 'tasks', fields: ['title'], limit: 20, title: 'Next' })`), /Read chapter 4/); assert.match(run(`pkeHtml('test-panels', { type: 'records', target: 'tasks', fields: ['title'], limit: 20 })`), /data-ref="tasks\//, 'a row opens the record');
assert.match(run(`pkeHtml('test-panels', { type: 'records', target: 'notes', fields: ['title'], limit: 5 })`), /pe-no/, 'a section it may not list is not shown');
assert.match(run(`pkeHtml('test-panels', { type: 'records', target: 'tasks', fields: ['title', 'notes'], limit: 5 })`), /pe-no/, 'nor a field it may not see');
assert.ok(!/Read chapter 4/.test(run(`pkeHtml('test-panels', { type: 'records', target: 'tasks', fields: ['title', 'notes'], limit: 20 })`)), 'and no title leaks along');
S().tasks.push(A.newTask({ title: '<img src=x onerror=alert(1)>' })); A.flush(); const esc1 = run(`pkeHtml('test-panels', { type: 'records', target: 'tasks', fields: ['title'], limit: 20 })`); assert.ok(!/<img src=x/.test(esc1) && /&lt;img/.test(esc1), 'what a record holds is text, never markup');
grant('test-panels', 'stats.view_record_summary', { fields: ['tasks-open'] }); assert.match(run(`pkeHtml('test-panels', { type: 'value', target: 'stats', id: 'all', field: 'tasks-open', label: 'Open', suffix: 'tasks' })`), /pe-val[\s\S]*tasks[\s\S]*Open/);
assert.match(run(`pkeHtml('test-panels', { type: 'value', target: 'stats', id: 'all', field: 'tasks-done' })`), /pe-no/, 'a value in a field it may not see');
assert.match(run(`pkeHtml('test-panels', { type: 'text', title: 'Hi', text: '<b>no</b>' })`), /&lt;b&gt;no/);
// a stencil of the pack's own drawing kit needs no permission
A.__run("S.packs.find(r => r.packId === 'test-panels').draw = { stencils: [{ id: 'box', name: 'Box', w: 200, h: 100, strokes: [{ k: 'rect', c: '#1c7ed6', w: 3, p: [10, 10, 150, 80] }] }] }");
assert.match(run(`pkeHtml('test-panels', { type: 'drawing', stencil: 'box', height: 200 })`), /<svg[\s\S]*pe-dw/); assert.match(run(`pkeHtml('test-panels', { type: 'drawing', stencil: 'nope' })`), /not here/);
assert.match(run(`pkeHtml('test-panels', { type: 'drawing', id: 'someone-elses' })`), /pe-no/, 'a drawing of the person’s needs “read in full” of Drawings');

/* 7. where panels go */
assert.deepEqual(run(`pkpnFor('focus').map(x => x.p.id)`), ['onfocus']); assert.deepEqual(run(`pkpnFor('tasks').map(x => x.p.id)`), []);
A.__run(`U.page = ${q(sec.id)}`); assert.deepEqual(run(`pkpnFor(${q(sec.id)}).map(x => x.p.id)`).sort(), ['board', 'timer'], 'the panels of a section are on that section’s page');
A.__run("S.packs.find(r => r.packId === 'test-panels').state = 'disabled'"); assert.deepEqual(run(`pkpnFor('focus').map(x => x.p.id)`), [], 'a pack that is off draws nothing'); A.__run("S.packs.find(r => r.packId === 'test-panels').state = 'removed'"); assert.deepEqual(run(`pkpnFor('focus')`), []);
const host = run(`pkpnHost(S.packs.find(r => r.packId === 'test-panels'), S.packs.find(r => r.packId === 'test-panels').panels.find(p => p.id === 'board'))`); assert.match(host, /data-pn-frame/, 'code that was turned on gets its frame'); A.__run("pkjAllow('test-panels', S.packs.find(r => r.packId === 'test-panels').panels.find(p => p.id === 'board'), false)");
assert.match(run(`pkpnHost(S.packs.find(r => r.packId === 'test-panels'), S.packs.find(r => r.packId === 'test-panels').panels.find(p => p.id === 'board'))`), /Turn it on/); assert.ok(!/data-pn-frame/.test(run(`pkpnHost(S.packs.find(r => r.packId === 'test-panels'), S.packs.find(r => r.packId === 'test-panels').panels.find(p => p.id === 'board'))`)), 'and without it, no frame');
const ask = run(`pkpnHost(S.packs.find(r => r.packId === 'test-panels'), S.packs.find(r => r.packId === 'test-panels').panels.find(p => p.id === 'board'))`); assert.match(ask, /cannot reach the internet/); assert.match(ask, /on this device/);

/* 8. it all travels: a second device reads the panels, never the consent */
const B = makeApp({ store: {}, indexedDB: fakeIndexedDB() }); const snap = J(S()); B.__run(`(() => { Object.assign(S, ${q(snap)}); S.settings.pnRun = {}; migrate(S); })()`);
assert.equal(B.__run("S.packs.find(r => r.packId === 'test-panels').panels.length") >= 3, true); assert.equal(B.__run(`pkjAllowed('test-panels', S.packs.find(r => r.packId === 'test-panels').panels.find(p => p.id === 'board'))`), false, 'code allowed on one device is off on the other');

/* 9. a pack that names one of the sections of 0.11 is format 6 (an older OpenTick would add it and quietly leave that part out) */
{
  const base = (extra = {}) => ({ opentick: 'pack', format: 6, id: 'needs-six', name: 'Needs six', version: '1.0.0', sections: [SEC], ...extra });
  const need = file => { const x = A.packParse(JSON.stringify(file)); assert.ok(x.pack, x.warnings); assert.deepEqual(J(x.warnings), [], 'no warning'); return A.__run(`packFormatNeeded(${q(J(x.pack))})`); };
  assert.ok(need(base()) < 6, 'a plain pack stays on its low number');
  for (const t of ['focus', 'calendar', 'stats', 'history', 'boards', 'daysoff', 'drawings', 'files', 'tags', 'settings']) {
    assert.equal(need(base({ permissions: { sections: [{ id: t, capabilities: [{ id: 'list_records', required: false }] }] } })), 6, `a permission on ${t} is format 6`);
  }
}

/* 10. the update screen says what an update does to the panels and the drawing kit (code that changed is switched off until the person looks at it again) */
{
  const mk = (ver, js, kit) => ({ opentick: 'pack', format: 6, id: 'plan-x', name: 'Plan', version: ver, author: 'x', license: 'MIT', description: 'd', sections: [SEC],
    panels: [{ id: 'c', name: 'Counter', place: { section: SEC.key }, html: '<p>x</p>', js }, { id: 'e', name: 'Timer', place: { page: 'focus' }, embed: { type: 'text', text: 'hi' } }], draw: kit });
  const pal = id => ({ palettes: [{ id, name: id, colors: ['#111111', '#222222', '#333333', '#444444'] }] });
  const read = f => { const x = A.packParse(JSON.stringify(f)); assert.ok(x.pack, x.warnings); return x.pack; };
  A.__run(`packInstall(${q(J(read(mk('1.0.0', 'ot.render("a")', pal('p1'))))) }, { kind: 'file' })`);
  const f2 = mk('1.1.0', 'ot.render("b")', pal('p2')); f2.panels.pop();
  const plan = JSON.parse(A.__run(`JSON.stringify(pkuPlan(${q(J(read(f2)))}).changes)`)).join('\n');
  assert.match(plan, /The code of the panel “Counter” changed/, 'changed code is named');
  assert.match(plan, /The panel “Timer” is not in this version any more/, 'a removed panel is named');
  assert.match(plan, /1 new colour palette for drawing/, 'a new palette is named');
  assert.match(plan, /1 colour palette for drawing is not in this version any more/, 'a removed palette is named');
}

console.log('packjs: ok');
