// Notes remember where you were (0.10.1), the logic without a browser: where to scroll to, what is stored (and what is refused), the cap, forgetting deleted notes,
// and that it is device-only. The real-layout behaviour is test/browser/test_notescroll.py.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeApp, fakeIndexedDB } from './harness.mjs';
const J = o => JSON.parse(JSON.stringify(o)), KEY = 'opentick.notescroll.v1';
const mk = (store = {}) => makeApp({ store, indexedDB: fakeIndexedDB() });
const T = (a, saved, max) => J(a.__run(`nsTarget(${JSON.stringify(saved)}, ${max})`));

/* ---------- where to scroll to ---------- */
{ const a = mk();
  assert.equal(T(a, [1500, 6000], 6000), 1500, 'the note is as long as it was: the same offset');
  assert.equal(T(a, [1500, 6000], 6020), 1500, 'a few pixels of difference (a font loading): still the same offset');
  assert.equal(T(a, [1500, 6000], 3000), 750, 'much shorter: the same fraction of it');
  assert.equal(T(a, [1500, 6000], 12000), 3000, 'much longer: the same fraction of it');
  assert.equal(T(a, [5900, 6000], 100), 98, 'never beyond the end');
  assert.equal(T(a, [1500, 6000], 0), 0, 'a note that no longer scrolls: the top');
  assert.equal(T(a, null, 5000), 0, 'nothing stored: the top');
  assert.equal(T(a, [0, 0], 5000), 0); assert.equal(T(a, [10, 0], 5000), 0, 'a damaged pair does not give NaN'); }

/* ---------- what is stored, and what is not believed ---------- */
{ const store = { [KEY]: JSON.stringify({ last: 'n1', list: { sc: 'all', p: [300, 2000] }, notes: { n1: { m: { blocks: [1500, 6000], write: [10, 20], bogus: [1, 2] }, t: 5 }, n2: { m: { blocks: ['x', -5] }, t: 1 }, n3: 'nope', n4: { m: { preview: [Infinity, 1] } } } }) };
  const a = mk(store), st = J(a.__run('nsLoad()'));
  assert.deepEqual(Object.keys(st.notes), ['n1'], 'only well-formed entries are kept'); assert.deepEqual(st.notes.n1.m, { blocks: [1500, 6000], write: [10, 20] }, 'and only the known views'); assert.equal(st.last, 'n1'); assert.deepEqual(st.list, { sc: 'all', p: [300, 2000] }); }
for (const raw of ['not json', '[]', '42', '"x"', 'null', '{"notes":[1,2],"last":{"a":1},"list":"x"}']) { const a = mk({ [KEY]: raw }), st = J(a.__run('nsLoad()')); assert.deepEqual(st, { last: '', list: null, notes: {} }, `damaged storage (${raw}) is an empty memory, not an error`); }
{ const a = mk(); a.__run(`S.notes = []; globalThis.__st = nsLoad(); for (let i = 0; i < 400; i++) __st.notes['n' + i] = { m: { blocks: [100 + i, 5000] }, t: i }; nsFlush();`); const o = JSON.parse(a.__run('localStorage.getItem(NS_KEY)')); const ids = Object.keys(o.notes);
  assert.equal(ids.length, 150, 'the memory is capped'); assert.ok(ids.includes('n399') && !ids.includes('n0'), 'and it is the least recently used that go'); }

/* ---------- forgetting ---------- */
{ const a = mk(); const n = a.newNote({ title: 'Keep', body: 'x' }), g = a.newNote({ title: 'Gone', body: 'y' }); a.S.notes.push(n, g); a.flush();
  a.__run(`globalThis.__st = nsLoad(); __st.notes[${JSON.stringify(n.id)}] = { m: { blocks: [500, 3000] }, t: 2 }; __st.notes[${JSON.stringify(g.id)}] = { m: { blocks: [500, 3000] }, t: 3 }; nsFlush();`);
  a.S.notes = a.S.notes.filter(x => x.id !== g.id); a.flush(); a.__run('nsFlush()'); const ids = Object.keys(JSON.parse(a.__run('localStorage.getItem(NS_KEY)')).notes); assert.deepEqual(ids, [n.id], 'a deleted note is forgotten');
  a.__run('Vault.locked = true; S.notes = []'); a.__run('nsFlush()'); assert.deepEqual(Object.keys(JSON.parse(a.__run('localStorage.getItem(NS_KEY)')).notes), [n.id], 'while the data is locked (no notes visible) nothing is forgotten'); a.__run('Vault.locked = false');
  await a.__run('wipeAll({ files: false })'); assert.equal(a.__run('localStorage.getItem(NS_KEY)'), null, 'deleting everything deletes this too'); }

/* ---------- device-only ---------- */
{ const a = mk(); a.S.notes.push(a.newNote({ title: 'Secret title', body: 'secret body' })); a.flush(); a.__run(`globalThis.__st = nsLoad(); __st.notes[S.notes[S.notes.length-1].id] = { m: { blocks: [900, 5000] }, t: 1 }; __st.last = S.notes[S.notes.length-1].id; nsFlush();`);
  const raw = a.__run('localStorage.getItem(NS_KEY)'); assert.equal(/secret/i.test(raw), false, 'ids and numbers only: no note text');
  assert.equal(JSON.stringify(a.S).includes('notescroll'), false, 'not in the data that syncs'); assert.equal(a.__run('exportBody()').includes('"blocks":[900'), false, 'not in a backup or export');
  const doc = readFileSync(new URL('../docs/SYNC-AUDIT.md', import.meta.url), 'utf8'); assert.ok(doc.includes('opentick.notescroll.v1'), 'docs/SYNC-AUDIT.md has a row for it'); }
console.log('notes scroll tests passed (target maths, strict loading, cap, forgetting, device-only)');
process.exit(0);
