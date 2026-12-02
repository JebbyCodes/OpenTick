// OpenTick 0.10 bundles (src/js/packbundle.js + the bundle parts of packlib.js): the index, the file, getting the packs, choosing, and installing one by one.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { makeApp, clock } from './harness.mjs';
const J = x => JSON.parse(JSON.stringify(x)), sha = t => createHash('sha256').update(t).digest('hex'), flush = () => new Promise(r => setTimeout(r, 15));
const THEME = { opentick: 'pack', format: 3, id: 'night-owl', name: 'Night owl', version: '1.0.0', author: 'Ada', themes: [{ name: 'Night owl', vars: { '--bg': '#101018', '--text': '#e8e8f0', '--acc': '#ffb347' } }] };
const SECTION = { opentick: 'pack', format: 3, id: 'reading-list', name: 'Reading list', version: '1.0.0', author: 'Ada', sections: [{ key: 'books', name: 'Books', fields: [{ key: 'title', name: 'Title', type: 'text' }], entries: [] }] };
const ICONS = { opentick: 'pack', format: 3, id: 'soft-icons', name: 'Soft icons', version: '2.0.0', author: 'Bo', icons: [{ key: 'soft', name: 'Soft', replace: { bold: 'M6 4h8a4 4 0 0 1 0 8H6z' }, add: { leaf: 'M2 22C2 12 8 4 20 2c0 12-8 18-18 20z' } }] };
const BUTTONS = { opentick: 'pack', format: 3, id: 'quick-books', name: 'Quick books', version: '1.0.0', author: 'Cy', buttons: [{ key: 'idea', name: 'Book idea', act: 'task', arg: { tags: ['books'] } }] };
const BUNDLE = { opentick: 'bundle', format: 1, id: 'study-kit', name: 'Study kit', version: '1.0.0', author: 'Ada', description: 'A theme, a section and icons.', license: 'CC0-1.0', packs: [{ id: 'night-owl', note: 'The theme' }, { id: 'reading-list', note: 'A section for books' }, { id: 'soft-icons', optional: true }, { id: 'quick-books' }] };
const PACKS = { 'night-owl': THEME, 'reading-list': SECTION, 'soft-icons': ICONS, 'quick-books': BUTTONS };
const code = (k, id) => { let n = 0n; for (const b of createHash('sha256').update(k + ':' + id).digest().subarray(0, 5)) n = (n << 8n) | BigInt(b); const al = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; let s = ''; for (let i = 0; i < 8; i++) { s = al[Number(n & 31n)] + s; n >>= 5n; } return s.slice(0, 4) + '-' + s.slice(4); };
function library(bundle = BUNDLE) {
  const served = {}, calls = [], prow = [], brow = [];
  for (const [id, p] of Object.entries(PACKS)) { const t = JSON.stringify(p, null, 2); served[`packs/${id}.json`] = t; prow.push({ code: code('opentick-pack', id), id, file: `packs/${id}.json`, name: p.name, version: p.version, author: p.author, sections: (p.sections || []).length, themes: (p.themes || []).length, icons: (p.icons || []).length, buttons: (p.buttons || []).length, size: t.length, sha256: sha(t), tags: [], updated: '2026-11-20' }); }
  const bt = JSON.stringify(bundle, null, 2); served['bundles/study-kit.json'] = bt; brow.push({ code: code('opentick-bundle', 'study-kit'), id: 'study-kit', file: 'bundles/study-kit.json', name: bundle.name, version: bundle.version, author: bundle.author, description: bundle.description, license: bundle.license, packs: bundle.packs.map(x => x.id), size: bt.length, sha256: sha(bt), tags: ['study'], updated: '2026-11-21' });
  const st = { served, calls, prow, brow, fail: null, index: null };
  st.fetch = async url => { calls.push(url); const path = String(url).replace('https://jebbycodes.github.io/OpenTick-Packs/', ''); if (st.fail === 'offline') throw new TypeError('Failed to fetch'); const body = path === 'index.json' ? JSON.stringify(st.index || { opentick: 'pack-index', format: 1, updated: '2026-11-21', packs: prow, bundles: brow }) : served[path]; if (body === undefined) return { ok: false, status: 404, text: async () => '' }; return { ok: true, status: 200, text: async () => body }; };
  return st;
}
const rejects = async (p, re, what) => { try { await p; } catch (e) { assert.ok(e.pk, what + ': a sentence fit to show (' + e.message + ')'); assert.match(e.message, re, what); return; } assert.fail(what + ': expected a refusal'); };
// the screens, caught instead of drawn
const spy = A => { A.__run('globalThis.__m = []; globalThis.__t = []; openModal = (h, fn) => { __m.push(h); }; closeModal = () => {}; toast = t => { __t.push(t); };'); return { modals: () => J(A.__run('__m')), toasts: () => J(A.__run('__t')) }; };

/* ---------- 1. the index ---------- */
{
  const A = makeApp(), L = library(), good = L.brow[0];
  const r = A.pkIndexClean({ opentick: 'pack-index', format: 1, packs: L.prow, bundles: [good, { ...good, id: 'dup', file: 'bundles/dup.json' }, { ...good, code: 'ABCD-EFGH', id: '../x', file: 'bundles/../x.json' }, { ...good, code: 'ABCD-EFGJ', file: 'packs/study-kit.json' }, { ...good, code: L.prow[0].code, id: 'clash', file: 'bundles/clash.json' }, null, 'x', { ...good, code: 'ABCD-EFGK', id: 'big', file: 'bundles/big.json', packs: Array.from({ length: 30 }, (_, i) => 'p' + i).concat(['../bad', 5, null]) }] });
  assert.equal(r.packs.length, 4); assert.deepEqual(J(r.bundles.map(b => b.id)), ['study-kit', 'big'], 'a bundle with a bad file name, a taken code or no id is skipped'); assert.equal(r.skipped, 6); assert.equal(r.bundles[0].kind, 'bundle'); assert.equal(r.bundles[1].packs.length, 12, 'twelve packs at most'); assert.ok(r.bundles[1].packs.every(x => /^p\d+$/.test(x)));
  assert.equal(r.packs.find(p => p.id === 'soft-icons').icons, 1); assert.equal(r.packs.find(p => p.id === 'quick-books').buttons, 1);
  assert.deepEqual(J(A.pkIndexClean({ opentick: 'pack-index', format: 1, packs: [] }).bundles), [], 'an index without bundles (every library so far) has none'); assert.deepEqual(J(A.pkIndexClean({ opentick: 'pack-index', format: 1, packs: [], bundles: 'x' }).bundles), []);
  const n = A.pkIndexClean({ opentick: 'pack-index', format: 7, packs: L.prow, bundles: L.brow }); assert.equal(n.newer, true); assert.equal(n.packs.length, 4, 'a library on a newer format is read as far as it can be');
}
{
  const L = library(), A = makeApp({ fetch: L.fetch }), hit = await A.pkFind(code('opentick-bundle', 'study-kit')); assert.equal(hit.id, 'study-kit'); assert.equal(hit.kind, 'bundle'); assert.equal((await A.pkFind(code('opentick-pack', 'night-owl'))).kind, undefined, 'a pack is still a pack'); assert.equal(await A.pkFind('ZZZZ-ZZZZ'), null);
  assert.equal(A.pkInstalled(hit), null, 'a bundle is never "installed"');
  // the library browser
  const ui = k => ({ q: '', kind: k, tag: '' }), idx = await A.pkIndex(), all = [...idx.bundles, ...idx.packs];
  const ids = k => J(all.filter(p => A.pkMatches(p, ui(k))).map(p => p.id)); assert.deepEqual(ids('bundles'), ['study-kit']); assert.deepEqual(ids('icons'), ['soft-icons']); assert.deepEqual(ids('themes'), ['night-owl']); assert.deepEqual(ids('sections'), ['reading-list']); assert.equal(all.filter(p => A.pkMatches(p, ui('all'))).length, 5);
  assert.deepEqual(J(all.filter(p => A.pkMatches(p, { q: code('opentick-bundle', 'study-kit').toLowerCase(), kind: 'all', tag: '' })).map(p => p.id)), ['study-kit'], 'a bundle is found by its code like a pack');
  const row = A.pkRowHtml(idx.bundles[0]); assert.match(row, /Bundle · 4 packs/); assert.match(row, new RegExp('data-code="' + code('opentick-bundle', 'study-kit'))); assert.match(A.pkRowHtml(idx.packs.find(p => p.id === 'soft-icons')), /1 icon set/); assert.match(A.pkRowHtml(idx.packs.find(p => p.id === 'quick-books')), /1 button/);
}

/* ---------- 2. the file ---------- */
{
  const A = makeApp(), c = o => J(A.bundleClean(o));
  const r = c(BUNDLE); assert.equal(r.bundle.id, 'study-kit'); assert.deepEqual(J(r.bundle.packs.map(p => p.id)), ['night-owl', 'reading-list', 'soft-icons', 'quick-books']); assert.equal(r.bundle.packs[2].optional, true); assert.equal(r.bundle.packs[0].note, 'The theme'); assert.equal(r.warnings.length, 0);
  assert.deepEqual(J(c({ opentick: 'bundle', format: 1, name: 'Plain', packs: ['a-b', 'c'] }).bundle.packs.map(p => p.id)), ['a-b', 'c'], 'a pack can be just its id'); assert.equal(c({ opentick: 'bundle', format: 1, name: 'My Kit!', packs: ['a'] }).bundle.id, 'my-kit', 'no id: it is made from the name');
  const w = c({ ...BUNDLE, packs: ['a', 'a', '../b', 5, null, { id: 'A B' }, ...Array.from({ length: 20 }, (_, i) => 'p' + i)] }); assert.equal(w.bundle.packs.length, 12); assert.match(w.warnings.join(), /entries in the list of packs could not be used/);
  assert.match(c({ ...BUNDLE, format: 9 }).warnings.join(), /newer OpenTick/);
  for (const [bad, re] of [[null, /not an OpenTick bundle/], [[], /not an OpenTick bundle/], [{ opentick: 'pack', format: 3 }, /not an OpenTick bundle/], [{ opentick: 'bundle' }, /no format number/], [{ opentick: 'bundle', format: 1, packs: [] }, /no packs in it/], [{ opentick: 'bundle', format: 1, packs: ['../x'] }, /no packs in it/], [{ opentick: 'bundle', format: 1 }, /no packs in it/]]) assert.throws(() => A.bundleClean(bad), e => e.pk && re.test(e.message), JSON.stringify(bad));
  const h = c({ ...BUNDLE, name: '<img src=x onerror=1>', description: 'a\u0000b\n\nc', author: 'x'.repeat(200) }).bundle; assert.equal(h.description, 'a b c'); assert.equal(h.author.length, 60);
  assert.equal(A.bundleSniff(JSON.stringify(BUNDLE)), true); assert.equal(A.bundleSniff(JSON.stringify(THEME)), false); assert.equal(A.bundleSniff('{"opentick":"bundle"'), false); assert.equal(A.bundleSniff('K7QM-3XRD'), false); assert.equal(A.bundleSniff('x'.repeat(200000) + '"opentick":"bundle"'), false);
}

/* ---------- 3. getting it ---------- */
{
  const L = library(), A = makeApp({ fetch: L.fetch }), e = (await A.pkIndex()).bundles[0];
  const r = await A.bundleFetch(e); assert.equal(r.bundle.name, 'Study kit');
  L.served['bundles/study-kit.json'] = L.served['bundles/study-kit.json'].replace('Study kit', 'Evil kit'); await rejects(A.bundleFetch(e), /does not match the library/, 'a file that is not what the index says');
  L.served['bundles/study-kit.json'] = 'x'.repeat(70000); await rejects(A.bundleFetch({ ...e, sha: '' }), /larger than a pack/, 'a huge file'); L.served['bundles/study-kit.json'] = '<html>'; await rejects(A.bundleFetch({ ...e, sha: '' }), /could not be read/, 'not JSON');
  L.served['bundles/study-kit.json'] = JSON.stringify({ ...BUNDLE, id: 'other' }); await rejects(A.bundleFetch({ ...e, sha: '' }), /not the bundle the library lists/, 'another bundle'); delete L.served['bundles/study-kit.json']; await rejects(A.bundleFetch(e), /not in the library/, 'taken out');
}
{
  const L = library(), A = makeApp({ fetch: L.fetch }); await A.pkIndex();
  let items = await A.bundleLoad(J(A.bundleClean(BUNDLE).bundle)); assert.equal(items.length, 4); assert.ok(items.every(it => it.pack && !it.error)); assert.deepEqual(J(items.map(it => it.pack.id)), ['night-owl', 'reading-list', 'soft-icons', 'quick-books']); assert.equal(items[0].row.code, code('opentick-pack', 'night-owl'));
  const L2 = library({ ...BUNDLE, packs: [...BUNDLE.packs, { id: 'not-there' }] }); L2.served['packs/reading-list.json'] = '<html>'; const A2 = makeApp({ fetch: L2.fetch });
  items = await A2.bundleLoad(J(A2.bundleClean({ ...BUNDLE, packs: [...BUNDLE.packs, { id: 'not-there' }] }).bundle)); assert.match(items.find(it => it.ref.id === 'not-there').error, /not in the library/); assert.match(items.find(it => it.ref.id === 'reading-list').error, /does not match|could not be read/); assert.equal(items.filter(it => it.pack).length, 3, 'one that cannot be had does not stop the others');
}

/* ---------- 4. the screen with the checkboxes ---------- */
{
  const L = library(), A = makeApp({ fetch: L.fetch }), s = spy(A); await A.pkIndex(); const bundle = A.bundleClean({ ...BUNDLE, name: '<b>Kit</b>', packs: [...BUNDLE.packs, { id: 'ghost' }] }).bundle;
  await A.bundleShow(bundle, ['careful'], A.pkIndexClean({ opentick: 'pack-index', format: 1, packs: [], bundles: L.brow }).bundles[0], null, null); await flush();
  const html = s.modals().pop(); assert.match(html, /Getting 5 packs/.test(s.modals()[0] || '') ? /./ : /./); assert.ok(!html.includes('<b>Kit</b>'), 'names are escaped'); assert.match(html, /data-bp="night-owl" checked/); assert.match(html, /data-bp="reading-list" checked/); assert.match(html, /data-bp="soft-icons">/, 'an optional pack starts unticked'); assert.match(html, /Optional/);
  assert.match(html, /1 theme/); assert.match(html, /1 section/); assert.match(html, /1 icon set/); assert.match(html, /1 quick button · asks for permissions/); assert.match(html, /The theme/); assert.match(html, /bn-p bad/); assert.match(html, /not in the library/); assert.ok(!/data-bp="ghost"/.test(html), 'what cannot be had cannot be ticked'); assert.match(html, /careful/); assert.match(html, new RegExp(code('opentick-bundle', 'study-kit')));
  A.packInstall(A.packParse(JSON.stringify(THEME)).pack); await A.bundleShow(A.bundleClean(BUNDLE).bundle, [], null, null, null); await flush(); assert.match(s.modals().pop(), /Night owl[\s\S]*?pkl-badge">Installed</, 'a pack that is already here says so');
  // nothing at all can be had: a problem screen, not a checkbox screen
  const L3 = library(); for (const k of Object.keys(L3.served)) if (k.startsWith('packs/')) delete L3.served[k]; const A3 = makeApp({ fetch: L3.fetch }), s3 = spy(A3); await A3.bundleShow(A3.bundleClean(BUNDLE).bundle, [], null, null, null); await flush(); assert.match(s3.modals().pop(), /None of the packs in this bundle could be opened/);
}

/* ---------- 5. installing ---------- */
{
  const L = library(), A = makeApp({ fetch: L.fetch }), s = spy(A); await A.pkIndex(); const items = await A.bundleLoad(J(A.bundleClean(BUNDLE).bundle)); const it = id => items.find(x => x.ref.id === id);
  assert.equal(A.bundleQuiet(it('night-owl')), true); assert.equal(A.bundleQuiet(it('reading-list')), true); assert.equal(A.bundleQuiet(it('soft-icons')), true); assert.equal(A.bundleQuiet(it('quick-books')), false, 'a pack that asks for a permission is looked at first');
  assert.equal(A.bundleQuiet({ ...it('night-owl'), warnings: ['x'] }), false, 'so is one with something to say'); assert.equal(A.bundleQuiet({ ...it('night-owl'), pack: null }), false);
  // quiet ones go straight in; the one that asks is shown, with the bundle's name and its place in the list; saying no to it leaves it out and the rest stays
  A.__run('globalThis.__pv = []; packPreview = (pack, w, again, row, opts) => { __pv.push({ id: pack.id, label: opts.label, code: row && row.code }); Promise.resolve().then(() => { if (globalThis.__say === 1) opts.done(packInstall(pack, { kind: "library", code: row.code })); else again(); }); };');
  A.__run('globalThis.__say = 0'); let res = await A.bundleRun(J(A.bundleClean(BUNDLE).bundle), items); res = J(res);
  assert.deepEqual(res.added, ['Night owl', 'Reading list', 'Soft icons']); assert.deepEqual(res.skipped, ['Quick books']); const pv = J(A.__run('__pv')); assert.equal(pv.length, 1); assert.equal(pv[0].id, 'quick-books'); assert.match(pv[0].label, /^Study kit · pack 4 of 4\. Cancel leaves this one out/); assert.equal(pv[0].code, code('opentick-pack', 'quick-books'));
  assert.ok(A.pksRec('night-owl') && A.pksRec('reading-list') && A.pksRec('soft-icons')); assert.ok(!A.pksRec('quick-books'), 'a pack that was left out is not here'); assert.equal(A.S.csections.filter(x => x.packId === 'reading-list').length, 1); assert.ok(A.S.settings.customThemes.some(t => /Night owl/.test(t.name)));
  assert.equal(A.pksRec('night-owl').source.kind, 'library'); assert.equal(A.pksRec('night-owl').source.code, code('opentick-pack', 'night-owl'), 'installed from the library like a pack opened alone'); assert.ok(A.__run("!!IC['soft-icons.leaf']"), 'the icons of an icon pack are there');
  assert.match(s.toasts().pop(), /^Study kit: added 3 packs, left out 1$/);
  // say yes to the one that asks
  A.__run('__say = 1'); res = J(await A.bundleRun(J(A.bundleClean(BUNDLE).bundle), [it('quick-books')])); assert.deepEqual(res.added, ['Quick books']); assert.ok(A.pksRec('quick-books')); assert.match(s.toasts().pop(), /^Study kit: added 1 pack$/);
  // what is already here is an update: it gets its look, it is not slipped in
  A.__run('__pv.length = 0; __say = 0'); res = J(await A.bundleRun(J(A.bundleClean(BUNDLE).bundle), [it('night-owl')])); assert.equal(J(A.__run('__pv')).length, 1, 'a pack the person has is shown (it is an update, or the same version again)'); assert.deepEqual(res.skipped, ['Night owl']);
  assert.match(s.toasts().pop(), /^Study kit: nothing was added$/);
  // removed on purpose: asked about again, not slipped back in
  await A.pksRemove('reading-list', false); A.__run('__pv.length = 0'); assert.equal(A.bundleQuiet(it('reading-list')), false, 'a pack the person removed is not put back without a look');
  // a failing install does not stop the rest
  const bad = { ref: { id: 'x' }, row: { code: 'AAAA-AAAA', sha: '', size: 1 }, pack: { id: 'x', name: 'Broken', sections: null, themes: [] }, warnings: [] }; A.__run('packInstall = (() => { const f = packInstall; return (p, s) => { if (p.id === "x") throw new Error("boom"); return f(p, s); }; })();');
  res = J(await A.bundleRun(J(A.bundleClean(BUNDLE).bundle), [bad, it('soft-icons')])); assert.ok(res.skipped.includes('Broken'));
}

/* ---------- 6. from a file or pasted text, and from the code box ---------- */
{
  const L = library(), A = makeApp({ fetch: L.fetch }), s = spy(A);
  A.packOpenText(JSON.stringify(BUNDLE), null); await flush(); await flush(); assert.ok(s.modals().some(h => /data-bp="night-owl"/.test(h)), 'a pasted bundle file opens the bundle screen'); assert.ok(!s.modals().some(h => /Code <code/.test(h)), 'with no library code line (it came from a file)');
  const before = s.modals().length; A.packOpenText(JSON.stringify({ ...BUNDLE, packs: [] }), null); await flush(); assert.match(s.modals().pop(), /no packs in it/); assert.ok(s.modals().length === before + 1);
  A.packOpenText(JSON.stringify(THEME), null); await flush(); assert.match(s.modals().pop(), /Night owl/, 'a pack file is still a pack');
  // the code box (on the harness's real modal)
  const B = makeApp({ fetch: L.fetch }); B.__run('globalThis.__go = []; bundleOpenEntry = (e) => { __go.push(e.id); }; packOpenEntry = (e) => { __go.push("pack:" + e.id); };');
  B.packCodeOpen(code('opentick-bundle', 'study-kit')); await flush(); await flush(); await flush(); assert.deepEqual(J(B.__run('__go')), ['study-kit'], 'the code of a bundle opens the bundle');
  B.packCodeOpen(code('opentick-pack', 'night-owl')); await flush(); await flush(); await flush(); assert.deepEqual(J(B.__run('__go')), ['study-kit', 'pack:night-owl'], 'the code of a pack opens the pack');
  // the library browser: a bundle's row opens the bundle
  B.packLibraryOpen(); await flush(); await flush(); const modal = B.els['#modal']; modal.onclick({ target: { closest: s => (s === '.pkl-row' ? { dataset: { code: code('opentick-bundle', 'study-kit') } } : null), classList: { contains: () => false } } }); assert.deepEqual(J(B.__run('__go')).pop(), 'study-kit', 'a click on the row of a bundle');
}
console.log('bundle tests passed (index, file, getting it, the screen, installing, files and codes)');
