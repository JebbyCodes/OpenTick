// Skipping dates of a repeating task: the due date always shows the next date that really happens.
import assert from 'node:assert/strict';
import { makeApp } from './harness.mjs';
const J = JSON.stringify, toastOf = A => A.__run('globalThis.__toasts.length ? globalThis.__toasts[globalThis.__toasts.length - 1].m : ""');
const app = () => { const A = makeApp(); A.__run('globalThis.__toasts = []; toast = function (m, act) { globalThis.__toasts.push({ m, act }); }'); return A; };
const mk = (A, extra = {}) => { const t = A.newTask({ title: 'Team call', due: '2026-12-22', time: '10:00', repeat: { unit: 'week', every: 1 }, ...extra }); A.S.tasks.push(t); return t; };

/* 1. skip the date it is due on: the task moves on to the next one (the reported bug: it kept saying 22 Dec) */
{
  const A = app(), t = mk(A);
  assert.equal(A.occSettle(t), false, 'nothing skipped: nothing to do');
  assert.equal(A.occSkip(t), true); assert.equal(t.due, '2026-12-29', 'the due date moved to the next real date');
  assert.ok(t.exc['2026-12-22'].skip, 'the skipped date is remembered (the Changes list shows it)');
  assert.match(toastOf(A), /Skipped .*22.*Next: .*29/);
  assert.equal(J(A.repeatDates(t, '2026-12-22', '2027-01-12')), J(['2027-01-05', '2027-01-12']), 'the calendar no longer shows the skipped date, nor the one it moved from');
  assert.equal(A.tmEff(t, t.due), '10:00', 'the usual time carries over');
}

/* 2. the example: skip 22 Dec and 29 Dec, in either order -> 5 Jan */
{
  let A = app(), t = mk(A); A.occSkip(t); assert.equal(t.due, '2026-12-29'); A.occSkip(t); assert.equal(t.due, '2027-01-05', '22nd then 29th');
  assert.equal(J(Object.keys(t.exc).sort()), J(['2026-12-22', '2026-12-29']));
  A = app(); t = mk(A); A.occSkip(t, '2026-12-29'); assert.equal(t.due, '2026-12-22', 'skipping a later date leaves the due date alone'); A.occSkip(t); assert.equal(t.due, '2027-01-05', '29th then 22nd');
}

/* 3. Undo puts both back */
{
  const A = app(), t = mk(A); A.occSkip(t); assert.equal(t.due, '2026-12-29');
  const act = A.__run('globalThis.__toasts[globalThis.__toasts.length - 1].act'); assert.equal(act.label, 'Undo'); act.fn();
  assert.equal(t.due, '2026-12-22'); assert.ok(!t.exc, 'the skip is gone again');
}

/* 4. the last date before the end date cannot be skipped: nothing would be left */
{
  const A = app(), t = mk(A, { until: '2026-12-29' });
  assert.equal(A.occSkip(t), true); assert.equal(t.due, '2026-12-29');
  assert.equal(A.occSkip(t), false, 'refused'); assert.equal(t.due, '2026-12-29'); assert.equal(J(Object.keys(t.exc)), J(['2026-12-22']), 'and nothing was changed'); assert.match(toastOf(A), /last date/);
  assert.equal(A.occSettle(Object.assign({}, t, { exc: { '2026-12-29': { skip: true } } })), null, 'settling with nothing left says so and leaves the date');
}

/* 5. whichever screen set the date: saving, loading and syncing all settle it */
{
  const A = app(), t = mk(A, { exc: { '2026-12-22': { skip: true } } });
  A.flush(); assert.equal(t.due, '2026-12-29', 'saving moves a due date that sits on a skipped day');
  t.due = '2027-01-05'; t.exc['2027-01-05'] = { skip: true }; t.exc['2027-01-12'] = { skip: true }; A.flush(); assert.equal(t.due, '2027-01-19', 'several in a row');
  const r = A.S.tasks.length; const u = { tasks: [A.newTask({ title: 'From another device', due: '2026-12-22', repeat: { unit: 'week', every: 1 }, exc: { '2026-12-22': { skip: true } } })], lists: [], notes: [], settings: {} };
  A.migrate && A.migrate(u); assert.equal(u.tasks[0].due, '2026-12-29', 'loading / a sync merge settles it too'); assert.ok(r >= 1);
}

/* 6. only what has to move moves; nothing odd breaks loading */
{
  const A = app();
  const open = A.newTask({ title: 'a', due: '2026-12-22', repeat: { unit: 'week', every: 1 }, exc: { '2026-12-29': { skip: true } } }); assert.equal(A.occSettle(open), false); assert.equal(open.due, '2026-12-22');
  const done = A.newTask({ title: 'b', due: '2026-12-22', status: 'done', repeat: { unit: 'week', every: 1 }, exc: { '2026-12-22': { skip: true } } }); assert.equal(A.occSettle(done), false); assert.equal(done.due, '2026-12-22', 'a finished task is left alone');
  const plain = A.newTask({ title: 'c', due: '2026-12-22', exc: { '2026-12-22': { skip: true } } }); assert.equal(A.occSettle(plain), false, 'a task that does not repeat has nothing to skip to');
  for (const bad of [{ repeat: 'weekly', due: '2026-12-22', exc: { '2026-12-22': { skip: true } }, status: 'open' }, { repeat: { unit: 'week', every: 0 }, due: '2026-12-22', exc: { '2026-12-22': { skip: true } }, status: 'open' }, { repeat: { unit: 'nope', every: 'x' }, due: '2026-12-22', exc: { '2026-12-22': { skip: true } }, status: 'open' }, { repeat: { unit: 'day', every: 1 }, due: 'soon', exc: { soon: { skip: true } }, status: 'open' }]) {
    assert.doesNotThrow(() => A.occSettle(bad)); assert.ok(A.occSettle(bad) !== true || /^\d{4}-\d\d-\d\d$/.test(bad.due), 'a nonsense rule never produces a nonsense date');
  }
  // every day for a year, all skipped: gives up (null) instead of looping for ever, and the date is left as it was
  const x = A.newTask({ title: 'd', due: '2026-01-01', repeat: { unit: 'day', every: 1 }, exc: {} }); for (let i = 0; i < 450; i++) x.exc[A.ymd(A.addDays(new Date(2026, 0, 1), i))] = { skip: true };
  assert.equal(A.occSettle(x), null); assert.equal(x.due, '2026-01-01');
}

/* 7. finishing the task after a skip: the skipped dates are tidied up like any date behind it */
{
  const A = app(), t = mk(A); A.occSkip(t); A.toggleDone(t);
  assert.equal(t.due, '2027-01-05'); assert.ok(!t.exc || !t.exc['2026-12-22'], 'the skip that is now behind it is dropped');
}

/* 8. the action behind the task view button and the right-click menu */
{
  const A = app(), t = mk(A); A.U.sel = t.id; A.RECUR_ACT.excskip(); assert.equal(t.due, '2026-12-29');
  const items = A.ctxTask(t.id); assert.ok(items.some(i => i.label === 'Skip this date'), 'the context menu offers it for a repeating task'); items.find(i => i.label === 'Skip this date').run(); assert.equal(t.due, '2027-01-05');
  const plain = A.newTask({ title: 'once', due: '2026-12-22' }); A.S.tasks.push(plain); assert.ok(!A.ctxTask(plain.id).some(i => i.label === 'Skip this date'), 'not for a task that does not repeat');
}
/* 9. un-skipping a date the due date moved past brings it back */
{
  const A = app(), t = mk(A); A.occSkip(t); A.occSkip(t); assert.equal(t.due, '2027-01-05');
  delete t.exc['2026-12-29']; assert.equal(A.occReturn(t, '2026-12-29'), true); assert.equal(t.due, '2026-12-29', 'the 29th is due again');
  delete t.exc['2026-12-22']; assert.equal(A.occReturn(t, '2026-12-22'), true); assert.equal(t.due, '2026-12-22', 'and then the 22nd');
  assert.equal(A.occReturn(t, '2026-12-22'), false, 'nothing to bring back when it is already due then');
  // a gap that is still skipped is not skipped over by mistake: 22 stays skipped while 29 is un-skipped => the 29th, not the 22nd
  const B = app(), u = mk(B); B.occSkip(u); B.occSkip(u); delete u.exc['2026-12-29']; assert.equal(B.occReturn(u, '2026-12-29'), true); assert.equal(u.due, '2026-12-29');
  // a date that is not on the schedule never moves the task
  const C = app(), v = mk(C); C.occSkip(v); delete v.exc['2026-12-22']; assert.equal(C.occReturn(v, '2026-12-23'), false); assert.equal(v.due, '2026-12-29');
  // still skipped: nothing returns
  const D = app(), w = mk(D); D.occSkip(w); assert.equal(D.occReturn(w, '2026-12-22'), false); assert.equal(w.due, '2026-12-29');
}
console.log('skip date tests passed (due date moves on, both orders, undo, last date, save/load/sync, nonsense rules, menu)');
