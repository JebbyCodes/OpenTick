// 0.11.0 (pack format 6): packs and drawings. A pack can bring colours, stencils and papers for the drawing editor (data, checked, goes with the pack), and it can read and write the "Drawings" section
// like any other section: deny by default, read in scope, write through fields that exist, the picture itself only with "read in full".
import assert from 'node:assert/strict';
import { makeApp, fakeIndexedDB } from './harness.mjs';
const J = o => (o === undefined ? undefined : JSON.parse(JSON.stringify(o))), q = JSON.stringify;
const A = makeApp({ store: {}, indexedDB: fakeIndexedDB() });
const run = code => J(A.__run(code));
const api = (pk, m, ...a) => run(`pkApi(${q(pk)}).${m}(...${q(a)})`);
const grant = (pk, key, scope = {}) => A.__run(`pkpGrant(${q(pk)}, ${q(key)}, ${q(scope)}, '1.0.0')`);
const S = () => A.S;
const strokeLine = { k: 'pen', c: '#e03131', w: 4, p: [10, 10, 80, 60] };
const KIT = { palettes: [{ id: 'sea', name: 'Sea', colors: ['#0b3954', '#087e8b', '#bfd7ea', '#ff5a5f', '#c81d25'] }, { id: 'bad', name: 'Too few', colors: ['#fff', '#000'] }],
  papers: [{ id: 'cream', name: 'Cream squares', bg: 'grid', paper: '#fff8e1' }, { id: 'x', name: 'Odd', bg: 'nonsense', paper: 'javascript:alert(1)' }],
  stencils: [{ id: 'box', name: 'Box', w: 300, h: 200, strokes: [{ k: 'rect', c: '#1c7ed6', w: 3, p: [20, 20, 120, 80] }, strokeLine] }, { id: 'empty', name: 'Nothing', strokes: [] }] };
const PACK = (extra = {}) => JSON.stringify({ opentick: 'pack', format: 6, id: 'inker', name: 'Inker', version: '1.0.0', draw: KIT, sections: [{ key: 'lessons', name: 'Lessons', fields: [{ key: 'topic', name: 'Topic', type: 'text' }], entries: [] }],
  permissions: { sections: [{ id: 'drawings', reason: 'Make a drawing for each lesson.', capabilities: [{ id: 'list_records' }, { id: 'view_record_summary', scope: { fields: ['title', 'width', 'height', 'paper', 'background', 'strokes', 'markdown'] } }, { id: 'create_record' }] }] }, ...extra });

/* 1. the file: a kit is cleaned, what cannot be used is said out loud, and a pack with only a kit is a valid pack */
const parsed = A.packParse(PACK()); const pack = J(parsed.pack); assert.ok(pack, JSON.stringify(parsed.warnings));
assert.deepEqual(pack.draw.palettes.map(p => p.id), ['sea'], 'a palette with fewer than four colours is left out'); assert.equal(pack.draw.papers.length, 2); assert.equal(pack.draw.papers[1].bg, 'plain', 'a paper with lines that do not exist falls back to plain'); assert.notEqual(pack.draw.papers[1].paper, 'javascript:alert(1)', 'and a paper colour has to be a colour');
assert.deepEqual(pack.draw.stencils.map(s => s.id), ['box'], 'a stencil without strokes is left out'); assert.ok(J(parsed.warnings).some(w => /palette/.test(w)) && J(parsed.warnings).some(w => /stencil/.test(w)), J(parsed.warnings).join(' | '));
assert.equal(A.__run('packFormatNeeded(' + q(pack) + ')') >= 6, true, 'a kit needs format 6');
const only = A.packParse(JSON.stringify({ opentick: 'pack', format: 6, id: 'onlykit', name: 'Only kit', version: '1.0.0', draw: { palettes: KIT.palettes } })); assert.ok(only.pack && J(only.pack).draw.palettes.length === 1, 'a pack that is only a kit is a pack');
assert.equal(A.packParse(JSON.stringify({ opentick: 'pack', format: 6, id: 'bad1', name: 'Bad', version: '1.0.0', draw: 'nope', sections: [{ key: 'main', name: 'Main', fields: [{ key: 'txt', name: 'Text', type: 'text' }], entries: [] }] })).warnings.some(w => /draw/.test(w)), true, 'a kit that is not an object is said to be left out');
assert.equal(J(A.packParse(JSON.stringify({ opentick: 'pack', format: 6, id: 'big', name: 'Big', version: '1.0.0', draw: { stencils: Array.from({ length: 60 }, (_, i) => ({ id: 's' + i, name: 'S' + i, strokes: [strokeLine] })) } })).pack).draw.stencils.length, 40, 'at most 40 stencils');

/* 2. installing keeps the kit on the record; the editor reads it while the pack is on, and not when it is off or removed */
assert.equal(run('drKits().length'), 0);
A.packInstall(A.packParse(PACK()).pack, { kind: 'file' }); A.flush();
const rec = run("S.packs.find(r => r.packId === 'inker')"); assert.ok(rec.draw && rec.draw.palettes.length === 1 && rec.draw.stencils.length === 1, 'the kit is stored on the record');
let kits = run('drKits()'); assert.equal(kits.length, 1); assert.equal(kits[0].packName, 'Inker'); assert.deepEqual(kits[0].palettes[0].colors.length, 5);
const st = run("drFromStencil('inker', 'box')"); assert.equal(st.strokes.length, 2); assert.equal(st.from.t, 'pack'); assert.notEqual(st.strokes[0].id, run("S.packs.find(r => r.packId === 'inker').draw.stencils[0].strokes[0].id"), 'a stencil makes new strokes each time');
assert.equal(run("drFromStencil('inker', 'nope')"), null);
A.__run("S.packs.find(r => r.packId === 'inker').state = 'disabled'"); assert.equal(run('drKits().length'), 0, 'off: its colours and stencils leave the editor'); A.__run("S.packs.find(r => r.packId === 'inker').state = 'on'");
assert.equal(run('drKits().length'), 1);
// a damaged record cannot bring anything it should not
A.__run("S.packs.find(r => r.packId === 'inker').draw = { palettes: [{ id: 'p', name: '<img src=x onerror=1>', colors: ['red', '#12345g', '#abcdef', '#123456', '#654321', '#0f0f0f'] }], stencils: [{ id: 'z', strokes: [{ k: 'pen', c: '#000', w: 2, p: [1, 1, 'a', 3] }, { k: 'zzz' }] }] }");
kits = run('drKits()'); assert.ok(kits[0].palettes[0].colors.every(c => /^#[0-9a-f]{6}$/i.test(c)), 'a colour is always a hex colour'); assert.ok(kits[0].stencils.every(s => s.strokes.every(x => ['pen', 'marker', 'hi', 'line', 'arrow', 'rect', 'rrect', 'ellipse', 'tri', 'star', 'poly', 'text'].includes(x.k))), 'and a stroke is always one OpenTick draws');
// update replaces the kit; a version without one drops it; sync keeps the allow-list
A.packInstall(A.packParse(PACK()).pack, { kind: 'file' }); A.flush();
const upd = JSON.parse(PACK()); upd.version = '1.1.0'; upd.draw = { palettes: [{ id: 'new', name: 'New', colors: ['#111111', '#222222', '#333333', '#444444'] }] };
A.packInstall(A.packParse(JSON.stringify(upd)).pack, { kind: 'file' }); A.flush(); assert.deepEqual(run('drKits()[0].palettes.map(p => p.id)'), ['new'], 'a new version brings its own kit');
const noKit = JSON.parse(PACK()); delete noKit.draw; noKit.version = '1.2.0'; A.packInstall(A.packParse(JSON.stringify(noKit)).pack, { kind: 'file' }); A.flush(); assert.equal(run('drKits().length'), 0, 'a version without one takes it away');
A.packInstall(A.packParse(PACK()).pack, { kind: 'file' }); A.flush(); assert.equal(run('drKits().length'), 1);

/* 3. the Drawings section: deny by default */
const found = run('saTargets().map(t => t.target)'); assert.ok(found.includes('drawings'), 'discovered');
assert.ok(run("saTargetOk('drawings')") && run("saRefParse('drawings/d1')"), 'a valid target and reference');
for (const [m, args] of [['discover', ['drawings']], ['fields', ['drawings']], ['list', ['drawings']], ['search', ['drawings', 'a']], ['summary', ['drawings', 'x']], ['details', ['drawings', 'x']], ['create', ['drawings', { title: 'x' }]], ['update', ['drawings', 'x', { title: 'x' }]], ['remove', ['drawings', 'x']]]) {
  const r = api('inker', m, ...args); assert.equal(r.ok, false, `drawings.${m} is refused by default`); assert.equal(r.records, undefined); assert.equal(r.record, undefined);
}
assert.deepEqual(Object.keys(run("pkpTarget('drawings').caps")).sort().filter(c => /delete|update|create|view|list|search/.test(c)).length > 0, true);

/* 4. read in scope */
const mine = A.__run("(() => { const d = drNew({ name: 'Cell sketch', w: 400, h: 300, bg: 'grid', paper: '#ffffff', strokes: [{ k: 'pen', c: '#e03131', w: 4, p: [10, 10, 80, 60] }] }); drAdd(d); return d.id; })()");
const note = A.newNote({ title: 'Biology', body: 'See ![Cell sketch](ot-drawing:' + mine + ')' }); S().notes.push(note); A.flush();
for (const c of ['list_records', 'create_record']) grant('inker', 'drawings.' + c); grant('inker', 'drawings.view_record_summary', { fields: ['title', 'width', 'height', 'paper', 'background', 'strokes', 'markdown', 'shown-in'] });
const lst = api('inker', 'list', 'drawings'); assert.equal(lst.ok, true, JSON.stringify(lst)); assert.ok(lst.records.some(r => r.id === mine));
const sm = api('inker', 'summary', 'drawings', mine, ['title', 'width', 'height', 'background', 'strokes', 'markdown', 'shown-in']).record; assert.deepEqual([sm.title, sm.width, sm.height, sm.background, sm.strokes], ['Cell sketch', 400, 300, 'grid', 1]);
assert.equal(sm.markdown, '![Cell sketch](ot-drawing:' + mine + ')', 'the line that puts it in a note'); assert.equal(sm['shown-in'], 'notes/' + note.id, 'and the note that shows it');
assert.equal(api('inker', 'summary', 'drawings', mine, ['svg']).ok, false, 'the picture is not in the summary'); assert.equal(api('inker', 'summary', 'drawings', mine, ['strokes-json']).ok, false);
assert.equal(api('inker', 'details', 'drawings', mine).ok, false, 'the picture needs "read in full"');
grant('inker', 'drawings.view_record_details', { fields: ['title', 'svg', 'strokes-json'] });
const dt = api('inker', 'details', 'drawings', mine); assert.equal(dt.ok, true, JSON.stringify(dt)); assert.match(dt.record.svg, /^(<\?xml[^>]*>\s*)?<svg[\s\S]*<\/svg>\s*$/); assert.ok(Array.isArray(JSON.parse(dt['record']['strokes-json'])) && JSON.parse(dt.record['strokes-json']).length === 1);
assert.equal(api('inker', 'search', 'drawings', 'cell').ok, false, 'search is its own permission'); grant('inker', 'drawings.search_records', { fields: ['title'] }); assert.deepEqual(api('inker', 'search', 'drawings', 'cell').records.map(r => r.id), [mine]);

/* 5. create: from strokes, from an SVG, limits and bad input leave nothing behind */
const n0 = S().drawings.length;
for (const bad of [{ title: 'x', width: 4 }, { title: 'x', width: 9000 }, { title: 'x', height: 'tall' }, { title: 'x', background: 'stripes' }, { title: 'x', paper: 'blue' }, { title: 'x', 'strokes-json': '{nope' }, { title: 'x', 'strokes-json': '{"a":1}' }, { title: 'x', svg: '<html><body>no</body></html>' }]) { const r = api('inker', 'create', 'drawings', bad); assert.equal(r.ok, false, q(bad) + ' is refused'); }
assert.equal(S().drawings.length, n0, 'nothing was made by a refused call');
const mk = api('inker', 'create', 'drawings', { title: 'Lesson 1', width: 600, height: 400, background: 'dots', paper: '#fff8e1', 'strokes-json': JSON.stringify([{ k: 'pen', c: '#1c7ed6', w: 3, p: [5, 5, 50, 50, 90, 20] }, { k: 'rect', c: '#e03131', w: 2, p: [20, 20, 80, 60] }]) });
assert.equal(mk.ok, true, q(mk)); assert.equal(S().drawings.length, n0 + 1); const made = S().drawings.find(d => d.id === mk.id); assert.deepEqual([made.name, made.w, made.h, made.bg, made.paper, made.strokes.length], ['Lesson 1', 600, 400, 'dots', '#fff8e1', 2]); assert.equal(made.from.t, 'pack', 'it is marked as a pack’s');
const fromSvg = api('inker', 'create', 'drawings', { title: 'Own svg', svg: A.__run(`drToSvg(S.drawings.find(d => d.id === ${q(mine)}))`) }); assert.equal(fromSvg.ok, true, q(fromSvg)); assert.equal(S().drawings.find(d => d.id === fromSvg.id).strokes.length, 1, 'an SVG OpenTick wrote comes back editable');
const foreign = api('inker', 'create', 'drawings', { title: 'Foreign', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><script>alert(1)</script><rect width="10" height="10" onclick="x()"/></svg>' }); assert.equal(foreign.ok, true, q(foreign)); const fd = S().drawings.find(d => d.id === foreign.id); assert.ok(!/script|onclick/i.test(Buffer.from((fd.img || '').split(',')[1] || '', 'base64').toString()), 'a foreign SVG is stripped of anything that runs');
assert.equal(api('inker', 'create', 'drawings', { title: 'Too many', 'strokes-json': JSON.stringify(Array.from({ length: 500 }, () => strokeLine)) }).ok === true && S().drawings.at(-1).strokes.length <= 400, true, 'a pack makes at most 400 strokes per call');

/* 6. update and delete need their own grants, and only through fields that exist */
assert.equal(api('inker', 'update', 'drawings', mk.id, { title: 'x' }).ok, false); assert.equal(api('inker', 'remove', 'drawings', mk.id).ok, false);
grant('inker', 'drawings.update_specific_fields', { records: 'pack-created', fields: ['title', 'paper', 'strokes-json'] });
assert.equal(api('inker', 'update', 'drawings', mk.id, { title: 'Lesson one' }).ok, true); assert.equal(S().drawings.find(d => d.id === mk.id).name, 'Lesson one');
assert.equal(api('inker', 'update', 'drawings', mk.id, { paper: 'nope' }).ok, false); assert.equal(api('inker', 'update', 'drawings', mk.id, { strokes: 5 }).ok, false, 'a field that is read only has no write'); assert.equal(api('inker', 'update', 'drawings', mk.id, { width: 100 }).ok, false, 'a field outside the grant is refused');
assert.equal(api('inker', 'update', 'drawings', mk.id, { 'strokes-json': '[]' }).ok, true); assert.equal(S().drawings.find(d => d.id === mk.id).strokes.length, 0);
assert.equal(api('inker', 'update', 'drawings', mine, { title: 'x' }).ok, false, 'only drawings the pack made, as granted'); assert.equal(S().drawings.find(d => d.id === mine).name, 'Cell sketch');
grant('inker', 'drawings.delete_own_records'); assert.equal(api('inker', 'remove', 'drawings', mine).ok, false, 'not someone else’s'); assert.equal(api('inker', 'remove', 'drawings', mk.id).ok, true); assert.ok(!S().drawings.some(d => d.id === mk.id));

/* 7. nothing about a drawing's contents is written to the audit trail, and what a pack made can be taken back */
const audit = J(A.S.pkact || []); const text = q(audit); assert.ok(!/Cell sketch|<svg|strokes-json":"\[/.test(text.replace(/"fields"/g, '')), 'the log names the section and fields, not what is drawn');
const made2 = api('inker', 'create', 'drawings', { title: 'Undo me' }); const ev = run(`S.pkact.filter(e => e.ok && e.op === 'create' && e.target === 'drawings').map(e => e.id)`); assert.equal(run(`pkpUndo(${q(ev.at(-1))}).ok`), true, 'taking back a drawing a pack made'); assert.ok(!S().drawings.some(d => d.id === made2.id));

/* 8. removing the pack takes its kit with it, but never the drawings (they are the person's) */
const keep = api('inker', 'create', 'drawings', { title: 'Stays' }).id; A.__run("(() => { const r = S.packs.find(r => r.packId === 'inker'); r.state = 'removed'; })()"); assert.equal(run('drKits().length'), 0); assert.ok(S().drawings.some(d => d.id === keep), 'a drawing outlives its pack');

/* 9. a backup, a clone through JSON and a sync merge keep the kit and the drawings, and a bad kit is cleaned on the way in */
const snap = J(S()); assert.ok(snap.drawings.length > 0); const B = makeApp({ store: {}, indexedDB: fakeIndexedDB() }); B.__run(`(() => { const s = ${q({ ...snap, packs: snap.packs.map(r => ({ ...r, state: 'on', draw: r.packId === 'inker' ? { palettes: [{ id: 'p', name: 'P', colors: ['#111111', '#222222', '#333333', '#444444', 'oops'] }], stencils: 'bad' } : r.draw })) })}; Object.assign(S, s); migrate(S); })()`);
assert.equal(J(B.__run("drKits().find(k => k.packId === 'inker').palettes[0].colors.length")), 4, 'a damaged kit is cleaned when it loads'); assert.equal(B.__run("S.drawings.length") > 0, true);
console.log('drawpack: ok');
