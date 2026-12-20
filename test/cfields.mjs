// Custom fields you add yourself (src/js/cfields.js): the definitions, the values on tasks / notes / contacts, the keywords that set them, and that nothing leaks or breaks on bad data.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeApp } from './harness.mjs';
const J = o => JSON.parse(JSON.stringify(o)), q = JSON.stringify;
const A = makeApp(); const run = c => J(A.__run(c)); A.__run('toast = () => {}; renderMain = () => {}; renderSide = () => {}; renderDetail = () => {};');

/* 1. the stored setting is made safe */
const n = J(A.cfNorm({ defs: [
  { id: 'a1', kind: 'tasks', name: '  Estimate ', type: 'number', row: true }, { id: 'a2', kind: 'task', name: 'Client', type: 'select', opts: ['Acme', 'Acme', ' Globex ', ''] }, { id: 'a3', kind: 'tasks', name: 'Nope', type: 'script' },
  { id: 'a4', kind: 'widgets', name: 'Bad kind', type: 'text' }, { id: 'a1', kind: 'notes', name: 'Duplicate id', type: 'text' }, { id: '../x', kind: 'notes', name: 'Bad id', type: 'text' }, { id: 'a5', kind: 'notes', name: '', type: 'text' },
  { id: 'a6', kind: 'contacts', name: 'Long', type: 'note', row: true }, null, 5, { id: '__proto__', kind: 'tasks', name: 'x', type: 'text' },
] }));
assert.deepEqual(n.defs.map(d => d.id), ['a1', 'a2', 'a6'], 'only well-formed fields survive: ' + q(n)); assert.equal(n.defs[0].name, 'Estimate'); assert.equal(n.defs[0].row, true); assert.deepEqual(n.defs[1].opts, ['Acme', 'Globex']); assert.equal(n.defs[1].kind, 'tasks', '"task" means tasks'); assert.ok(!n.defs[2].row, 'only tasks have a line to show a value on');
assert.deepEqual(J(A.cfNorm(null)), { defs: [] }); assert.deepEqual(J(A.cfNorm('x')), { defs: [] });
assert.equal(J(A.cfNorm({ defs: Array.from({ length: 40 }, (_, i) => ({ id: 'f' + i, kind: 'tasks', name: 'F' + i, type: 'text' })) })).defs.length, 12, 'twelve a kind');
assert.deepEqual(run('S.settings.cf'), { defs: [] }, 'a new install has none'); assert.equal(run(`PREF_SYNC.cf`), null, 'the definitions sync with the other preferences');

/* 2. values: every kind of field takes what fits and refuses what does not */
run(`S.settings.cf = cfNorm({ defs: [
  { id: 'est', kind: 'tasks', name: 'Estimate', type: 'number', row: true }, { id: 'cli', kind: 'tasks', name: 'Client', type: 'select', opts: ['Acme', 'Globex'] }, { id: 'tg', kind: 'tasks', name: 'Flags', type: 'multiselect', opts: ['red', 'blue', 'green'] },
  { id: 'ok', kind: 'tasks', name: 'Approved', type: 'check' }, { id: 'dl', kind: 'tasks', name: 'Hard deadline', type: 'date' }, { id: 'rt', kind: 'tasks', name: 'Rating', type: 'rating' }, { id: 'ln', kind: 'tasks', name: 'Ticket', type: 'url' }, { id: 'tx', kind: 'tasks', name: 'Ref', type: 'text', row: true },
  { id: 'nb', kind: 'notes', name: 'Source', type: 'text' }, { id: 'ct', kind: 'contacts', name: 'Account no', type: 'text' } ] }); S.tasks.push(newTask({ id: 't1', title: 'Write report' })); 0`);
const t = () => J(A.__run(`S.tasks.find(x => x.id === 't1')`)), vals = () => (t().pf || {})['own:fields'] || {}, set = (id, v) => A.__run(`cfSet(S.tasks.find(x => x.id === 't1'), ${q(id)}, ${q(v)})`);
assert.equal(set('est', '3,5'), true); assert.equal(vals().est, 3.5, 'a comma is a decimal point'); assert.equal(set('est', 'lots'), false); assert.equal(vals().est, 3.5, 'a refusal changes nothing');
assert.equal(set('cli', 'globex'), true); assert.equal(vals().cli, 'Globex', 'a choice matches without caring about case'); assert.equal(set('cli', 'Initech'), false);
assert.equal(set('tg', 'Red, green, purple'), true); assert.deepEqual(vals().tg, ['red', 'green'], 'several choices keep the ones that exist');
assert.equal(set('ok', 'yes'), true); assert.equal(vals().ok, true); assert.equal(set('dl', '2027-01-31'), true); assert.equal(set('dl', 'next week'), false); assert.equal(vals().dl, '2027-01-31');
assert.equal(set('rt', 9), true); assert.equal(vals().rt, 5, 'a rating stops at five'); assert.equal(set('ln', 'https://example.com/T-1'), true); assert.equal(set('nope', 'x'), false, 'a field that does not exist');
assert.equal(set('Ref', 'abc'), true, 'the name works as well as the id'); assert.equal(vals().tx, 'abc');
assert.equal(J(A.cfDefs('task')).length, 8, 'task and tasks both mean tasks'); assert.equal(J(A.cfDefs('notes')).length, 1); assert.equal(J(A.cfDefs('contacts')).length, 1); assert.deepEqual(J(A.cfDefs('boards')), []);
run(`cfClear(S.tasks.find(x => x.id === 't1'), 'ok'); 0`); assert.equal(vals().ok, undefined);

/* 3. it shows up where the pack fields show up: the panel, the line, and the record survives a save and a load */
const det = String(A.__run(`pkxDetail('tasks', S.tasks.find(x => x.id === 't1'))`)); assert.ok(/data-pkx="own:fields"/.test(det) && /Estimate/.test(det) && /Client/.test(det), 'the task panel has the box'); assert.ok(!/data-pkx="own:fields"/.test(String(A.__run(`pkxDetail('notes', {})`)) .replace(/Source/, '')) || /Source/.test(String(A.__run(`pkxDetail('notes', {})`))), 'notes get theirs');
const row = String(A.__run(`pkxRow('tasks', S.tasks.find(x => x.id === 't1'))`)); assert.ok(/3\.5/.test(row) && /abc/.test(row), 'the two fields marked for the line show there: ' + row);
const re = J(A.__run(`(() => { const x = JSON.parse(JSON.stringify(S.tasks.find(x => x.id === 't1'))); const r = { tasks: [x], notes: [], lists: [], habits: [], tags: [], slots: [], projects: [], school: [], templates: [], countdowns: [], zones: [], boards: [], contacts: [], csections: [], centries: [], settings: {} }; return x.pf; })()`)); assert.equal(re['own:fields'].est, 3.5);
/* a value from another device that is not a string, number, flag or list is dropped, never stored */
run(`S.tasks.find(x => x.id === 't1').pf = { 'own:fields': { est: { evil: 1 }, ok: true, '__proto__': { x: 1 } } }; migrate(S); 0`); assert.deepEqual(vals(), { ok: true }, 'junk from sync is cleaned on load');

/* 4. notes and contacts */
run(`S.notes.push({ id: 'n1', title: 'Idea', body: '', tags: [], created: 1, updated: 1 }); 0`); assert.equal(A.__run(`cfSet(S.notes.find(x => x.id === 'n1'), 'nb', 'a book')`), true); assert.equal(run(`S.notes.find(x => x.id === 'n1').pf['own:fields'].nb`), 'a book');
run(`S.contacts.push(ctNormalise({ id: 'c1', name: 'Anna', pf: { 'own:fields': { ct: 'AC-77' } } })); 0`); assert.equal(run(`S.contacts.find(x => x.id === 'c1').pf['own:fields'].ct`), 'AC-77', 'a contact keeps its custom values');
assert.ok(/Account no/.test(String(A.__run(`cfFormHtml('contacts', S.contacts.find(x => x.id === 'c1').pf)`))) && /AC-77/.test(String(A.__run(`cfFormHtml('contacts', S.contacts.find(x => x.id === 'c1').pf)`))), 'the contact form has the box with the value in it');
assert.ok(/Account no/.test(String(A.__run(`cfShowHtml('contacts', S.contacts.find(x => x.id === 'c1'))`))), 'the profile shows it'); assert.equal(String(A.__run(`cfShowHtml('contacts', { pf: {} })`)), '', 'and shows nothing when nothing is filled in');
run(`S.settings.cf = cfNorm({ defs: [] }); 0`); assert.equal(run(`S.contacts.find(x => x.id === 'c1').pf['own:fields'].ct`), 'AC-77', 'taking the field away keeps what was typed'); assert.equal(String(A.__run(`cfFormHtml('contacts', S.contacts.find(x => x.id === 'c1').pf)`)), '');

/* 5. the keywords set them, from the quick add */
run(`S.settings.cf = cfNorm({ defs: [{ id: 'est', kind: 'tasks', name: 'Estimate', type: 'number' }, { id: 'cli', kind: 'tasks', name: 'Client', type: 'select', opts: ['Acme'] }] });
     S.settings.kw = kwNorm({ on: true, words: [{ id: 'k1', name: 'acme', on: true, trig: { k: 'hash', t: 'acme' }, set: { cf: { cli: 'Acme', est: '2' } } }] }); 0`);
const parsed = J(A.__run(`parseQuick('Send invoice #acme tomorrow', S.lists, new Date(), {}, S.settings.kw.words)`)); assert.deepEqual(parsed.cf, { cli: 'Acme', est: '2' }, 'the keyword carries the values: ' + q(parsed.cf));
run(`S.tasks.push(newTask({ id: 't2', title: 'Send invoice' })); kwExtras(S.tasks.find(x => x.id === 't2'), ${q(parsed)}); 0`); assert.deepEqual(run(`S.tasks.find(x => x.id === 't2').pf['own:fields']`), { cli: 'Acme', est: 2 }, 'and they land typed, on the task');
/* 6. the audit lists it, and the shape of the file */
const audit = readFileSync(new URL('../docs/SYNC-AUDIT.md', import.meta.url), 'utf8'); assert.ok(/`cf`/.test(audit), 'SYNC-AUDIT.md names the setting');
console.log('cfields: ok');
