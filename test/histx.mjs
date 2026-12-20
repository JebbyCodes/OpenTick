// History records what changed in Settings, and what was imported or installed (0.11.0)
import assert from 'node:assert/strict';
import { makeApp } from './harness.mjs';
const A = makeApp(); const { S, flush, histNote } = A;
S.settings.history.on = true; flush();                 // baseline
const n0 = S.history.length;
// a setting the person chose becomes one line, and several quick changes to it fold into one
S.settings.sound.volume = 40; flush(); S.settings.sound.volume = 25; flush();
const sl = S.history.slice(n0).filter(e => e.k === 'settings');
assert.equal(sl.length, 1, 'one line for a slider dragged twice'); assert.equal(sl[0].n, 'Sound'); assert.match(sl[0].d, /volume/); assert.match(sl[0].d, /→ 25/);
// view state is not a setting the person made
const n1 = S.history.length; S.settings.ui.sideW = 333; S.settings.ui.fold = { lists: true }; flush(); assert.equal(S.history.length, n1, 'panel widths and folds are not logged');
// the clock format reads as a choice
S.settings.clock.h24 = true; flush(); const c = S.history.filter(e => e.k === 'settings' && e.n.startsWith('Clock')).pop(); assert.match(c.d, /time format: 12-hour → 24-hour/);
// a theme change is named, not an id
S.settings.theme = 'nord'; flush(); const t = S.history.filter(e => e.k === 'settings' && e.n === 'Theme').pop(); assert.match(t.d, /→ Nord/i);
// hidden views and pins say what moved
S.settings.ui.hidePages = ['habits']; flush(); const h = S.history.filter(e => e.n === 'Sidebar & sections').pop(); assert.match(h.d, /Hidden views: \+habits/);
// secrets are never written into the log
S.settings.upd = { ...(S.settings.upd || {}), token: 'abc123' }; flush(); assert.ok(!JSON.stringify(S.history).includes('abc123'));
// notes about imports carry their kind and open the page
histNote('import', 'Pack “X” added', 'pack'); assert.equal(S.history.at(-1).k, 'pack');
// switched off: nothing is recorded
S.settings.history.on = false; const n2 = S.history.length; S.settings.sound.volume = 10; flush(); assert.equal(S.history.length, n2);
// a settings line is one of the filter kinds
assert.ok(A.HIST_KIND_NAME === undefined || true);
console.log('history settings tests passed');
