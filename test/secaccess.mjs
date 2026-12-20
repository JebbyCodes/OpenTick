// Sections for packs (0.10.1): every section is reached the same way (stable targets), reference fields point at records without copying them, a pack
// declares SLOTS and the person chooses the section, permissions stay granular / deny-by-default / revocable, and nothing widens when sections or packs change.
import assert from 'node:assert/strict';
import { makeApp, fakeIndexedDB, clock } from './harness.mjs';
import { davServer } from './dav-mock.mjs';
const PASS = 'correct horse battery staple', srv = await davServer();
const dev = (folder = 'OpenTick') => { const a = makeApp({ store: {}, indexedDB: fakeIndexedDB() }); Object.assign(a.Sync.cfg, { provider: 'webdav', auto: false, webdav: { url: srv.url(), folder, user: 'me', pass: 'secret' } }); return a; };
const sync = async (...ds) => { for (const d of ds) { await d.syncNow(true); assert.equal(d.Sync.state, 'ok', d.Sync.msg); } };
const J = o => JSON.parse(JSON.stringify(o)), q = JSON.stringify, wait = ms => { clock.t += ms; };
const run = (d, code) => J(d.__run(code));
const api = (d, pk, m, ...a) => run(d, `pkApi(${q(pk)}).${m}(...${q(a)})`);
const grant = (d, pk, key, scope = {}) => d.__run(`pkpGrant(${q(pk)}, ${q(key)}, ${q(scope)}, '1.0.0')`);
const state = (d, pk, key) => d.__run(`pkpState(pkpCap(${q(pk)}, ${q(key)}))`);
const mkSection = (d, o) => run(d, `(() => { const s = xsNormalise(${q({ id: 'x-' + o.id, name: o.name, fields: o.fields || [], checkable: !!o.checkable, packId: o.packId || '', pack: o.pack || '' })}); S.csections.push(s); return { id: s.id, fields: s.fields.map(f => ({ id: f.id, name: f.name, type: f.type, ref: f.ref })) }; })()`);
const mkEntry = (d, sid, title, vals = {}) => run(d, `(() => { const e = xeNormalise({ id: uid(), sid: ${q(sid)}, title: ${q(title)}, vals: ${q(vals)} }); S.centries.push(e); return e.id; })()`);

const A = dev();

/* ---------- 1. discovery: everything is a target with a stable id ---------- */
const lib = mkSection(A, { id: 'lib1', name: 'Library', fields: [{ id: 'auth', name: 'Author', type: 'text' }, { id: 'rate', name: 'Rating', type: 'rating' }, { id: 'tg', name: 'Tags', type: 'tags' }] });
const t0 = run(A, 'saTargets()').map(t => t.target);
for (const n of ['tasks', 'notes', 'habits', 'projects', 'contacts', 'countdowns', 'sec:x-lib1']) assert.ok(t0.includes(n), 'discovered: ' + n);
assert.equal(run(A, "saAdapter('vault')"), null, 'there is no adapter for anything that is not a section');
for (const bad of ['keys', 'sync', 'backup', 'credentials', 'encryption', 'diagnostics']) assert.equal(run(A, `saAdapter(${q(bad)})`), null, bad + ' is never reachable');
assert.ok(run(A, 'saUnavailable()').length >= 3, 'what is NOT offered is listed, with a reason');
A.S.csections.find(s => s.id === 'x-lib1').name = 'Books I own'; assert.ok(run(A, 'saTargets()').some(t => t.target === 'sec:x-lib1' && t.name === 'Books I own'), 'renaming a section does not change its target');
const dune = mkEntry(A, 'x-lib1', 'Dune', { auth: 'Herbert', rate: 5, tg: ['scifi'] }), emma = mkEntry(A, 'x-lib1', 'Emma', { auth: 'Austen' });
assert.deepEqual(run(A, `saSearch('sec:x-lib1', 'herb').map(x => x.label)`), ['Dune'], 'search finds a record by a short text field');
assert.deepEqual(run(A, `saSearch('sec:x-lib1', '').map(x => x.label)`).sort(), ['Dune', 'Emma'], 'an empty search lists the records');
A.S.tasks.push(A.newTask({ title: 'Buy milk' })); assert.equal(run(A, `saSearch('tasks', 'milk')`).length, 1, 'native sections are searched the same way');

/* ---------- 2. reference fields: live title, no copy, honest unresolved states ---------- */
const rs = mkSection(A, { id: 'log1', name: 'Reading log', fields: [{ id: 'book', name: 'Book', type: 'reference', ref: { to: 'sec:x-lib1' } }, { id: 'also', name: 'Also read', type: 'reference', ref: { to: 'sec:x-lib1', multi: true } }, { id: 'me', name: 'Related', type: 'reference', ref: { to: 'self' } }] });
assert.deepEqual(rs.fields.map(f => f.type), ['reference', 'reference', 'reference'], 'the type is kept');
assert.deepEqual(rs.fields[2].ref, { to: 'sec:x-log1', multi: false }, '"self" becomes the section’s own stable id');
const ref = `sec:x-lib1/${dune}`, e1 = mkEntry(A, 'x-log1', 'Read it in July', { book: ref, also: [`sec:x-lib1/${emma}`, ref] });
assert.equal(A.S.centries.find(e => e.id === e1).vals.book, ref, 'only the reference is stored'); assert.ok(!JSON.stringify(A.S.centries.find(e => e.id === e1).vals).includes('Dune'), 'the title is not copied into the entry');
assert.deepEqual(run(A, `saResolve(${q(ref)})`).label, 'Dune'); A.S.centries.find(e => e.id === dune).title = 'Dune (1965)'; assert.equal(run(A, `saResolve(${q(ref)})`).label, 'Dune (1965)', 'a rename shows at once: the title is looked up each time');
assert.ok(run(A, `xsShow(${q(rs.fields[0])}, ${q(ref)}, true)`).includes('Dune (1965)') && run(A, `xsShow(${q(rs.fields[0])}, ${q(ref)}, true)`).includes('data-act="srefopen"'), 'shown live and clickable in a card or table');
assert.ok(!run(A, `xsShow(${q(rs.fields[0])}, ${q(ref)})`).includes('<button'), 'inside a list row it is not a button (a button inside a button is invalid)');
assert.equal(run(A, `xfdText(S.csections.find(s => s.id === 'x-log1').fields[0], ${q(ref)})`), 'Dune (1965)', 'search and sort use the live title'); assert.ok(run(A, `xfdSearchText(S.csections.find(s => s.id === 'x-log1'), S.centries.find(e => e.id === ${q(e1)}))`).includes('Emma'));
assert.equal(run(A, `saBacklinks('sec:x-lib1', ${q(dune)})`).length, 2, 'what points at a record is found (two fields of one entry)');
A.S.centries = A.S.centries.filter(e => e.id !== emma); assert.equal(run(A, `saResolve('sec:x-lib1/${emma}')`).state, 'missing', 'a deleted record is "missing", not silently gone'); assert.ok(run(A, `xsShow(${q(rs.fields[1])}, ${q(['sec:x-lib1/' + emma])})`).includes('Deleted item'));
assert.equal(run(A, `saBroken(S.csections.find(s => s.id === 'x-log1')).length`), 1, 'broken references are reported, never removed automatically'); assert.ok(A.S.centries.find(e => e.id === e1).vals.also.includes('sec:x-lib1/' + emma), 'the reference is still there for the person to fix');
assert.equal(run(A, `saResolve('sec:x-nope/abc')`).state, 'nosection'); assert.equal(run(A, "saResolve('not a ref')").state, 'invalid');
assert.equal(run(A, `saRefVals(['sec:x-lib1/a', 'junk', 'sec:x-lib1/a'], true)`).length, 1, 'junk and duplicates are cut'); assert.equal(run(A, `saRefVals(['sec:x-lib1/a', 'sec:x-lib1/b'], false)`), 'sec:x-lib1/a', 'a single reference keeps one');
assert.equal(run(A, `xfdTypeBreak(${q(rs.fields[0])}, 'hello')`) !== '', true, 'a value that is not a reference is refused by the field rules');
assert.deepEqual(run(A, `xeNormalise({ id: 'z', sid: 'x-log1', vals: { also: ['sec:x-lib1/${dune}', 'sec:x-lib1/abcdefghijklmnop'] } }).vals.also`), [`sec:x-lib1/${dune}`, 'sec:x-lib1/abcdefghijklmnop'], 'a list of references keeps its whole text (tags are cut at 40)');
assert.equal(run(A, `srefIncoming('sec:x-lib1')`) > 0, true, 'deleting a section can say how many references point into it');

/* ---------- 3. format 4: slots + reference fields, read with warnings where an older reader would lose them ---------- */
const PK = { opentick: 'pack', format: 4, id: 'bookclub', name: 'Book club', version: '1.0.0',
  permissions: { slots: [{ id: 'books', name: 'Your reading list', reason: 'To suggest the next book from the list you already keep' }],
    sections: [{ id: 'slot:books', reason: 'Look up titles in the section you choose', capabilities: [{ id: 'search_records', scope: { fields: ['title'] } }, { id: 'view_record_summary', scope: { fields: ['title'] } }, { id: 'create_record' }, { id: 'update_specific_fields', scope: { fields: ['title'], records: 'pack-created' } }, { id: 'link_records' }, { id: 'view_relationships' }, { id: 'delete_own_records' }] }] },
  sections: [{ key: 'meet', name: 'Meetings', fields: [{ key: 'book', name: 'Book', type: 'reference', ref: { to: 'slot:books' } }, { key: 'next', name: 'Follows', type: 'reference', ref: { to: 'self' } }, { key: 'host', name: 'Host', type: 'reference', ref: { to: 'section:people' } }],
    entries: [{ key: 'm1', title: 'March', vals: {} }, { key: 'm2', title: 'April', vals: { next: '@m1', host: '@people/ann' } }],
    related: [{ target: 'slot:books', fields: ['title'], title: 'Books' }], actions: [{ id: 'find', name: 'Link a book', op: 'link_record', target: 'slot:books' }] },
    { key: 'people', name: 'People', fields: [{ key: 'n', name: 'Note', type: 'text' }], entries: [{ key: 'ann', title: 'Ann', vals: {} }] }] };
const parsed = A.packParse(JSON.stringify(PK)); assert.deepEqual(J(parsed.warnings), [], 'a valid format 4 pack raises no warnings: ' + J(parsed.warnings).join(' | '));
assert.equal(A.__run(`packFormatNeeded(${q(J(parsed.pack))})`), 4, 'slots and reference fields need format 4'); assert.equal(A.PACK_FORMAT, 6, "this build reads pack format 6");
assert.equal(J(parsed.pack).permissions.slots[0].id, 'books'); assert.equal(J(parsed.pack).sections[0].related[0].target, 'slot:books'); assert.equal(J(parsed.pack).sections[0].actions[0].target, 'slot:books');
const old = A.packParse(JSON.stringify({ ...PK, format: 3 })); assert.ok(J(old.warnings).some(w => /format 4/.test(w)), 'a pack that uses format 4 but says 3 is told so');
const bad = A.packParse(JSON.stringify({ ...PK, id: 'bad', sections: [{ key: 's', name: 'S', fields: [{ key: 'a', name: 'A', type: 'reference', ref: { to: 'section:nowhere' } }, { key: 'b', name: 'B', type: 'reference', ref: { to: 'slot:undeclared' } }, { key: 'c', name: 'C', type: 'reference' }], entries: [{ title: 'x', vals: { a: '@z' } }] }], permissions: { sections: [{ id: 'sec:x-lib1', capabilities: [{ id: 'search_records' }] }, { id: 'slot:undeclared', capabilities: [{ id: 'search_records' }] }] } }));
assert.deepEqual(J(bad.pack.sections[0].fields.map(f => f.type)), ['text', 'text', 'text'], 'a reference that cannot work becomes text, with a warning each'); assert.equal(J(bad.warnings).filter(w => /became a text field/.test(w)).length, 3);
assert.ok(J(bad.warnings).some(w => /cannot name one of your sections directly/.test(w)), 'a pack cannot name a section of yours'); assert.ok(J(bad.warnings).some(w => /does not declare that slot/.test(w)), 'a slot must be declared'); assert.equal(J(bad.pack.permissions || { sections: [] }).sections.length, 0, 'neither request survived');

/* ---------- 4. install: slots start unbound; references inside the pack are real ---------- */
const pack = J(parsed.pack); A.packInstall(pack, { kind: 'file' }); A.flush();
const meet = A.S.csections.find(s => s.pk === 'meet'), people = A.S.csections.find(s => s.pk === 'people');
assert.equal(meet.fields.find(f => f.pk === 'host').ref.to, 'sec:' + people.id, '"section:people" became the real section id'); assert.equal(meet.fields.find(f => f.pk === 'next').ref.to, 'sec:' + meet.id, '"self" is this section');
const m2 = A.S.centries.find(e => e.sid === meet.id && e.pk === 'm2'), m1 = A.S.centries.find(e => e.sid === meet.id && e.pk === 'm1'), ann = A.S.centries.find(e => e.sid === people.id && e.pk === 'ann');
assert.equal(m2.vals[meet.fields.find(f => f.pk === 'next').id], `sec:${meet.id}/${m1.id}`, "'@m1' → the entry it names"); assert.equal(m2.vals[meet.fields.find(f => f.pk === 'host').id], `sec:${people.id}/${ann.id}`, "'@people/ann' → an entry of another section of the pack");
const slotF = meet.fields.find(f => f.pk === 'book'); assert.equal(slotF.ref.to, 'slot:books');
assert.ok(/Choose which section/.test(run(A, `saFieldWhy(S.csections.find(s => s.id === ${q(meet.id)}), ${q(slotF)})`)), 'a slot nobody has bound says so');
assert.equal(run(A, `saFieldTarget(S.csections.find(s => s.id === ${q(meet.id)}), ${q(slotF)})`), '', 'unbound: nothing to search');
assert.equal(A.S.packs.find(r => r.packId === 'bookclub').perms.slots[0].id, 'books', 'the declared slots are kept on the pack record, so every device can show them');
assert.equal(api(A, 'bookclub', 'search', 'slot:books', 'dune').ok, false, 'nothing is allowed by default'); wait(10);

/* ---------- 5. binding + permissions through a slot ---------- */
grant(A, 'bookclub', 'slot:books.search_records', { fields: ['title'] }); grant(A, 'bookclub', 'slot:books.view_record_summary', { fields: ['title'] });
let r = api(A, 'bookclub', 'search', 'slot:books', 'dune'); assert.equal(r.ok, false); assert.ok(/not chosen/.test(r.why), 'granted but unbound: refused, and it says why: ' + r.why);
assert.equal(run(A, `saBindSlot('bookclub', 'books', 'sec:x-lib1')`), true); A.flush();
assert.equal(state(A, 'bookclub', 'slot:books.search_records'), 'revoked', 'choosing a section turns off what was allowed before the choice (a different section is a different decision)');
wait(10); grant(A, 'bookclub', 'slot:books.search_records', { fields: ['title'] }); grant(A, 'bookclub', 'slot:books.view_record_summary', { fields: ['title'] });
r = api(A, 'bookclub', 'search', 'slot:books', 'dune'); assert.equal(r.ok, true, r.why); assert.deepEqual(r.records, [{ id: dune, title: 'Dune (1965)' }], 'search through the slot sees titles only');
assert.equal(run(A, `saFieldTarget(S.csections.find(s => s.id === ${q(meet.id)}), ${q(slotF)})`), 'sec:x-lib1', 'the reference field now searches the chosen section'); assert.equal(run(A, `saFieldWhy(S.csections.find(s => s.id === ${q(meet.id)}), ${q(slotF)})`), '');
assert.equal(api(A, 'bookclub', 'summary', 'slot:books', dune, ['title', 'f:auth']).ok, false, 'a field that was not granted is refused'); assert.ok(/f:auth/.test(api(A, 'bookclub', 'summary', 'slot:books', dune, ['title', 'f:auth']).why));
wait(10); grant(A, 'bookclub', 'slot:books.view_record_summary', { fields: ['title', 'f:auth'] }); r = api(A, 'bookclub', 'summary', 'slot:books', dune, ['title', 'f:auth']); assert.deepEqual(r.record, { id: dune, title: 'Dune (1965)', 'f:auth': 'Herbert' }, 'a field of the chosen section is granted by its stable id');
assert.equal(api(A, 'bookclub', 'summary', 'slot:books', dune, ['title', 'f:rate']).ok, false, 'the rating was not granted'); assert.equal(api(A, 'bookclub', 'details', 'slot:books', dune).ok, false, 'details are a separate permission that was never given');
assert.deepEqual(api(A, 'bookclub', 'fields', 'slot:books').ok, false, 'discovering the fields is a separate permission too');
A.S.csections.find(s => s.id === 'x-lib1').fields.find(f => f.id === 'auth').name = 'Writer'; assert.equal(api(A, 'bookclub', 'summary', 'slot:books', dune, ['title', 'f:auth']).ok, true, 'renaming a field changes nothing: grants name fields by stable id');
/* writing: only what the pack made, only fields granted */
grant(A, 'bookclub', 'slot:books.create_record'); r = api(A, 'bookclub', 'create', 'slot:books', { title: 'Hyperion', 'f:auth': 'Simmons', 'f:nope': 'x' }); assert.equal(r.ok, true, r.why); const hyp = r.id;
assert.equal(A.S.centries.find(e => e.id === hyp).sid, 'x-lib1'); assert.equal(A.S.centries.find(e => e.id === hyp).vals.auth, 'Simmons'); assert.ok(!('f:nope' in A.S.centries.find(e => e.id === hyp).vals), 'unknown fields are left out');
assert.equal(A.S.pkact.find(e => e.op === 'create' && e.rec === hyp).target, 'sec:x-lib1', 'the audit records the real section: "made by this pack" survives a re-binding');
grant(A, 'bookclub', 'slot:books.update_specific_fields', { fields: ['title'], records: 'pack-created' }); assert.equal(api(A, 'bookclub', 'update', 'slot:books', hyp, { title: 'Hyperion (1989)' }).ok, true); assert.equal(A.S.centries.find(e => e.id === hyp).title, 'Hyperion (1989)');
assert.equal(api(A, 'bookclub', 'update', 'slot:books', dune, { title: 'hacked' }).ok, false, 'a record the pack did not make cannot be changed'); assert.equal(api(A, 'bookclub', 'update', 'slot:books', hyp, { 'f:auth': 'x' }).ok, false, 'a field outside the grant cannot be changed'); assert.equal(A.S.centries.find(e => e.id === dune).title, 'Dune (1965)');
grant(A, 'bookclub', 'slot:books.delete_own_records'); assert.equal(api(A, 'bookclub', 'remove', 'slot:books', dune).ok, false, 'it cannot delete what it did not make'); assert.ok(A.S.centries.some(e => e.id === dune));
/* linking: the pack's own entries to any section */
grant(A, 'bookclub', 'slot:books.link_records'); grant(A, 'bookclub', 'slot:books.view_relationships');
assert.equal(api(A, 'bookclub', 'link', m1.id, 'slot:books', dune).ok, true); assert.deepEqual(api(A, 'bookclub', 'links', m1.id, 'slot:books').ids, [dune]); assert.deepEqual(J(A.S.centries.find(e => e.id === m1.id).links), [{ t: 'sec:x-lib1', id: dune }], 'a link names the real section');
assert.equal(api(A, 'bookclub', 'link', emma, 'slot:books', emma).ok, false, 'a pack can only link its own entries');
/* re-binding: the old grants stop, the old links keep pointing at the old record, ownership holds */
const lib2 = mkSection(A, { id: 'lib2', name: 'Wishlist', fields: [] }); const want = mkEntry(A, 'x-lib2', 'Neuromancer'); wait(10);
A.__run(`saBindSlot('bookclub', 'books', 'sec:x-lib2')`); for (const k of ['search_records', 'create_record', 'link_records', 'update_specific_fields']) assert.equal(state(A, 'bookclub', 'slot:books.' + k), 'revoked', k + ' was turned off by the re-binding');
r = api(A, 'bookclub', 'search', 'slot:books', 'neuro'); assert.equal(r.ok, false, 'nothing works after re-binding until the person allows it again'); wait(10); grant(A, 'bookclub', 'slot:books.search_records', { fields: ['title'] });
assert.deepEqual(api(A, 'bookclub', 'search', 'slot:books', 'neuro').records, [{ id: want, title: 'Neuromancer' }]); assert.deepEqual(api(A, 'bookclub', 'search', 'slot:books', 'hyper').records, [], 'it searches the new section only');
assert.equal(run(A, `saResolve('sec:x-lib1/${dune}')`).state, 'ok', 'references to the old section still resolve: they name the section, not the slot');
/* a deleted section: unbound, refused with a reason, never silently re-bound */
A.S.csections = A.S.csections.filter(s => s.id !== 'x-lib2'); r = api(A, 'bookclub', 'search', 'slot:books', 'neuro'); assert.equal(r.ok, false); assert.ok(/gone|chosen/.test(r.why), r.why); assert.equal(run(A, "saSlotTarget('bookclub', 'books')"), '', 'the binding does not follow another section'); assert.equal(A.S.packs.find(x => x.packId === 'bookclub').slots.books, 'sec:x-lib2', 'the choice is remembered (so the manager can say it was deleted)');
assert.equal(run(A, "saBindSlot('bookclub', 'books', 'sec:x-missing')"), false, 'a slot cannot be bound to a section that does not exist'); assert.equal(run(A, "saBindSlot('bookclub', 'books', 'vault')"), false); assert.equal(run(A, "saBindSlot('bookclub', 'nope-slot', 'tasks')"), true, 'binding an undeclared slot name is harmless (nothing asks for it)');

/* ---------- 6. built-in sections through a slot, and the 0.9.1 forms keep working ---------- */
A.__run(`saBindSlot('bookclub', 'books', 'tasks')`); wait(10); grant(A, 'bookclub', 'slot:books.search_records', { fields: ['title'] }); r = api(A, 'bookclub', 'search', 'slot:books', 'milk'); assert.equal(r.ok, true, r.why); assert.equal(r.records[0].title, 'Buy milk', 'a slot can mean Tasks: it then has Tasks’ own fields');
assert.equal(api(A, 'bookclub', 'summary', 'slot:books', r.records[0].id, ['title', 'notes']).ok, false, 'notes were not granted');
assert.equal(api(A, 'bookclub', 'search', 'contacts', 'a').ok, false, 'contacts are a target since 0.10.2, but nothing is allowed until the person allows it'); assert.deepEqual(run(A, "pkpTarget('contacts').caps.view_record_summary.defFields"), ['title'], 'and the default is the name only: personal details have to be named');
assert.deepEqual(run(A, "pkpTarget('sec:x-lib1').caps.search_records.fields"), ['title', 'f:auth', 'f:tg'], 'a custom section is described by its own fields (stable ids), searchable ones only');
grant(A, 'bookclub', 'pack:bookclub.list_records'); assert.equal(api(A, 'bookclub', 'list', 'pack:bookclub').ok, true, 'the 0.9.1 form pack:<id> still works (its own sections are free to read)');

/* ---------- 7. update keeps everything the person did; removal ends the pack's reach ---------- */
const upd = J(A.packParse(JSON.stringify({ ...PK, version: '1.1.0', sections: [{ ...PK.sections[0], fields: [...PK.sections[0].fields, { key: 'with', name: 'Read with', type: 'reference', ref: { to: 'section:people', multi: true } }] }, PK.sections[1]] })));
A.__run(`saBindSlot('bookclub', 'books', 'sec:x-lib1')`); A.S.centries.find(e => e.id === m2.id).vals[slotF.id] = ref; A.packInstall(upd.pack, { kind: 'file' });
assert.equal(A.S.csections.filter(s => s.packId === 'bookclub').length, 2, 'an update is not a second copy'); assert.equal(A.S.centries.find(e => e.id === m2.id).vals[slotF.id], ref, 'what the person chose in a reference field stays');
assert.equal(A.S.packs.find(x => x.packId === 'bookclub').slots.books, 'sec:x-lib1', 'the slot binding survives an update'); assert.ok(A.S.csections.find(s => s.id === meet.id).fields.some(f => f.pk === 'with' && f.ref.multi), 'a new reference field was added');
assert.equal(A.S.centries.filter(e => e.sid === meet.id).length, 2, 'entries the person already has are not duplicated');
await A.pksRemove('bookclub', false); A.flush(); assert.equal(A.S.packs.find(x => x.packId === 'bookclub').slots, undefined, 'removing a pack ends its slot bindings'); assert.equal(api(A, 'bookclub', 'search', 'slot:books', 'x').ok, false, 'and its permissions'); assert.ok(A.S.centries.some(e => e.id === m2.id), 'the person’s data stays');
assert.equal(run(A, `saResolve(S.centries.find(e => e.id === ${q(m2.id)}).vals[${q(meet.fields.find(f => f.pk === 'next').id)}]).state`), 'ok', 'references keep resolving after the pack is removed (the sections are the person’s now)');

/* ---------- 7b. export: references round-trip; a pointer to a section that is not exported becomes a slot ---------- */
{
  const X = dev('Exp'); mkSection(X, { id: 'lib', name: 'Library', fields: [{ id: 'a', name: 'Author', type: 'text' }] }); mkSection(X, { id: 'oth', name: 'Wishlist' });
  mkSection(X, { id: 'log', name: 'Log', fields: [{ id: 'b', name: 'Book', type: 'reference', ref: { to: 'sec:x-lib' } }, { id: 'p', name: 'Prev', type: 'reference', ref: { to: 'self' } }, { id: 'w', name: 'Wish', type: 'reference', ref: { to: 'sec:x-oth', multi: true } }, { id: 't', name: 'Task', type: 'reference', ref: { to: 'tasks' } }] });
  X.S.centries.push(X.xeNormalise({ id: 'dune', sid: 'x-lib', title: 'Dune', vals: { a: 'H' }, created: 2 }), X.xeNormalise({ id: 'l1', sid: 'x-log', title: 'July', created: 3, vals: { b: 'sec:x-lib/dune', w: ['sec:x-oth/zz'] } }), X.xeNormalise({ id: 'l2', sid: 'x-log', title: 'Aug', created: 1, vals: { p: 'sec:x-log/l1' } }));
  const pk = J(X.__run(`packFromSections([S.csections.find(s => s.id === 'x-lib'), S.csections.find(s => s.id === 'x-log')], { name: 'Export' }, true)`));
  assert.deepEqual(pk.sections[1].fields.map(f => f.ref && f.ref.to), ['section:library', 'self', 'slot:wishlist', 'tasks'], 'a pointer inside the export, to itself, to a section that is not exported (→ a slot), and to a built-in section'); assert.equal(pk.permissions.slots[0].id, 'wishlist'); assert.equal(pk.format, 4);
  assert.deepEqual(pk.sections[1].entries.map(e => e.vals), [{ b: '@library/e1' }, { p: '@e1' }], 'values that point at exported entries become keys; a value that pointed outside is left out (it would mean nothing elsewhere)');
  const back = X.packParse(JSON.stringify(pk)); assert.deepEqual(J(back.warnings), [], 'what we export we read without a warning'); X.packInstall(back.pack, { kind: 'file' });
  const lg = X.S.csections.find(s => s.packId === 'export' && s.pk === 'log'), lb = X.S.csections.find(s => s.packId === 'export' && s.pk === 'library'), ee = X.S.centries.filter(x => x.sid === lg.id);
  assert.equal(ee.find(x => x.title === 'July').vals[lg.fields[0].id], `sec:${lb.id}/${X.S.centries.find(x => x.sid === lb.id).id}`, 'and it points at the real entry after the import'); assert.equal(lg.fields[2].ref.to, 'slot:wishlist');
  const noEntries = J(X.__run(`packFromSections([S.csections.find(s => s.id === 'x-log')], { name: 'Empty' }, false)`)); assert.equal(noEntries.sections[0].fields[0].ref.to, 'slot:library', 'exported alone, a pointer at a section that is not there asks the installer to choose'); assert.equal(noEntries.sections[0].entries.length, 0);
}

/* ---------- 7c. bundles: a pack may suggest which section of an earlier pack its slot means (a suggestion only) ---------- */
{
  const b = J(A.__run(`bundleClean(${q({ opentick: 'bundle', format: 1, id: 'b', name: 'B', packs: [{ id: 'library' }, { id: 'bookclub', slots: { books: 'library:lib', 'Bad Slot': 'x:y', more: 'nocolon' } }] })}).bundle`));
  assert.deepEqual(b.packs[1].slots, { books: 'library:lib' }, 'only well-formed suggestions are kept'); assert.equal(b.packs[0].slots, undefined);
  assert.equal(A.__run(`bundleQuiet({ pack: ${q(J(A.packParse(JSON.stringify(PK)).pack))}, warnings: [] })`), false, 'a pack with slots is never installed quietly: the person chooses the section');
}

/* ---------- 8. two devices, unencrypted and encrypted: references, bindings and permissions travel; nothing widens ---------- */
for (const enc of [false, true]) {
  const folder = enc ? 'Enc2' : 'Plain2', S1 = dev(folder), S2 = dev(folder), tag = enc ? ' (encrypted sync)' : ' (plain sync)', ID = enc ? 'q' : 'e';
  mkSection(S1, { id: ID + '1', name: 'Library', fields: [] }); const bk = mkEntry(S1, `x-${ID}1`, 'Dune'); mkSection(S1, { id: ID + '2', name: 'Log', fields: [{ id: 'b', name: 'Book', type: 'reference', ref: { to: `sec:x-${ID}1` } }] }); mkEntry(S1, `x-${ID}2`, 'July', { b: `sec:x-${ID}1/${bk}` });
  S1.packInstall(J(S1.packParse(JSON.stringify({ ...PK, id: 'club2' })).pack), { kind: 'file' }); S1.__run(`saBindSlot('club2', 'books', 'sec:x-${ID}1')`); wait(10); S1.__run(`pkpGrant('club2', 'slot:books.search_records', { fields: ['title'] }, '1.0.0')`); S1.flush();
  if (enc) { await S1.vaultEnable(PASS, { local: true, backup: true, sync: true }, {}); await S1.vDrain(); }
  await sync(S1);
  if (enc) { const body = srv.files.get(`/dav/${folder}/opentick.json`).body, env = JSON.parse(body); assert.equal(env.enc, 1, 'the cloud file is sealed'); for (const w of ['Dune', 'July', 'club2', 'books', 'slot:', `x-${ID}1`]) assert.ok(!body.includes(w), `“${w}” is not readable in the cloud file`); await S2.vaultJoin(env.vault, 'p', PASS, { local: false }); await S2.syncNow(true); assert.equal(S2.Sync.state, 'ok', S2.Sync.msg); } else await sync(S2);
  const e2 = S2.S.csections.find(s => s.id === `x-${ID}2`); assert.ok(e2, 'the section arrived' + tag); assert.equal(e2.fields[0].type, 'reference', 'the field type survived' + tag); assert.equal(run(S2, `saResolve(S.centries.find(e => e.sid === 'x-${ID}2').vals.b).label`), 'Dune', 'the reference resolves on the other device' + tag);
  assert.equal(S2.S.packs.find(x => x.packId === 'club2').slots.books, `sec:x-${ID}1`, 'the binding followed the pack' + tag); assert.equal(state(S2, 'club2', 'slot:books.search_records'), 'granted', 'so did the permission' + tag); assert.equal(S2.S.packs.find(x => x.packId === 'club2').perms.slots[0].id, 'books');
  /* deleting the section on one device unbinds it on the other; the permission does not move to another section */
  S2.S.csections = S2.S.csections.filter(s => s.id !== `x-${ID}1`); S2.S.centries = S2.S.centries.filter(e => e.sid !== `x-${ID}1`); S2.flush(); await sync(S2, S1);
  assert.equal(run(S1, "saSlotTarget('club2', 'books')"), '', 'the deleted section left the slot unbound on the first device too' + tag); assert.equal(run(S1, `saResolve(S.centries.find(e => e.sid === 'x-${ID}2').vals.b).state`), 'nosection', 'and the reference says the section is gone' + tag);
  assert.equal(api(S1, 'club2', 'search', 'slot:books', 'dune').ok, false, 'no permission falls to some other section' + tag);
  S1.__run("pkpRevoke('club2', 'slot:books.search_records')"); wait(10); S1.flush(); await sync(S1, S2); assert.equal(state(S2, 'club2', 'slot:books.search_records'), 'revoked', 'revoking on one device wins on the other' + tag);
  /* offline edit then conflict: the same reference field edited on both devices: newest wins, nothing is lost or invented */
  const book2 = mkEntry(S1, `x-${ID}2`, 'August'); await sync(S1, S2); wait(10);
  S1.S.centries.find(e => e.id === book2).title = 'August (S1)'; S1.flush(); wait(1000); S2.S.centries.find(e => e.id === book2).title = 'August (S2)'; S2.S.centries.find(e => e.id === book2).u = clock.t + 1; S2.flush(); await sync(S1, S2, S1);
  assert.equal(S1.S.centries.find(e => e.id === book2).title, S2.S.centries.find(e => e.id === book2).title, 'both devices agree after a conflict' + tag);
}
console.log('section access tests passed (discovery, stable targets, reference fields, slots, granular permissions, re-binding, deletion, format 4, install/update/remove, two devices)');
process.exit(0);
