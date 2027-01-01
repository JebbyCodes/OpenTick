// OpenTick 0.10 more settings for what already existed: how dates are written, the focus timer's rhythm, and two writing habits.
import assert from 'node:assert/strict';
import { makeApp, clock } from './harness.mjs';
const J = x => JSON.parse(JSON.stringify(x));
const fresh = () => { const A = makeApp(); A.__run("$('#modal'); $('#toast')"); A.els['#modal.on'] = false; return A; };

/* ---------- 1. date style ---------- */
{
  const A = fresh(), far = A.__run('ymd(addDays(new Date(), 40))'), p = far.split('-'), M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+p[1] - 1], yr = A.__run('new Date().getFullYear()') !== +p[0] ? ', ' + p[0] : ''; // the app's clock (fixed by the harness), not the machine's
  assert.equal(A.S.settings.dateFmt, 'mdy', 'today\'s way is the default'); assert.equal(A.fmtDate(far), `${M} ${+p[2]}${yr}`);
  A.prefSet('dateFmt', 'dmy'); assert.equal(A.fmtDate(far), `${+p[2]} ${M}${yr ? ' ' + p[0] : ''}`); A.prefSet('dateFmt', 'iso'); assert.equal(A.fmtDate(far), far, 'ISO always has the year');
  assert.equal(A.fmtDate(A.__run('todayStr()')), 'Today', 'the words for near days stay'); assert.equal(A.fmtDate(A.__run('ymd(addDays(new Date(), 1))')), 'Tomorrow');
  assert.equal(A.dueLabel({ due: far }), far); A.prefSet('dateFmt', 'dmy'); assert.match(A.dueLabel({ due: far, time: '09:30' }), new RegExp(`^${+p[2]} ${M}.*\\d`));
  // a value that is not one of the three is not kept, and it travels with the other settings
  assert.equal(J(A.migrate({ v: 1, tasks: [], notes: [], settings: { dateFmt: '<b>' } }).settings).dateFmt, 'mdy'); assert.equal(J(A.migrate({ v: 1, tasks: [], notes: [], settings: { dateFmt: 'iso' } }).settings).dateFmt, 'iso'); assert.equal(A.__run('PREF_SYNC.dateFmt'), null);
  clock.t += 5000; const snap = J(A.snapshot()); snap.prefs = snap.prefs.filter(r => r.id !== 'pf-dateFmt'); snap.prefs.push({ id: 'pf-dateFmt', key: 'dateFmt', value: 'iso', u: clock.t + 50 });
  const B = fresh(); B.applyMerged(B.mergeData(J(B.snapshot()), snap)); assert.equal(B.S.settings.dateFmt, 'iso', 'the other device has it'); const evil = J(A.snapshot()); evil.prefs = evil.prefs.filter(r => r.id !== 'pf-dateFmt'); evil.prefs.push({ id: 'pf-dateFmt', key: 'dateFmt', value: { x: 1 }, u: clock.t + 99 });
  const C = fresh(); C.applyMerged(C.mergeData(J(C.snapshot()), evil)); assert.equal(C.S.settings.dateFmt, 'mdy', 'a hostile record is cleaned');
  const h = A.__run('(() => { let h = ""; openModal = x => { h = x; }; openSettings("general"); return h; })()'); assert.match(h, /data-pf="dateFmt"/); assert.match(h, /Date style/);
}

/* ---------- 2. the focus timer's rhythm ---------- */
{
  const A = fresh(), po = () => J(A.S.settings.pomo);
  assert.equal(po().rounds, 4); assert.equal(po().auto, 'off'); for (const [v, ok] of [[2, 2], [8, 8], [1, 4], [9, 4], [3.5, 4], ['5', 4], [null, 4]]) assert.equal(J(A.migrate({ v: 1, tasks: [], notes: [], settings: { pomo: { rounds: v } } }).settings).pomo.rounds, ok, 'rounds ' + v);
  for (const [v, ok] of [['all', 'all'], ['break', 'break'], ['x', 'off'], [1, 'off']]) assert.equal(J(A.migrate({ v: 1, tasks: [], notes: [], settings: { pomo: { auto: v } } }).settings).pomo.auto, ok, 'auto ' + v); assert.equal(J(A.migrate({ v: 1, tasks: [], notes: [], settings: { pomo: { focus: 40 } } }).settings).pomo.focus, 40, 'what was there stays');
  // a long break comes after the third session when that is the rhythm
  const sessions = n => { A.S.pomo.length = 0; const now = A.__run('Date.now()'); for (let i = 0; i < n; i++) A.S.pomo.push({ ts: now, min: 25, task: null }); };
  const run = (mode) => { A.__run(`P.run = false; pSet(${JSON.stringify(mode)}); P.left = 0; pDone();`); return A.__run('P.mode + ":" + P.run'); };
  A.prefSet('pomo.rounds', 3); sessions(2); assert.equal(run('focus'), 'long:false', 'the third session today ends in a long break (and waits)'); sessions(1); assert.equal(run('focus'), 'short:false'); assert.equal(run('long'), 'focus:false', 'a break ends and focus waits');
  A.prefSet('pomo.rounds', 4); sessions(2); assert.equal(run('focus'), 'short:false', 'the default rhythm is unchanged');
  // by itself
  A.prefSet('pomo.auto', 'break'); sessions(0); assert.equal(run('focus'), 'short:true', 'the break starts by itself'); assert.equal(run('short'), 'focus:false', 'but focus waits');
  A.prefSet('pomo.auto', 'all'); assert.equal(run('short'), 'focus:true', 'with "all", focus starts by itself too'); A.__run('P.run = false');
  A.prefSet('pomo.auto', 'off'); assert.equal(run('focus'), 'short:false');
  const h = A.__run('(() => { let h = ""; openModal = x => { h = x; }; openSettings("sound"); return h; })()'); assert.match(h, /data-pf="pomo.rounds"/); assert.match(h, /data-pf="pomo.auto"/); assert.match(h, /Breaks and focus start by themselves/);
}

/* ---------- 3. writing habits ---------- */
{
  const A = fresh(); assert.equal(A.S.settings.notes.autoList, true); assert.equal(A.S.settings.notes.spell, true);
  for (const [k, v] of [['autoList', false], ['spell', false], ['autoList', 'no'], ['spell', 0]]) { const n = J(A.migrate({ v: 1, tasks: [], notes: [], settings: { notes: { [k]: v } } }).settings).notes; assert.equal(n[k], v !== false, k + ' ' + v + ': only an explicit false switches it off'); }
  const ta = (value, p) => ({ tagName: 'TEXTAREA', value, selectionStart: p, selectionEnd: p, dataset: { md: '' }, setRangeText(t, a, b) { this.value = this.value.slice(0, a) + t + this.value.slice(b); this.selectionStart = this.selectionEnd = a + t.length; }, dispatchEvent() { return true; } });
  let e = { shiftKey: false, prevented: false, preventDefault() { this.prevented = true; } }, t = ta('- one', 5); A.mdEnter(t, e); assert.equal(e.prevented, true); assert.equal(t.value, '- one\n- ', 'a list continues');
  A.prefSet('notes.autoList', false); e = { shiftKey: false, prevented: false, preventDefault() { this.prevented = true; } }; t = ta('- one', 5); A.mdEnter(t, e); assert.equal(e.prevented, false, 'switched off: Enter is just Enter'); assert.equal(t.value, '- one');
  // spelling: decided when a box is focused
  const box = () => ({ tagName: 'TEXTAREA', dataset: {}, spellcheck: true, closest: () => null, readOnly: false, disabled: false, type: 'textarea', value: '', selectionStart: 0, selectionEnd: 0 }), b = box();
  A.fire('focusin', {}, { target: b }); assert.equal(b.spellcheck, true, 'on: the browser is left alone'); A.prefSet('notes.spell', false); A.fire('focusin', {}, { target: b }); assert.equal(b.spellcheck, false); A.prefSet('notes.spell', true); A.fire('focusin', {}, { target: b }); assert.equal(b.spellcheck, true, 'and back on');
  const other = box(); other.spellcheck = false; A.fire('focusin', {}, { target: other }); assert.equal(other.spellcheck, false, 'a box the page set to no spell checking itself stays so');
  const h = A.undoSettingsHtml(); assert.match(h, /data-pf="notes.autoList"/); assert.match(h, /data-pf="notes.spell"/); assert.equal(A.__run('PREF_SYNC.notes.only.join()'), 'group', 'these stay on the device (a phone and a laptop differ)');
}
console.log('morepref: ok');
