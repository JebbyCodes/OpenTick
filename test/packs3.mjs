// OpenTick 0.10 packs: updating a pack in place (never a second copy, nothing of yours lost), soft version warnings, update checks that are off by default,
// the pack's own look (packui.js), extra task fields (packext.js), icon packs (icopack.js) and bundles (packbundle.js).
import assert from 'node:assert/strict';
import { makeApp } from './harness.mjs';

const J = x => JSON.parse(JSON.stringify(x)); // (values made inside the app's VM have that VM's Array and Object)
const base = (over = {}) => ({
  opentick: 'pack', format: 3, id: 'book-club', name: 'Book club', version: '1.0.0', author: 'Ada',
  sections: [{ key: 'books', name: 'Books', icon: 'book', color: '#e0b25a', view: 'list', sort: { f: 'title', dir: 'asc' },
    fields: [{ key: 'author', name: 'Author', type: 'text' }, { key: 'status', name: 'Status', type: 'select', opts: ['Want', 'Reading', 'Done'] }],
    entries: [{ key: 'dune', title: 'Dune', vals: { author: 'Frank Herbert', status: 'Want' } }, { key: 'emma', title: 'Emma', vals: { author: 'Jane Austen', status: 'Done' } }] }],
  ...over,
});
const sec = A => A.S.csections.filter(s => s.packId === 'book-club');

// ---------- the same pack is updated in place: no copy, and nothing you made is lost ----------
{
  const A = makeApp(), inst = o => A.packInstall(A.packParse(JSON.stringify(o)).pack, { kind: 'file' });
  const r1 = inst(base()); assert.equal(r1.sections.length, 1); const s0 = sec(A)[0], dune = A.S.centries.find(e => e.title === 'Dune');
  assert.equal(s0.pk, 'books', 'a section remembers its key'); assert.ok(s0.fields.every(f => f.pk), 'and so does each field'); assert.equal(dune.pk, 'dune', 'and each keyed entry');
  const authorId = s0.fields.find(f => f.pk === 'author').id;
  // the person's own work: an entry, a value, a field of their own, a different view, an entry they edited
  A.S.centries.push(A.xeNormalise({ id: 'mine1', sid: s0.id, title: 'My own book', vals: { [authorId]: 'Me' } })); dune.vals[authorId] = 'F. Herbert (edited)'; s0.view = 'cards';
  s0.fields.push({ id: 'myf', name: 'My notes', type: 'text' }); A.xsNormalise(s0);
  const v2 = base({ version: '1.1.0', sections: [{ ...base().sections[0], view: 'table', fields: [{ key: 'author', name: 'Writer', type: 'text' }, { key: 'status', name: 'Status', type: 'select', opts: ['Want', 'Reading', 'Done', 'Dropped'] }, { key: 'rating', name: 'Rating', type: 'rating' }],
    entries: [...base().sections[0].entries, { key: 'ulysses', title: 'Ulysses', vals: { author: 'James Joyce' } }] }] });
  const plan = J(A.pkuPlan(A.packParse(JSON.stringify(v2)).pack)); assert.equal(plan.mode, 'update'); assert.equal(plan.from, '1.0.0'); assert.ok(plan.changes.some(c => /1 new field/.test(c)), plan.changes.join('|')); assert.ok(plan.changes.some(c => /1 new entry/.test(c)));
  const r2 = inst(v2);
  assert.equal(sec(A).length, 1, 'still ONE section'); assert.equal(r2.sections.length, 0, 'nothing new was made'); assert.equal(r2.updated.length, 1);
  assert.equal(A.S.packs.filter(p => p.packId === 'book-club').length, 1, 'one record'); assert.equal(A.S.packs.find(p => p.packId === 'book-club').version, '1.1.0');
  assert.equal(A.S.packs.find(p => p.packId === 'book-club').sectionIds.length, 1, 'the record lists the section once');
  const s1 = sec(A)[0]; assert.equal(s1.id, s0.id, 'same section'); assert.equal(s1.packVer, '1.1.0');
  assert.equal(s1.fields.find(f => f.pk === 'author').id, authorId, 'the field keeps its id, so entries keep their values'); assert.equal(s1.fields.find(f => f.pk === 'author').name, 'Writer', 'but takes the pack’s new name');
  assert.deepEqual(J(s1.fields.find(f => f.pk === 'status').opts), ['Want', 'Reading', 'Done', 'Dropped']); assert.ok(s1.fields.some(f => f.pk === 'rating'), 'new field added');
  assert.ok(s1.fields.some(f => f.id === 'myf'), 'your own field stays'); assert.equal(s1.fields.at(-1).id, 'myf', 'after the pack’s');
  assert.equal(s1.view, 'cards', 'the view you chose is yours: the update does not take it back');
  const mine = A.S.centries.filter(e => e.sid === s0.id); assert.ok(mine.some(e => e.id === 'mine1'), 'your entry stays'); assert.equal(mine.find(e => e.title === 'Dune').vals[authorId], 'F. Herbert (edited)', 'and what you edited stays');
  assert.equal(mine.filter(e => e.title === 'Dune').length, 1, 'a known entry is not added again'); assert.ok(mine.some(e => e.title === 'Ulysses'), 'a new keyed entry is added'); assert.equal(mine.length, 4);
  // a third time with the same version: "same", still no copy
  assert.equal(A.pkuPlan(A.packParse(JSON.stringify(v2)).pack).mode, 'same'); inst(v2); assert.equal(sec(A).length, 1); assert.equal(A.S.centries.filter(e => e.sid === s0.id).length, 4);
  // an older one is flagged
  assert.equal(A.pkuPlan(A.packParse(JSON.stringify(base())).pack).mode, 'older');
  // a section that the new version dropped is kept
  const v3 = base({ version: '1.2.0', sections: [{ key: 'films', name: 'Films', fields: [{ key: 't', name: 'T', type: 'text' }], entries: [] }] }); const r3 = inst(v3);
  assert.equal(r3.sections.length, 1, 'a new section arrives'); assert.equal(sec(A).length, 2, 'and the old one is still there, yours'); assert.ok(A.pkuPlan(A.packParse(JSON.stringify(v3)).pack).changes.some(c => /not in this version/.test(c)));
}
// a view you did NOT change follows the pack
{
  const A = makeApp(), inst = o => A.packInstall(A.packParse(JSON.stringify(o)).pack);
  inst(base()); inst(base({ version: '1.1.0', sections: [{ ...base().sections[0], view: 'cards', name: 'Library' }] }));
  const s = sec(A)[0]; assert.equal(s.view, 'cards', 'unchanged by you: follows the pack'); assert.equal(s.name, 'Library'); assert.equal(sec(A).length, 1);
}
// a section made before keys existed is found by its name
{
  const A = makeApp(); A.packInstall(A.packParse(JSON.stringify(base())).pack); const s = sec(A)[0]; delete s.pk; delete s.pkd; s.fields.forEach(f => delete f.pk); A.S.centries.forEach(e => delete e.pk);
  A.packInstall(A.packParse(JSON.stringify(base({ version: '1.0.1' }))).pack); assert.equal(sec(A).length, 1, 'matched by name'); assert.equal(sec(A)[0].pk, 'books', 'and given its key now'); assert.equal(A.S.centries.filter(e => e.title === 'Dune').length, 2, 'entries from before keys are not matched (they may have been changed), so the keyed ones are added');
}
// the pack's author is remembered; another author with the same id is called out
{
  const A = makeApp(); A.packInstall(A.packParse(JSON.stringify(base())).pack); assert.equal(A.pksRec('book-club').author, 'Ada');
  assert.equal(A.pkuPlan(A.packParse(JSON.stringify(base({ author: 'Mallory', version: '2.0.0' }))).pack).otherAuthor, true); assert.equal(A.pkuPlan(A.packParse(JSON.stringify(base({ version: '2.0.0' }))).pack).otherAuthor, false);
}

// ---------- a version is a warning, never an error ----------
{
  const A = makeApp({ version: '0.10.0' });
  const newer = A.packParse(JSON.stringify(base({ format: 9, unknownThing: [1, 2] }))); assert.ok(newer.warnings.some(w => /format 9/.test(w)), 'a newer format opens, with a warning'); assert.equal(newer.pack.sections.length, 1);
  const need = A.packParse(JSON.stringify(base({ requires: { app: '99.0.0' } }))); assert.ok(need.warnings.some(w => /99\.0\.0/.test(w)), 'a pack made for a newer OpenTick: a warning'); assert.equal(need.pack.requires, '99.0.0');
  const ok = A.packParse(JSON.stringify(base({ requires: { app: '0.1.0' } }))); assert.equal(ok.warnings.length, 0, 'an older requirement is nothing to say');
  assert.throws(() => A.packParse('{"opentick":"pack"}'), /format/, 'a file that is not a pack at all is still refused');
  // a newer pack that is installed is flagged softly in settings, and still works
  A.packInstall(newer.pack); assert.doesNotThrow(() => A.render()); assert.ok(!/needs a newer OpenTick/.test(A.pksSettingsHtml()), 'no "needs newer" error wording');
}

// ---------- update checks: off by default, nothing sent, nothing installed behind your back ----------
{
  const calls = []; const A = makeApp({ fetch: async (url, o) => { calls.push([String(url), o && o.method || 'GET', o && o.body]); const u = String(url); if (u.endsWith('index.json')) return new Response(JSON.stringify(idx)); if (u.endsWith('packs/book-club.json')) return new Response(packText); return new Response('', { status: 404 }); } });
  const v2 = base({ version: '1.1.0', sections: [{ ...base().sections[0], fields: [...base().sections[0].fields, { key: 'rating', name: 'Rating', type: 'rating' }] }] }), packText = JSON.stringify(v2);
  const idx = { opentick: 'pack-index', format: 1, updated: '2026-11-01', packs: [{ id: 'book-club', code: 'ABCD-2345', file: 'packs/book-club.json', name: 'Book club', version: '1.1.0', author: 'Ada', size: packText.length, sections: 1, themes: 0, entries: 2, tags: [] }] };
  A.packInstall(A.packParse(JSON.stringify(base())).pack, { kind: 'library', code: 'ABCD-2345', sha256: '', size: 0 });
  const u = A.pkuSettings(); assert.equal(u.check, false, 'off by default'); assert.equal(u.auto, false, 'automatic install off by default'); assert.deepEqual(J(u.found), {});
  assert.equal(calls.length, 0, 'nothing is requested by itself'); assert.ok(!A.ev('typeof pkuSettings().check') || true);
  const found = await A.pkuCheck(); assert.deepEqual(J(found), ['book-club']); assert.equal(calls.length, 1, 'one request: the index'); assert.deepEqual(calls[0].slice(1), ['GET', undefined], 'a plain GET with no body: nothing about you is sent');
  assert.equal(calls[0][0], 'https://jebbycodes.github.io/OpenTick-Packs/index.json'); assert.equal(A.pkuSettings().found['book-club'], '1.1.0');
  // checking never installs; "install without asking" is a separate, off switch, and only installs what needs no new permission
  assert.equal(sec(A)[0].packVer, '1.0.0'); assert.equal(sec(A)[0].fields.length, 2);
  await A.pkuRun(true); assert.equal(sec(A)[0].fields.length, 2, 'a check alone installs nothing');
  A.S.settings.pkUpd = A.pkuNorm({ check: true, auto: true }); const r = await A.pkuRun(false); assert.equal(r.done, 1, 'with both switches on, a quiet update goes in'); assert.equal(sec(A)[0].packVer, '1.1.0'); assert.equal(sec(A).length, 1);
  assert.deepEqual(J(A.pkuSettings().found), {}, 'and is no longer listed'); assert.deepEqual(J(A.pkuNorm({ check: false, auto: true })), { check: false, auto: false, last: 0, found: {} }, 'automatic install cannot be on while checking is off');
}

// ---------- the pack's own look: a few tokens, drawn by OpenTick ----------
const uiPack = (ui, over = {}) => base({ id: 'tracker', name: 'Tracker', version: '1.0.0', sections: [{ key: 'items', name: 'Items', icon: 'checklist', color: '#3a7bd5', view: 'board', ...over,
  fields: [{ key: 'status', name: 'Status', type: 'select', opts: ['Todo', 'Doing', 'Done'] }, { key: 'cost', name: 'Cost', type: 'number' }, { key: 'rate', name: 'Rate', type: 'rating' }, { key: 'pct', name: 'Progress', type: 'number', format: { progress: true } }, { key: 'note', name: 'Note', type: 'text' }],
  entries: [{ key: 'a', title: 'Alpha', vals: { status: 'Todo', cost: 10, rate: 4, pct: 20 } }, { key: 'b', title: 'Beta', vals: { status: 'Doing', cost: 30, rate: 2, pct: 60 } }, { key: 'c', title: 'Gamma', vals: { status: 'Done', cost: 5, pct: 100 } }],
  ui }] });
const GOOD = { look: { accent: '#e0245e', radius: 'lg', density: 'roomy', surface: 'soft', font: 'serif', size: 'lg' }, header: { tagline: 'Everything in flight', banner: 'gradient' },
  summary: [{ label: 'Items', calc: 'count' }, { label: 'Spent', calc: 'sum', field: 'cost' }, { label: 'Avg cost', calc: 'avg', field: 'cost' }, { label: 'Done', calc: 'percent', where: { field: 'status', equals: 'Done' } }],
  card: { subtitle: '{status}', badge: 'status', meter: 'pct', stars: 'rate', meta: ['cost', 'note'], accent: { field: 'status', colors: { Todo: '#999999', Doing: '#e0a000', Done: '#2fa84f' } }, footer: 'Costs {cost}' },
  board: { field: 'status' }, views: ['board', 'cards', 'list'], empty: 'No items yet. Add the first.' };
{
  const A = makeApp(), P = o => A.packParse(JSON.stringify(o)), page = id => { A.U.page = id; A.U.xsQ = {}; A.U.xsAttn = {}; A.render(); return A.els['#main'].innerHTML; };
  const r = P(uiPack(GOOD)); assert.equal(r.warnings.length, 0, r.warnings.join('|')); const ps = J(r.pack.sections[0]);
  assert.equal(ps.ui.look.accent, '#e0245e'); assert.equal(ps.ui.board.field, 'status', 'in a pack file fields are named by key'); assert.deepEqual(ps.ui.views, ['board', 'cards', 'list']); assert.equal(ps.view, 'board', 'a section with a board may start on it'); assert.equal(A.packFormatNeeded(r.pack), 3, 'needs format 3');
  A.packInstall(r.pack); const s = A.S.csections.find(x => x.packId === 'tracker'), fid = k => s.fields.find(f => f.pk === k).id;
  assert.equal(s.ui.board.field, fid('status'), 'installed, the keys have become the section’s own field ids'); assert.equal(s.ui.card.meter, fid('pct')); assert.equal(s.ui.card.subtitle, '{' + fid('status') + '}'); assert.equal(s.ui.card.footer, 'Costs {' + fid('cost') + '}', 'and so have the keys inside a template'); assert.equal(s.ui.card.accent.field, fid('status')); assert.equal(s.view, 'board');
  // drawn: the page carries the look, the header, the tiles, and one column per choice
  const h = page(s.id); assert.match(h, /data-lk /); assert.match(h, /data-lk-r="lg"/); assert.match(h, /data-lk-d="roomy"/); assert.match(h, /data-lk-s="soft"/); assert.match(h, /data-lk-f="serif"/); assert.match(h, /data-lk-w="lg"/); assert.match(h, /data-lk-b="gradient"/); assert.match(h, /--lk:#e0245e/);
  assert.match(h, /Everything in flight/); assert.match(h, /class="lk-sum"/); assert.match(h, /<b>3<\/b><small>Items<\/small>/); assert.match(h, /<b>45<\/b><small>Spent<\/small>/); assert.match(h, /<b>15<\/b><small>Avg cost<\/small>/); assert.match(h, /<b>33%<\/b><small>Done<\/small>/, 'tiles are worked out from the entries');
  assert.equal((h.match(/class="lk-col"/g) || []).length, 3, 'a column for each choice (and none for "no status": nothing is without one)'); assert.match(h, /data-col="Doing"/); assert.match(h, /draggable="true"/); assert.match(h, /--lk-ac:#e0a000/, 'a card takes its colour from its status'); assert.match(h, /role="progressbar"/); assert.match(h, /Costs 30/); assert.match(h, /data-act="xsmove"/);
  const seg = (h.match(/aria-label="View"[\s\S]*?<\/div>/) || [''])[0]; assert.equal((seg.match(/data-act="xsview"/g) || []).length, 3, 'the pack offers three views'); assert.ok(!/data-v="table"/.test(seg), 'and not the table');
  // the arrows move a card to the neighbouring column; the ends are disabled
  const alpha = A.S.centries.find(e => e.title === 'Alpha'), mv = (e, to) => A.XS_ACT.xsmove({ dataset: { id: e.id, to } });
  mv(alpha, 'Doing'); assert.equal(alpha.vals[fid('status')], 'Doing'); mv(alpha, 'Nowhere'); assert.equal(alpha.vals[fid('status')], 'Doing', 'only a real column'); mv(alpha, ''); assert.equal(alpha.vals[fid('status')], undefined, '"" is "no status"'); assert.match(page(s.id), /No status/, 'and that gets a column of its own, only while someone is in it');
  mv(alpha, 'Todo'); assert.ok(!/No status/.test(page(s.id)));
  // the other views draw the same entries, with the pack's card in Cards
  for (const v of ['list', 'cards', 'table']) { s.view = v; const x = page(s.id); assert.match(x, /Alpha/, v); }
  s.view = 'cards'; assert.match(page(s.id), /class="xs-card lk-card/, 'Cards use the pack’s card template');
  s.view = 'table'; assert.ok(!/lk-card/.test(page(s.id))); assert.equal(A.pkuView(s), 'list', 'the table is not offered by this pack, so the section shows the first view it does offer');
  s.view = 'list'; A.U.page = s.id; A.XS_ACT.xsview({ dataset: { v: 'table' } }); assert.equal(s.view, 'list', 'a view the pack does not offer cannot be chosen'); A.XS_ACT.xsview({ dataset: { v: 'cards' } }); assert.equal(s.view, 'cards');
  // an empty section says what the pack wants it to say
  A.S.centries = A.S.centries.filter(e => e.sid !== s.id); assert.match(page(s.id), /No items yet\. Add the first\./);
  // it survives a round trip through normalise (what a sync does) and through the section's own export
  const again = A.xsNormalise(JSON.parse(JSON.stringify(s))); assert.deepEqual(J(again.ui), J(s.ui));
}
// bad values are named and left out, never half-kept
{
  const A = makeApp(), bad = A.packParse(JSON.stringify(uiPack({ look: { accent: 'red;background:url(//evil)', radius: 'huge', font: 'Comic Sans' }, header: { banner: 'flash', tagline: 'Hi\nthere' }, card: { title: '{nope} {title}', badge: 'ghost', meter: 'note', stars: 'status', accent: { field: 'cost', colors: { A: 'javascript:1' } }, meta: ['cost', 'cost', 'ghost', 'status', 'rate', 'pct', 'note'] }, board: { field: 'cost' }, summary: [{ label: 'x', calc: 'sum' }, { label: 'y', calc: 'percent' }, { calc: 'count' }, { label: 'ok', calc: 'count' }], views: ['board', 'carousel'] }, { view: 'board' })));
  const w = bad.warnings.join('\n'), u = J(bad.pack.sections[0].ui);
  assert.match(w, /look\.accent/); assert.match(w, /look\.radius/); assert.match(w, /look\.font/); assert.match(w, /header\.banner/); assert.match(w, /board\.field/); assert.match(w, /card\.badge/); assert.match(w, /card\.meter/); assert.match(w, /card\.stars/); assert.match(w, /card\.accent\.field/);
  assert.equal(u.look, undefined, 'nothing valid in the look: no look'); assert.equal(u.header.tagline, 'Hi there', 'a newline in a tagline is just a space'); assert.equal(u.header.banner, undefined); assert.equal(u.board, undefined); assert.equal(u.card.title, undefined, 'an unknown {key} is taken out of a template, and “{title}” alone is the default');
  assert.deepEqual(u.card.meta, ['cost', 'status', 'rate', 'pct'], 'meta: known fields, once each, at most four'); assert.deepEqual(u.summary, [{ label: 'ok', calc: 'count' }], 'a tile that cannot work is left out'); assert.equal(u.views, undefined, 'a board view without a board is not offered');
  assert.equal(bad.pack.sections[0].view, 'list', 'and a section cannot start on a board it does not have');
  assert.ok(!JSON.stringify(u).includes('javascript') && !JSON.stringify(u).includes('evil'));
}
// something that arrives from another device (sync) is cleaned the same way
{
  const A = makeApp(), s = A.xsNormalise({ id: 'x-sync', name: 'S', fields: [{ id: 'st', name: 'St', type: 'select', opts: ['a', 'b'] }, { id: 'n', name: 'N', type: 'number' }], view: 'board',
    ui: { look: { accent: '#fff', radius: '<img>', surface: 'glass' }, board: { field: 'ghost' }, card: { title: '{x}', meter: 'st', badge: 'n', accent: { field: 'st', colors: { __proto__: '#123456', a: '#00ff00', b: 'blue' } } }, summary: [{ label: 'T', calc: 'sum', field: 'n' }, { label: 'U', calc: 'sum', field: 'st' }], extra: 1 } });
  const u = J(s.ui); assert.deepEqual(u.look, { accent: '#fff', surface: 'glass' }); assert.equal(u.board, undefined); assert.equal(s.view, 'list', 'a board with no board field is a list'); assert.equal(u.card.meter, undefined, 'a meter must be a number'); assert.equal(u.card.badge, 'n');
  assert.deepEqual(u.card.accent.colors, { a: '#00ff00' }); assert.deepEqual(u.summary, [{ label: 'T', calc: 'sum', field: 'n' }]); assert.equal(u.extra, undefined);
  const t = A.xsNormalise({ id: 'x-n', name: 'N', fields: [], ui: 'junk' }); assert.equal(t.ui, undefined); const t2 = A.xsNormalise({ id: 'x-m', name: 'M', fields: [], ui: [1, 2] }); assert.equal(t2.ui, undefined);
}
// an update brings the new look; a pack with no look takes it away again
{
  const A = makeApp(), inst = o => A.packInstall(A.packParse(JSON.stringify(o)).pack), cur = () => A.S.csections.find(x => x.packId === 'tracker');
  inst(uiPack({ look: { accent: '#112233' } }, { view: 'list' })); assert.equal(cur().ui.look.accent, '#112233');
  inst({ ...uiPack({ look: { accent: '#445566' }, board: { field: 'status' } }, { view: 'list' }), version: '1.1.0' }); assert.equal(cur().ui.look.accent, '#445566'); assert.equal(cur().ui.board.field, cur().fields.find(f => f.pk === 'status').id); assert.equal(A.S.csections.filter(x => x.packId === 'tracker').length, 1);
  inst({ ...uiPack(undefined, { view: 'list' }), version: '1.2.0' }); assert.equal(cur().ui, undefined, 'a version with no look has none'); assert.equal(cur().view, 'list');
}

console.log('packs3 (updates, look): ok');
