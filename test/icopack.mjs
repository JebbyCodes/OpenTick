// OpenTick 0.10 icon packs (src/js/icopack.js): the SVG cleaner, what a pack may carry, choosing a set, added icons, removal, sync and the settings screen.
import assert from 'node:assert/strict';
import { makeApp, clock } from './harness.mjs';
const J = x => JSON.parse(JSON.stringify(x));
const parse = (A, o) => A.packParse(JSON.stringify(o));
const BOLD = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 4h8a4 4 0 0 1 0 8H6zM6 12h9a4 4 0 0 1 0 8H6z"/></svg>';
const PK = (over = {}) => ({ opentick: 'pack', format: 3, id: 'soft', name: 'Soft lines', version: '1.0.0', author: 'Ada',
  icons: [{ key: 'lines', name: 'Soft lines', style: 'stroke', weight: 1.5, replace: { bold: BOLD, plus: 'M12 5v14M5 12h14' }, add: { sprout: '<svg viewBox="0 0 24 24"><path d="M12 22V10"/><circle cx="12" cy="8" r="3"/></svg>', leaf: 'M2 22C2 12 8 4 20 2c0 12-8 18-18 20z' } }], ...over });
// every drawing that comes out is built from these pieces and nothing else
const SAFE = /^(?:<(?:path|circle|ellipse|rect|line|polyline|polygon)(?: [a-z-]+="[-A-Za-z0-9#.,%+ ()]*")*\/>|<g(?: [a-z-]+="[-A-Za-z0-9#.,%+ ()]*")*>|<\/g>)*$/;

/* ---------- 1. the cleaner ---------- */
{
  const A = makeApp(), S = s => { const r = A.icoSvg(s); return r && J(r); };
  // a normal icon comes out as the same drawing, without the wrapper
  let r = S(BOLD); assert.equal(r.v, '0 0 24 24'); assert.equal(r.b, '<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 4h8a4 4 0 0 1 0 8H6zM6 12h9a4 4 0 0 1 0 8H6z"/></g>'); assert.equal(r.cut, false, 'xmlns and sizes are not "something visible"');
  assert.deepEqual(S('M12 5v14M5 12h14'), { b: '<path d="M12 5v14M5 12h14"/>', v: '', cut: false }, 'bare path data is an icon');
  assert.equal(S('hello'), null); assert.equal(S(''), null); assert.equal(S(null), null); assert.equal(S(42), null); assert.equal(S('M0 0 <script>'), null, 'path data is path data only');
  // nothing that runs, loads or styles survives
  const hostile = [
    '<svg><script>alert(1)</script><path d="M0 0L5 5"/></svg>', '<svg onload="alert(1)"><path onclick="alert(1)" d="M0 0L5 5"/></svg>', '<svg><path d="M0 0L5 5" style="fill:red"/><style>*{x:y}</style></svg>',
    '<svg><a href="javascript:alert(1)"><path d="M0 0L5 5"/></a><path d="M1 1L4 4"/></svg>', '<svg><use href="#a"/><foreignObject><div/></foreignObject><image href="data:image/png;base64,AAAA"/><path d="M0 0L5 5"/></svg>',
    '<svg><path d="M0 0L5 5" fill="url(#g)" stroke="javascript:1"/></svg>', '<svg><path d="M0 0&#x4c;5 5"/><path d="M1 1L2 2"/></svg>', '<svg><g onload="x()"><path d="M0 0L5 5" id="a" class="b" data-x="y"/></g></svg>',
    '<svg><defs><linearGradient id="g"><stop/></linearGradient></defs><path d="M0 0L5 5" fill="url(#g)"/></svg>', '<svg><text>hi</text><path d="M0 0L5 5"/></svg>', '<svg><path d="M0 0L5 5"><animate attributeName="d" to="M9 9"/></path></svg>',
    '<svg><path d="M0 0L5 5"/><set attributeName="onclick" to="alert(1)"/></svg>', '<svg><path d="M0 0L5 5" transform="translate(javascript:alert(1))"/></svg>', '<svg><path d="M0 0 L5 5 z" filter="url(#f)" mask="url(#m)" clip-path="url(#c)"/></svg>',
  ];
  for (const h of hostile) { const o = S(h); assert.ok(o, h); assert.match(o.b, SAFE, h); assert.ok(!/script|on[a-z]+=|javascript|href|style|url\(|&|<text|<use|<image|animate|<a[ >]/i.test(o.b), h + ' -> ' + o.b); }
  assert.equal(S(hostile[5]).b, '<path d="M0 0L5 5"/>'); assert.equal(S(hostile[5]).cut, true, 'a colour that was dropped is reported');
  assert.equal(S(hostile[12]).b, '<path d="M0 0L5 5"/>', 'a transform that is not numbers is dropped');
  assert.equal(S('<svg><path d="M0 0L5 5" d="M9 9L1 1"/></svg>').b, '<path d="M0 0L5 5"/>', 'the first of a repeated attribute counts');
  assert.equal(S('<svg><g><path d="M0 0L5 5"/><image href="x"/></g><path d="M1 1L2 2"/></svg>').b, '<g><path d="M0 0L5 5"/></g><path d="M1 1L2 2"/>', 'what is allowed around a dropped part stays, in order');
  assert.equal(S('<svg><path d="M0 0L5 5" fill="#F00" stroke="currentColor"/><path /></svg>').b, '<path d="M0 0L5 5" fill="#F00" stroke="currentColor"/>', 'a path without a drawing is not kept');
  // whole drawings that are not a clean drawing are refused
  for (const bad of ['<svg><path d="M0 0"', '<svg><path d="M0 0L1 1"/></g></svg>', '<svg><g><path d="M0 0L1 1"/></svg>', '<?xml-stylesheet href="a"?><svg><path d="M0 0L1 1"/></svg>', '<!DOCTYPE svg [<!ENTITY x "y">]><svg><path d="M0 0L1 1"/></svg>', '<svg><![CDATA[x]]><path d="M0 0L1 1"/></svg>',
    '<SVG><path d="M0 0L1 1"/></SVG>', '<svg><script>if(a<b){}</script><path d="M0 0L1 1"/></svg>', '<svg:svg><path d="M0 0L1 1"/></svg:svg>', '<svg></svg>', '<svg><image href="data:image/png;base64,AAAA"/></svg>', '<div><path d="M0 0L1 1"/></div>', '<svg><text>x</text></svg>', '<svg/>',
    '<svg><path d="M0 0 L1 1"/>' + 'x'.repeat(7000) + '</svg>', '<svg>' + '<g>'.repeat(10) + '<path d="M0 0L1 1"/>' + '</g>'.repeat(10) + '</svg>', '<svg>' + '<path d="M0 0L1 1"/>'.repeat(201) + '</svg>'])
    assert.equal(S(bad), null, bad.slice(0, 70));
  // sizes and views
  assert.equal(S('<svg viewBox="0,0 16,16"><path d="M0 0L1 1"/></svg>').v, '0 0 16 16'); assert.equal(S('<svg viewBox="0 0 -1 5"><path d="M0 0L1 1"/></svg>').v, '', 'a viewBox that cannot be is ignored'); assert.equal(S('<svg viewBox="0 0 99999 9"><path d="M0 0L1 1"/></svg>').v, '');
  assert.equal(S('<svg width="32px" height="32"><path d="M0 0L1 1"/></svg>').v, '0 0 32 32', 'no viewBox: the width and height make one'); assert.equal(S('<svg><path d="M0 0L1 1"/></svg>').v, '');
  assert.equal(S('<svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><circle cx="12" cy="12" r="5"/></svg>').b, '<g fill="currentColor" stroke="none"><circle cx="12" cy="12" r="5"/></g>', 'what the svg itself says about colour is kept');
  assert.ok(S('<svg><rect x="1" y="1" width="5" height="5" rx="1"/><ellipse cx="1" cy="1" rx="2" ry="3"/><line x1="0" y1="0" x2="4" y2="4"/><polyline points="0,0 1,1"/><polygon points="0,0 1,1 2,0"/></svg>').b.length > 100, 'all the shapes');
  assert.equal(S('<svg><rect x="1" y="1"/><circle cx="1"/><line/></svg>'), null, 'shapes without their size or points draw nothing');
  // comments and the xml line are fine
  assert.equal(S('<?xml version="1.0"?><!-- made by hand --><svg><!-- x --><path d="M0 0L1 1"/></svg>').b, '<path d="M0 0L1 1"/>');
  // fuzz: wherever the text is damaged or stuffed, what comes out is only ever the safe pieces
  let seed = 12345; const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  const bits = ['<script>', '</script>', 'onload=', '"', "'", '<', '>', '/', '&#', 'javascript:', 'url(#a)', '<image ', '<style>', 'href=', ' d="M1 1"', '<g>', '</g>', '<path d="M0 0L1 1"/>', '<!--', '-->', '<![CDATA[', ' fill="red"', 'xlink:href="x"', '<use/>', '%', '\\', '{', '\u0000'];
  let accepted = 0;
  for (let k = 0; k < 4000; k++) {
    let t = [BOLD, hostile[rnd(hostile.length)], '<svg><g><path d="M1 2L3 4"/><circle cx="1" cy="1" r="2"/></g></svg>'][rnd(3)];
    for (let m = rnd(4) + 1; m > 0; m--) { const at = rnd(t.length + 1); t = rnd(3) === 0 ? t.slice(0, at) + t.slice(at + rnd(6)) : t.slice(0, at) + bits[rnd(bits.length)] + t.slice(at); }
    const o = A.icoSvg(t); if (o) { accepted++; assert.match(o.b, SAFE, t); assert.ok(o.b.length <= 3000); assert.ok(/^(?:|\d+(?:\.\d+)? \d+(?:\.\d+)? \d+(?:\.\d+)? \d+(?:\.\d+)?|-?\d.*)$/.test(o.v) || o.v === ''); }
  }
  assert.ok(accepted > 200, 'the fuzz really did feed it drawings that were accepted (' + accepted + ')');
}

/* ---------- 2. the stored form ---------- */
{
  const A = makeApp(), n = A.icoNorm;
  assert.deepEqual(J(n(undefined)), []); assert.deepEqual(J(n('x')), []); assert.deepEqual(J(n([null, 3, 'a'])), []); assert.deepEqual(J(n([{ key: 'a', name: 'A', replace: {}, add: {} }])), [], 'a set with nothing in it is not kept');
  const ok = J(n([{ key: 'My Set!', name: '<b>x</b> & "y"', style: 'fill', weight: 99, round: false, vb: '0 0 16 16', replace: { bold: { b: '<path d="M0 0L5 5"/>' }, 'Bad Name': { b: '<path d="M0 0"/>' }, plus: { b: '<script>alert(1)</script>' }, minus: 'M0 0', star: { b: '<path d="M1 1L9 9"/>', v: '0 0 32 32' } }, add: { leaf: { b: '<g onclick="x()"><path d="M3 3L4 4"/></g>' } } }]))[0];
  assert.equal(ok.key, 'myset'); assert.ok(!/[<>"&]/.test(ok.name), ok.name); assert.equal(ok.style, 'fill'); assert.equal(ok.weight, 3, 'the weight is held between 0.5 and 3'); assert.equal(ok.round, false); assert.equal(ok.vb, '0 0 16 16');
  assert.deepEqual(Object.keys(ok.replace).sort(), ['bold', 'star'], 'a bad name, a script and a bare string (not the stored shape) are all dropped'); assert.equal(ok.replace.star.v, '0 0 32 32'); assert.equal(ok.replace.bold.v, undefined);
  assert.deepEqual(J(ok.add), { leaf: { b: '<g><path d="M3 3L4 4"/></g>' } }, 'a stored drawing is read again: the handler is gone');
  assert.equal(J(n([{ name: 'w', weight: 'abc', replace: { a: { b: '<path d="M0 0L1 1"/>' } } }]))[0].weight, 2); assert.equal(J(n([{ name: 'w', weight: 0.1, replace: { a: { b: '<path d="M0 0L1 1"/>' } } }]))[0].weight, 0.5); assert.equal(J(n([{ name: 'w', weight: 1.3, replace: { a: { b: '<path d="M0 0L1 1"/>' } } }]))[0].weight, 1.25);
  // limits: three sets, three hundred drawings, 120 KB in all, unique keys
  const many = (c, k) => ({ key: k, name: k, replace: Object.fromEntries(Array.from({ length: c }, (_, i) => ['i' + i, { b: '<path d="M0 0L1 1"/>' }])) });
  assert.equal(n([many(1, 'a'), many(1, 'b'), many(1, 'c'), many(1, 'd')]).length, 3, 'three sets'); assert.equal(Object.keys(n([many(400, 'a')])[0].replace).length, 300, 'three hundred icons');
  assert.equal(new Set(n([many(1, 'a'), many(1, 'a'), many(1, 'a')]).map(x => x.key)).size, 3, 'every key is different');
  const fat = { key: 'fat', name: 'fat', replace: Object.fromEntries(Array.from({ length: 200 }, (_, i) => ['i' + i, { b: `<path d="M0 0${'L1 1'.repeat(260)}"/>` }])) }; const tot = J(n([fat, { ...fat, key: 'fat2' }, { ...fat, key: 'fat3' }])).reduce((s, x) => s + Object.values(x.replace).reduce((t, o) => t + o.b.length, 0), 0); assert.ok(tot <= 123000, 'the pack is held to about 120 KB of drawings: ' + tot);
  // the setting that names a set
  assert.equal(A.icoSetNorm('soft/lines'), 'soft/lines'); for (const b of ['', null, 5, 'a', 'a/', '/b', 'A/b', 'a b/c', 'a/b/c', 'x'.repeat(41) + '/a', '<s>/a']) assert.equal(A.icoSetNorm(b), '', String(b));
}

/* ---------- 3. reading a pack ---------- */
{
  const A = makeApp(), r = parse(A, PK()), p = J(r.pack);
  assert.equal(r.warnings.length, 0, r.warnings.join('|')); assert.equal(p.icons.length, 1); assert.equal(p.sections.length, 0, 'a pack of only icons has no section'); assert.equal(p.icons[0].weight, 1.5);
  assert.deepEqual(Object.keys(p.icons[0].replace), ['bold', 'plus']); assert.deepEqual(Object.keys(p.icons[0].add), ['sprout', 'leaf']); assert.equal(p.icons[0].replace.plus.b, '<path d="M12 5v14M5 12h14"/>'); assert.equal(A.packFormatNeeded(r.pack), 3);
  assert.ok(!p.permissions, 'drawings are inert: an icon pack asks for no permission'); assert.deepEqual(J(A.packExtras(r.pack)), { extra: ['1 icon set'] });
  // what is refused is named
  const bad = parse(A, PK({ icons: [{ name: 'Mixed', replace: { bold: BOLD, 'a b': 'M0 0L1 1', big: 'M' + '1 '.repeat(4000), pic: 'data:image/png;base64,iVBORw0KGgo=', png: '<img src="x.png">', gone: '<svg><script>x</script></svg>', fancy: '<svg><path d="M0 0L5 5" fill="url(#g)"/></svg>', nothere: 'M0 0L1 1' }, add: { ok: 'M0 0L9 9' } }] }));
  const w = bad.warnings.join('\n'); assert.match(w, /5 icons of “Mixed” could not be used/); assert.match(w, /not pictures, scripts or styles/); assert.match(w, /1 icon of “Mixed” had parts removed/); assert.match(w, /redraws 2 icons OpenTick does not use \(fancy, nothere\)/);
  assert.deepEqual(Object.keys(J(bad.pack.icons[0].replace)).sort(), ['bold', 'fancy', 'nothere']); assert.deepEqual(Object.keys(J(bad.pack.icons[0].add)), ['ok']);
  assert.match(parse(A, PK({ icons: 'bold', sections: [{ name: 'S', fields: [{ key: 'a', name: 'A', type: 'text' }], entries: [] }] })).warnings.join(), /should be a list of icon sets/); assert.throws(() => parse(A, PK({ icons: [{ name: 'X', replace: { a: 'hello' } }] })), /nothing in it that OpenTick can use/);
  assert.match(parse(A, PK({ icons: [{ name: 'X', replace: 'bold', add: { a: 'M0 0L1 1' } }] })).warnings.join(), /“replace” of the icon set “X” should be a list/);
  assert.match(parse(A, PK({ icons: [{ name: 'X', style: 'neon', add: { a: 'M0 0L1 1' } }] })).warnings.join(), /should be "stroke" or "fill"/);
  assert.match(parse(A, PK({ icons: Array.from({ length: 5 }, (_, i) => ({ key: 'k' + i, name: 'S' + i, add: { a: 'M0 0L1 1' } })) })).warnings.join(), /first 3 icon sets/);
  assert.match(parse(A, PK({ icons: [{ name: 'X', add: Object.fromEntries(Array.from({ length: 310 }, (_, i) => ['i' + i, 'M0 0L1 1'])) }] })).warnings.join(), /300 icons; 10 more were left out/);
  // next to sections and themes
  const both = parse(A, PK({ sections: [{ name: 'Books', fields: [{ key: 'a', name: 'A', type: 'text' }], entries: [] }], themes: [{ name: 'T', vars: { '--bg': '#111111', '--text': '#eeeeee', '--acc': '#ff8800' } }] })); assert.equal(both.pack.sections.length, 1); assert.equal(both.pack.themes.length, 1); assert.equal(both.pack.icons.length, 1);
}

/* ---------- 4. installing, choosing, adding, removing ---------- */
{
  const A = makeApp(), draw = (n, s) => A.__run(`ic(${JSON.stringify(n)}, ${s || 18})`), def = draw('bold');
  assert.match(def, /stroke-width="2"/); assert.equal(A.__run('ICX.map'), null, 'nothing is changed until a pack is here');
  const res = A.packInstall(parse(A, PK()).pack); assert.deepEqual(J(res.extra), ['1 icon set']); const rec = A.pksRec('soft'); assert.equal(rec.ico.length, 1); assert.equal(rec.format, 3);
  // added icons are there at once (named by their pack), the app's own are untouched until the set is chosen
  assert.ok(A.__run("!!IC['soft.sprout'] && !!IC['soft.leaf']")); assert.equal(draw('bold'), def, 'installing a set does not choose it'); assert.match(draw('soft.sprout'), /<circle cx="12" cy="8" r="3"\/>/); assert.match(draw('soft.leaf'), /<path d="M2 22C2 12/);
  assert.match(A.iconAny('soft.sprout', 20), /<svg class="ic" width="20"/, 'a task can wear an added icon');
  // the picker offers them under the pack
  const grid = A.iconGridHtml('', '#000'); assert.match(grid, /Icons · Soft lines/); assert.match(grid, /data-i="soft\.sprout"/); assert.match(grid, /title="sprout"/);
  // choose the set: the icons are redrawn, in the set's own weight, everywhere ic() is used
  A.prefSet('iconSet', 'soft/lines'); const b = draw('bold', 30); assert.match(b, /width="30" height="30"/); assert.match(b, /stroke-width="1.5"/); assert.match(b, /d="M6 4h8a4 4 0 0 1 0 8H6zM6 12h9/); assert.match(draw('plus'), /d="M12 5v14M5 12h14"/); assert.match(draw('star'), /stroke-width="2"/, 'an icon the set does not redraw stays as it was');
  assert.match(A.mdToolbar('x'), /M6 4h8a4 4 0 0 1 0 8H6zM6 12h9/, 'the Bold button of the notes toolbar is one of them'); assert.match(A.__run("S.settings.iconSet"), /soft\/lines/);
  assert.equal(A.__run('JSON.stringify(Object.keys(PREF_SYNC).includes("iconSet") && PREF_SYNC.iconSet)'), 'null', 'the choice syncs, whole');
  // the same drawing in a filled set, with its own view box
  A.packInstall(parse(A, PK({ version: '1.1.0', icons: [{ key: 'lines', name: 'Soft lines', style: 'fill', viewBox: '0 0 16 16', replace: { bold: '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="8"/></svg>', plus: 'M8 2v12' } }] })).pack);
  const f = draw('bold'); assert.match(f, /viewBox="0 0 32 32"/); assert.match(f, /fill="currentColor" stroke="none"/); assert.match(draw('plus'), /viewBox="0 0 16 16"/); assert.equal(A.pksRec('soft').ico.length, 1, 'updating changes the pack; it does not add a second copy of it');
  assert.ok(A.__run("!IC['soft.sprout']"), 'icons the new version no longer has are gone from the picker'); assert.equal(A.iconAny('soft.sprout', 20), '', 'and a task that kept one shows nothing (not its name)'); assert.equal(A.listIcon({ icon: 'soft.sprout' }, 18).includes('soft.sprout'), false);
  assert.equal(A.__run('isEmojiIcon("soft.sprout")'), false); assert.equal(A.__run('isEmojiIcon("🙂")'), true); assert.equal(A.__run('isEmojiIcon("a.b")'), false, 'a text shaped like an added icon is treated as one, never as an emoji');
  // switched off: back to OpenTick's own icons, and back again
  A.pksSetState('soft', 'disabled'); A.icoSync(); assert.equal(draw('bold'), def); assert.equal(A.__run('ICX.map'), null); A.pksSetState('soft', 'installed'); A.icoSync(); assert.match(draw('bold'), /viewBox="0 0 32 32"/);
  // removed: gone; deleting the data also forgets the choice
  A.pksSetState('soft', 'removed'); A.icoSync(); assert.equal(draw('bold'), def); assert.equal(A.S.settings.iconSet, 'soft/lines', 'removing a pack leaves the choice (it may come back)'); A.pksSetState('soft', 'installed'); A.icoSync(); assert.match(draw('bold'), /viewBox="0 0 32 32"/);
  await A.pksRemove('soft', true); A.icoSync(); assert.equal(A.S.settings.iconSet, ''); assert.equal(draw('bold'), def);
}

/* ---------- 5. what arrives from elsewhere is cleaned ---------- */
{
  const A = makeApp(); A.packInstall(parse(A, PK()).pack);
  const m = J(A.migrate({ v: 1, tasks: [], notes: [], settings: { iconSet: '../../etc/passwd' }, packs: [{ id: 'pk-evil', packId: 'evil', name: 'Evil', version: '1', ico: [{ key: 'x', name: 'X', replace: { bold: { b: '<script>alert(1)</script><path d="M0 0L9 9" onclick="x()"/>' }, plus: { b: 5 }, '__proto__': { b: '<path d="M1 1L2 2"/>' } }, add: { a: { b: '<image href="https://evil/x.png"/>' } } }, 'junk', { replace: [] }] }] }));
  assert.equal(m.settings.iconSet, '', 'a set name that is not "pack/key" is dropped'); const ev = m.packs.find(r => r.packId === 'evil'); assert.equal(ev.ico.length, 1); assert.deepEqual(Object.keys(ev.ico[0].replace), ['bold']); assert.equal(ev.ico[0].replace.bold.b, '<path d="M0 0L9 9"/>'); assert.deepEqual(ev.ico[0].add, {});
  // a record from another device through the real merge: icon sets arrive with the pack, the choice arrives as a preference
  clock.t += 5000; const snap = J(A.snapshot()), prefs = snap.prefs.filter(r => r.id !== 'pf-iconSet'); prefs.push({ id: 'pf-iconSet', key: 'iconSet', value: 'soft/lines', u: clock.t + 10 }); snap.prefs = prefs;
  const B = makeApp(); B.applyMerged(B.mergeData(J(B.snapshot()), snap)); assert.equal(B.S.settings.iconSet, 'soft/lines'); assert.equal(B.pksRec('soft').ico[0].replace.bold.b.includes('M6 4h8'), true); B.icoSync(); assert.match(B.__run("ic('bold')"), /M6 4h8/, 'the other device draws the same');
  const evil = J(A.snapshot()); evil.prefs = evil.prefs.filter(r => r.id !== 'pf-iconSet'); evil.prefs.push({ id: 'pf-iconSet', key: 'iconSet', value: { x: 1 }, u: clock.t + 99 }); evil.packs.find(r => r.packId === 'soft').ico[0].add.leaf.b = '<svg onload="x()"><path d="M0 0L1 1"/></svg>'; evil.packs.find(r => r.packId === 'soft').u = clock.t + 99;
  const C = makeApp(); C.applyMerged(C.mergeData(J(C.snapshot()), evil)); assert.equal(C.S.settings.iconSet, '', 'a hostile preference record is cleaned'); assert.ok(!JSON.stringify(C.pksRec('soft').ico).includes('onload'), 'and a hostile icon cannot come in through a pack record');
}

/* ---------- 6. the install screen and the settings screen ---------- */
{
  const A = makeApp(), pack = parse(A, PK({ name: '<img src=x onerror=alert(1)>', icons: [{ key: 'a', name: '<b>Bold</b>', replace: { bold: BOLD }, add: { sprout: 'M0 0L9 9' } }] })).pack;
  const rows = A.icoRows(pack); assert.match(rows, /<svg class="ic"/); assert.match(rows, /Icon set · redraws 1 icon · adds 1 icon to the picker/); assert.ok(!/<b>Bold<\/b>/.test(rows), 'names are escaped'); assert.ok(!rows.includes('<img'));
  assert.match(A.icoPlan(pack).join('|'), /^New icon set: “b Bold \/b”$/, 'a new set is named (and its name had no markup to begin with)');
  A.packInstall(pack); const v2 = parse(A, PK({ version: '2', icons: [{ key: 'a', name: 'Bold', replace: { bold: BOLD, plus: 'M0 0L1 1' }, add: { sprout: 'M0 0L9 9' } }, { key: 'b', name: 'Other', add: { x: 'M0 0L1 1' } }] })).pack;
  const plan = A.icoPlan(v2).join('|'); assert.match(plan, /The icon set “Bold” changed \(2 → 3 icons\)/); assert.match(plan, /New icon set: “Other”/);
  const v3 = parse(A, PK({ version: '3', icons: [{ key: 'b', name: 'Other', add: { x: 'M0 0L1 1' } }] })).pack; assert.match(A.icoPlan(v3).join('|'), /is not in this version any more/);
  // settings
  const A0 = makeApp(); assert.match(A0.icoSettingsHtml(), /Icon packs from the library/, 'with no set to choose there is no chooser'); assert.ok(!/data-pf="iconSet"/.test(A0.icoSettingsHtml())); assert.ok(!/ico-prev/.test(A0.icoSettingsHtml()));
  assert.match(A.icoSettingsHtml(), /&lt;img src=x onerror=alert\(1\)&gt;/, 'the name of the pack is escaped in the chooser'); assert.ok(!A.icoSettingsHtml().includes('<img'));
  const A2 = makeApp(); A2.packInstall(parse(A2, PK({ icons: [{ key: 'lines', name: '<i>Soft</i>', replace: { bold: BOLD }, add: {} }], name: 'Pack <1>' })).pack);
  const h = A2.icoSettingsHtml(); assert.match(h, /data-pf="iconSet"/); assert.match(h, /OpenTick’s own icons/); assert.match(h, /value="soft\/lines"/); assert.ok(!h.includes('<i>Soft</i>'), 'a set name is escaped'); assert.match(h, /class="ico-prev"/);
  A2.prefSet('iconSet', 'gone/x'); assert.match(A2.icoSettingsHtml(), /Not installed on this device/); assert.match(A2.icoSettingsHtml(), /not installed on this device, so OpenTick’s own icons are used here/);
  A2.els['#icosec'] = { parentNode: {}, replaceWith() {} }; A2.icoRefresh();
}
console.log('icon pack tests passed (cleaner, fuzz, stored form, reading, choosing, adding, removing, sync, screens)');
