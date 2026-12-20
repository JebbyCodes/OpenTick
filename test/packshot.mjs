// 0.11.0: pictures of library packs. The index may list pictures for a pack or bundle (a look each: dark, light, glass, theme-0..3); the app keeps only ids it knows and
// names that are plain text; a picture's address is made only from a valid pack id and look; the website link carries the look after the # and nothing else; the
// pictures can be turned off, and then no block is made at all.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { makeApp } from './harness.mjs';
const J = o => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
const A = makeApp({ store: {} });
const run = code => J(A.__run(code)), q = JSON.stringify;

// 1. the index: pictures are cleaned
const AL = '0123456789ABCDEFGHJKMNPQRSTVWXYZ', codeOf = id => { let n = BigInt('0x' + createHash('sha256').update('opentick-pack:' + id).digest('hex').slice(0, 10)), s = ''; for (let i = 0; i < 8; i++) { s = AL[Number(n & 31n)] + s; n >>= 5n; } return s.slice(0, 4) + '-' + s.slice(4); };
const row = (id, extra = {}) => ({ code: codeOf(id), id, file: `packs/${id}.json`, name: id, version: '1.0.0', sha256: '', size: 10, ...extra });
const shots = [{ id: 'dark', name: 'Dark', kind: 'app' }, { id: 'glass', name: 'Glass\u0007  deep', kind: 'app' }, { id: 'theme-1', name: 'Paper', kind: 'pack' }, { id: '../x', name: 'Bad' }, { id: 'theme-4', name: 'Too many' }, { id: 'dark', name: 'Twice' }, null, 5, { id: 'light', name: 'L'.repeat(100), kind: 'weird' }];
const idx = run(`pkIndexClean(${q({ opentick: 'pack-index', format: 1, packs: [row('shotpack', { shots })], bundles: [] })})`);
assert.deepEqual(idx.packs[0].shots.map(s => s.id), ['dark', 'glass', 'theme-1', 'light'], 'only the ids that exist, once each');
assert.equal(idx.packs[0].shots[1].name, 'Glass deep', 'control characters and runs of spaces are gone'); assert.equal(idx.packs[0].shots[3].name.length, 40); assert.equal(idx.packs[0].shots[3].kind, 'app'); assert.equal(idx.packs[0].shots[2].kind, 'pack');
assert.deepEqual(run(`pkIndexClean(${q({ opentick: 'pack-index', format: 1, packs: [row('plain')] })})`).packs[0].shots, [], 'a row with none has none');
assert.deepEqual(run(`pklShots({ shots: 'dark' })`), [], 'not a list'); assert.equal(run(`pklShots({ shots: Array.from({ length: 30 }, (_, i) => ({ id: i < 3 ? ['dark','light','glass'][i] : 'theme-' + (i % 4), name: 'x' + i })) })`).length <= 8, true);
const bidx = run(`pkIndexClean(${q({ opentick: 'pack-index', format: 1, packs: [], bundles: [{ code: row('kit').code, id: 'kit', file: 'bundles/kit.json', name: 'Kit', packs: ['shotpack'], shots: [{ id: 'dark', name: 'Dark' }] }] })})`); assert.deepEqual(bidx.bundles[0].shots.map(s => s.id), ['dark'], 'a bundle has them too');
// the pack's own code is not touched by the counts of a row (a count once shared its name)
const withCounts = run(`pkIndexClean(${q({ opentick: 'pack-index', format: 1, packs: [row('counted', { panels: 2, codePanels: 1, draw: 3, looks: 1 })] })})`).packs[0]; assert.equal(withCounts.code, row('counted').code); assert.equal(withCounts.panels, 2); assert.equal(withCounts.codePanels, 1);

// 2. addresses
assert.equal(run(`pklShotUrl('study-planner', 'dark')`), 'https://jebbycodes.github.io/OpenTick-Packs/shots/study-planner/dark.jpg');
for (const [id, look] of [['../etc', 'dark'], ['study planner', 'dark'], ['a', 'neon'], ['a', 'theme-9'], ['a/b', 'dark'], ['', 'dark'], ['A', 'dark']]) assert.equal(run(`pklShotUrl(${q(id)}, ${q(look)})`), '', `no address for ${id} / ${look}`);

// 3. the block: made from a row, off when the person said so
const entry = { id: 'shotpack', name: 'Shot <b>pack</b>', shots: idx.packs[0].shots };
const html = A.__run(`pkshotBlock(${q(entry)})`); assert.match(html, /class="pks"/); assert.equal((html.match(/data-shot=/g) || []).length, 4); assert.ok(!/<b>pack/.test(html), 'a name is text, never markup'); assert.match(html, /shots\/shotpack\//);
assert.equal(A.__run(`pkshotBlock({ id: 'x', name: 'x', shots: [] })`), '', 'no pictures, no block'); assert.equal(A.__run(`pkshotBlock(null)`), '');
assert.equal((A.__run(`pkshotBlock({ id: 'x', name: 'x', shots: [{ id: 'dark', name: 'Dark', kind: 'app' }] })`).match(/data-shot=/g) || []).length, 0, 'one picture needs no buttons');
A.__run(`S.settings.pkShots = false`); assert.equal(A.__run(`pkshotsOn()`), false); assert.equal(A.__run(`pkshotBlock(${q(entry)})`), '', 'off means no block, so no request');
A.__run(`delete S.settings.pkShots`); assert.equal(A.__run(`pkshotsOn()`), true, 'on unless the person turned it off');
assert.match(A.__run('pkshotSettingsHtml()'), /Pictures in the library: on/);

// 4. the hello: only the look and the theme's name, after the #
const dec = s => JSON.parse(Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
const url = A.__run(`pklSiteUrl('k7qm 3xrd')`); assert.match(url, /^https:\/\/jebbycodes\.github\.io\/OpenTick-Packs\/#K7QM-3XRD&ot=[A-Za-z0-9_-]+$/); assert.ok(!url.includes('?'));
const hello = dec(url.split('ot=')[1]); assert.deepEqual(Object.keys(hello).sort(), ['look', 'name', 'v']); assert.equal(hello.v, 1); assert.ok(['dark', 'light', 'glass'].includes(hello.look));
assert.match(A.__run(`pklSiteUrl('')`), /\/OpenTick-Packs\/#&ot=/, 'the front page: no code, still the look');
assert.ok(!/[=+\/]$/.test(url), 'no padding');
console.log('packshot: ok');
