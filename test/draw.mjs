// Drawings (src/js/draw.js, drawio.js): the validator, the record, SVG out and back in, Markdown with drawings in and out, sync and migration.
import assert from 'node:assert/strict';
import { makeApp } from './harness.mjs';
const J = o => JSON.parse(JSON.stringify(o)), q = JSON.stringify;
const A = makeApp(); A.__run('toast = () => {}; renderMain = () => {};');
const run = c => J(A.__run(c));

/* 1. the validator: nothing that did not come from the editor is trusted */
const clean = run(`drClean([
  { k: 'pen', c: '#F00', w: 4, p: [0, 0, 10, 10, 20, 5], q: [0.2, 0.9, 0.5] },
  { k: 'pen', c: 'red', w: 99999, p: [0, 0, 1, 1] },
  { k: 'rect', c: '#00ff00', f: '#abc', p: [10, 10, 50, 40] },
  { k: 'line', p: [1, 2] }, { k: 'script', p: [1, 2, 3, 4] }, { k: 'text', t: '<b>hi</b>', p: [5, 5], s: 20, c: '#000' }, { k: 'pen', p: [NaN, 1, 2, 3, 4, 5] }, 'x', null,
  { k: 'pen', stride: 3, p: [1, 1, 0.1, 2, 2, 0.9, 3, 3, 0.4], c: '#112233' }
])`);
assert.equal(clean[0].c, '#ff0000', 'a short colour is widened'); assert.deepEqual(clean[0].q, [0.2, 0.9, 0.5]); assert.equal(clean[1].c, '#000000', 'a bad colour becomes black'); assert.equal(clean[1].w, 200, 'a width is capped');
assert.equal(clean[2].f, '#aabbcc'); assert.equal(clean.filter(s => s.k === 'line' || s.k === 'script').length, 0, 'a line with one end and an unknown kind are dropped');
assert.equal(clean.find(s => s.k === 'text').t, '<b>hi</b>', 'text is kept as text (it is escaped where it is shown)'); assert.equal(clean.length, 6, 'the point list with a NaN keeps its good points: ' + clean.length);
const st3 = clean[clean.length - 1]; assert.deepEqual(st3.p, [1, 1, 2, 2, 3, 3]); assert.deepEqual(st3.q, [0.1, 0.9, 0.4], 'x, y, pressure triples');
assert.equal(run('drClean(null)'), null); assert.equal(run('drClean([{k:"pen",p:[0,0,1,1]}], { strokes: 1 }).length'), 1);
assert.equal(run('drClean(Array.from({length: 50}, () => ({k:"pen",p:[0,0,1,1]})), { strokes: 10 }).length'), 10, 'the limits of a pack are kept');

/* 2. a drawing record */
const d = run(`(() => { const d = drNew({ name: 'Plan', w: 600, h: 400, bg: 'grid', paper: '#fffbe6', strokes: [{ k: 'pen', c: '#1d2021', w: 3, p: [10, 10, 100, 80, 200, 20] }, { k: 'ellipse', c: '#e5484d', p: [50, 50, 150, 120], f: '#fadddd' }, { k: 'text', c: '#000', p: [30, 200], t: 'A & B <1>', s: 24 }] }); drAdd(d); return d; })()`);
assert.ok(/^dw-/.test(d.id) && d.w === 600 && d.bg === 'grid' && d.paper === '#fffbe6' && d.strokes.length === 3);
assert.equal(run('S.drawings.length'), 1); assert.equal(run('drNew({ w: 3, h: 999999 }).w'), 16, 'a size is kept in range'); assert.equal(run('drNew({ w: 3, h: 999999 }).h'), 8000);
const dn = run('drNormalise({ id: "dw-x1", name: "x".repeat(500), strokes: [{ k: "pen", p: [0,0,5,5] }, { k: "bad" }], img: "javascript:alert(1)", bg: "weird", paper: "nope" })');
assert.equal(dn.name.length, 80); assert.equal(dn.strokes.length, 1); assert.equal(dn.img, undefined, 'a picture that is not a data: image is dropped'); assert.equal(dn.bg, 'plain'); assert.equal(dn.paper, '#ffffff');

/* 3. SVG out and back in */
const svg = A.__run(`drToSvg(S.drawings[0])`);
assert.ok(/^<\?xml/.test(svg) && svg.includes('viewBox="0 0 600 400"') && svg.includes('<metadata id="opentick-drawing">'), 'a standalone SVG with the drawing inside it');
assert.ok(!/<script|onload=|javascript:/i.test(svg) && svg.includes('A &amp; B &lt;1&gt;'), 'text is escaped in the picture');
assert.ok(svg.includes('<rect width="600" height="400" fill="#fffbe6"/>') && svg.includes('stroke-opacity="0.12"'), 'paper and grid lines');
const back = run(`(() => { const x = drFromSvg(${q(svg)}, 'copy'); return x; })()`);
assert.equal(back.name, 'Plan'); assert.equal(back.strokes.length, 3); assert.deepEqual(back.strokes.map(s => s.k), ['pen', 'ellipse', 'text']); assert.equal(back.strokes[2].t, 'A & B <1>', 'its own file comes back whole and editable'); assert.notEqual(back.id, d.id, 'a new record');
assert.ok(!run(`drToSvg(S.drawings[0], { meta: false })`).includes('opentick-drawing'), 'the editable data can be left out');
// any other SVG: a picture to draw over, made safe
const foreign = '<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]><svg xmlns="http://www.w3.org/2000/svg" width="320" height="200"><title>Diagram</title><script>alert(1)</script><rect width="10" height="10" onclick="x()" fill="url(http://evil/x)"/><image href="https://evil/a.png"/><foreignObject><div>hi</div></foreignObject></svg>';
const f = run(`drFromSvg(${q(foreign)})`); assert.equal(f.strokes.length, 0); assert.equal(f.w, 320); assert.equal(f.name, 'Diagram'); assert.ok(/^data:image\/svg\+xml;base64,/.test(f.img) && f.lock === true, 'kept as a locked picture');
const text = Buffer.from(f.img.split(',')[1], 'base64').toString(); assert.ok(!/<script|onclick|foreignObject|DOCTYPE|ENTITY|evil|file:\/\//i.test(text), 'what could run or load is taken out: ' + text);
assert.equal(run('drFromSvg("not an svg")'), null);
// damaged data inside our own file falls back to the picture
const damaged = svg.replace(/<metadata[\s\S]*?<\/metadata>/, '<metadata id="opentick-drawing">{nope</metadata>'); assert.ok(run(`drFromSvg(${q(damaged)})`).img, 'damaged data shows the picture instead');

/* 4. Markdown */
const id = d.id, md = `# Title\n\nSee below.\n\n![Plan](ot-drawing:${id})\n\nThe end. ![](ot-drawing:dw-missing)\n`;
assert.deepEqual(run(`drRefs(${q(md)})`), [id, 'dw-missing']);
const html = A.__run(`md(${q(md)})`); assert.ok(html.includes('class="dw-emb"') && html.includes(`data-dw="${id}"`) && html.includes('<svg class="dw-svg dw-e"') && html.includes('class="dw-blk"'), 'shown as the picture, a block when on its own line');
assert.ok(html.includes('dw-emb miss'), 'a drawing that is not here yet says so'); assert.ok(!html.includes('ot-drawing:'), 'the reference itself is not shown');
const out = run(`drMdOut(${q(md)}, 'data', 'x')`); assert.equal(out.count, 1); assert.equal(out.missing, 1); assert.ok(/!\[Plan\]\(data:image\/svg\+xml;base64,[A-Za-z0-9+/=]+\)/.test(out.md) && !out.md.includes('ot-drawing:'), 'one file: the picture inside the line');
const outF = run(`drMdOut(${q(md)}, 'files', 'note-drawings')`); assert.equal(outF.files.length, 1); assert.equal(outF.files[0].name, 'note-drawings/plan.svg'); assert.ok(outF.md.includes('![Plan](note-drawings/plan.svg)') && outF.files[0].data.includes('opentick-drawing'), 'a folder of .svg files');
// ... and back in, both ways
const before = run('S.drawings.length');
const inData = run(`drMdIn(${q(out.md)})`); assert.equal(inData.ids.length, 1); assert.ok(inData.md.includes(`![Plan](ot-drawing:${inData.ids[0]})`)); assert.equal(run(`drById(${q(inData.ids[0])}).strokes.length`), 3, 'the editable drawing comes back from a picture inside a Markdown file');
const inFiles = run(`drMdIn(${q(outF.md)}, p => p === 'note-drawings/plan.svg' ? ${q(outF.files[0].data)} : null)`); assert.equal(inFiles.ids.length, 1);
assert.equal(run(`drMdIn('![a](https://example.com/x.svg) ![b](pic.png) ![c](missing.svg)', () => null).ids.length`), 0, 'pictures from the web, other formats and files not given stay as they were');
assert.equal(run('S.drawings.length'), before + 2);

/* 5. a note with drawings (import of a folder and of an SVG on its own) */
const nb = run('S.notes.length'); const made = run(`drImportFiles([{ name: 'one.svg', text: ${q(svg)} }]).map(n => ({ title: n.title, body: n.body }))`);
assert.equal(made.length, 1); assert.equal(made[0].title, 'Plan'); assert.ok(/^!\[\]\(ot-drawing:dw-/.test(made[0].body)); assert.equal(run('S.notes.length'), nb + 1);
const made2 = run(`drImportFiles([{ name: 'folder/n.md', text: ${q('# Trip\n\n![map](pics/map.svg)\n')} }, { name: 'folder/pics/map.svg', text: ${q(svg)} }]).map(n => ({ title: n.title, body: n.body }))`);
assert.equal(made2.length, 1); assert.equal(made2[0].title, 'Trip'); assert.ok(/!\[map\]\(ot-drawing:dw-/.test(made2[0].body), 'a .zip of Markdown and pictures');
assert.ok(run('drUnused().length') >= 2, 'drawings no note shows are found (and kept)');

/* 6. settings and sync */
assert.equal(run('drCfgNorm({ pressure: 500, smooth: -4, eraser: "x", barrel: "x", color: "red", recent: ["#123456", "#123456", "bad"] }).pressure'), 100); const cfg = run('drCfgNorm({ smooth: -4, eraser: "x", barrel: "x", color: "red", recent: ["#123456", "#123456", "bad"] })');
assert.equal(cfg.smooth, 0); assert.equal(cfg.eraser, 'stroke'); assert.equal(cfg.barrel, 'eraser'); assert.equal(cfg.color, ''); assert.deepEqual(cfg.recent, ['#123456']);
assert.deepEqual(run('PREF_SYNC.draw'), { not: ['view', 'adapt'] }, 'the page look is a choice of each screen: the pen settings sync, the look does not'); assert.ok(run('COLL.includes("drawings")'));
// settings and drawings survive a load (migrate) and a bad record cannot break it
A.__run(`S.drawings.push({ id: 'dw-bad', strokes: 'nope', w: 'x' }); S.settings.draw = { pressure: 9999 }; migrate(S);`);
assert.equal(run('S.settings.draw.pressure'), 100); assert.equal(run('drById("dw-bad").strokes.length'), 0); assert.equal(run('drById("dw-bad").w'), 1200);

/* light and dark: a page LOOKS different, the drawing is never changed (draw.js: drShownPaper, drHardToSee, drChrome) */
assert.equal(run('drContrast("#000000", "#ffffff")'), 21); assert.equal(run('drContrast("#777777", "#777777")'), 1);
assert.equal(run('drParseColor("rgb(28, 28, 30)")'), '#1c1c1e'); assert.equal(run('drParseColor("color(srgb 1 1 1)")'), '#ffffff'); assert.equal(run('drParseColor("rgba(0, 0, 0, 0)")'), '', 'a transparent colour is not a colour'); assert.equal(run('drParseColor("#FFF")'), '#ffffff');
for (const p of ['#ffffff', '#fffbe6', '#eef1f6', '#f4a62a', '#7c828d']) { const sh = run(`drShownPaper(${q(p)}, "dark")`); assert.ok(run(`drLum(${q(sh)})`) < 0.18, p + ' is shown dark'); assert.equal(run(`drShownPaper(${q(p)}, "light")`), p, 'light shows the paper as saved'); }
for (const p of ['#1c1c1e', '#000000', '#2b2d31']) assert.equal(run(`drShownPaper(${q(p)}, "dark")`), p, 'a paper that is dark already is left alone');
assert.equal(run('drShownPaper("", "dark")'), '', 'transparent stays transparent: the backdrop shows through');
assert.equal(run('drViewOf("follow", true)'), 'dark'); assert.equal(run('drViewOf("follow", false)'), 'light'); assert.equal(run('drViewOf("dark", false)'), 'dark'); assert.equal(run('drViewOf("light", true)'), 'light');
assert.equal(run('drCfgNorm({ view: "sepia" }).view'), 'light', 'the default is the paper as saved: nothing changes until a person asks'); assert.equal(run('drCfgNorm({}).adapt'), false, 'the outline is opt-in');
// near-black and near-white ink: found on the page as shown, never recoloured, a halo only when asked
assert.equal(run('drHardToSee({ k: "pen", c: "#1d2021", o: 1 }, "#1c1c1e")'), true); assert.equal(run('drHardToSee({ k: "pen", c: "#1d2021", o: 1 }, "#ffffff")'), false);
assert.equal(run('drHardToSee({ k: "pen", c: "#ffffff", o: 1 }, "#ffffff")'), true); assert.equal(run('drHardToSee({ k: "pen", c: "#ffffff", o: 1 }, "#1c1c1e")'), false);
assert.equal(run('drHardToSee({ k: "pen", c: "#e5484d", o: 0.1 }, "#ffffff")'), true, 'a faint stroke is hard to see however bright its colour');
assert.equal(run('drHaloFor({ c: "#1d2021" })'), '#ffffff'); assert.equal(run('drHaloFor({ c: "#fafafa" })'), '#000000');
const lookD = run(`(() => { const d = drNew({ name: 'Look', w: 300, h: 200, bg: 'grid', paper: '#ffffff', strokes: [{ k: 'pen', c: '#1d2021', w: 3, p: [10, 10, 100, 80] }, { k: 'pen', c: '#e5484d', w: 3, p: [10, 50, 100, 20] }, { k: 'text', c: '#1d2021', s: 20, t: 'hi', p: [20, 120] }] }); drAdd(d); return d.id; })()`);
const lookBefore = run(`JSON.stringify(drById(${q(lookD)}))`), lookFile = run(`drToSvg(drById(${q(lookD)}))`);
const light = run(`drSvgInline(drById(${q(lookD)}), { look: { view: 'light', adapt: false } })`), dark = run(`drSvgInline(drById(${q(lookD)}), { look: { view: 'dark', adapt: false } })`), darkA = run(`drSvgInline(drById(${q(lookD)}), { look: { view: 'dark', adapt: true } })`);
assert.ok(light.includes('fill="#ffffff"') && !dark.includes('<rect width="300" height="200" fill="#ffffff"'), 'a dark look shows the paper dark'); assert.ok(dark.includes('stroke="#1d2021"'), 'the ink keeps the colour it was drawn in');
assert.ok(!dark.includes('stroke-width="6"') && darkA.includes('stroke="#ffffff" stroke-width="6"'), 'the halo is only there when the outline is on'); assert.equal((darkA.match(/stroke-width="6"/g) || []).length, 1, 'one halo for the one stroke that is hard to see, not for the red one'); assert.ok(darkA.includes('<text stroke="#ffffff"'), 'text gets its halo too');
assert.equal(run(`drSvgInline(drById(${q(lookD)}), { look: null })`).includes('stroke-width="6"'), false);
assert.equal(run(`drToSvg(drById(${q(lookD)}))`), lookFile, 'a file is the same whatever the page look is'); A.__run(`S.settings.draw.view = 'dark'; S.settings.draw.adapt = true;`);
assert.equal(run(`drToSvg(drById(${q(lookD)}))`), lookFile, 'an export is theme-neutral, also with the dark look and the outline on'); assert.equal(run(`JSON.stringify(drById(${q(lookD)}))`), lookBefore, 'showing a drawing dark never changes the drawing (so sync carries nothing of it)');
assert.notEqual(run(`drSvgInline(drById(${q(lookD)}))`), light, 'what is shown follows the look of this device'); A.__run(`S.settings.draw.view = 'light'; S.settings.draw.adapt = false;`);
// the editor's own marks read at 3:1 or more on every paper, in both looks
for (const p of ['#ffffff', '#fffbe6', '#eef1f6', '#1c1c1e', '#000000']) for (const v of ['light', 'dark']) { const sh = run(`drShownPaper(${q(p)}, ${q(v)})`), c = run(`drChrome(${q(sh)})`); for (const k of ['acc', 'ring', 'edge']) assert.ok(run(`drContrast(${q(c[k])}, ${q(sh)})`) >= 3, `${k} on ${p} (${v}) is ${run(`drContrast(${q(c[k])}, ${q(sh)})`)}`); }
// the page edge reads against the desk AND the paper, whatever mix of light and dark they are
for (const desk of ['#ebebec', '#3a3834', '#000000', '#ffffff', '#1c1c1c']) for (const paper of ['#ffffff', '#1c1c1e', '#fffbe6']) { const e = run(`drChrome(${q(paper)}, ${q(desk)}).edge`); assert.ok(run(`drContrast(${q(e)}, ${q(paper)})`) >= 3 && run(`drContrast(${q(e)}, ${q(desk)})`) >= 3, `edge ${e} on ${paper} / ${desk}`); }
console.log('draw look: ok');
console.log('draw: ok');
