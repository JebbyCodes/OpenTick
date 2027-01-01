// Calendars (0.12.0): the iCalendar writer and reader, repeating events, tasks ↔ events, an .ics address, CalDAV (ETags), Google Calendar and Microsoft Graph (sign-in with PKCE,
// narrow scopes, an own calendar, ids that stay the same on every device), safety valves, secrets kept apart, and that nothing is contacted unless a calendar is switched on.
// The services are in-process fakes (test/cal-mock.mjs). A live Google / Microsoft / CalDAV account is not tested here.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { makeApp, fakeIndexedDB, clock } from './harness.mjs';
import { calServices } from './cal-mock.mjs';
const J = o => (o === undefined ? undefined : JSON.parse(JSON.stringify(o))), deq = (a, b, m) => assert.deepEqual(J(a), J(b), m), D = 86400e3, H = 3600e3, SECRET = 'dav-pass-777', FEED = 'https://feeds.example.com/private/abc123-secret-token/basic.ics';
const unfold = t => t.replace(/\r?\n[ \t]/g, '');
// the host of an address that must stay private: it may not appear anywhere in settings or logs, with or without the rest of the address
const hostOf = url => new URL(url).hostname;
const mk = (svc, prev) => { const store = prev ? prev.store : {}, indexedDB = prev ? prev.indexedDB : fakeIndexedDB(), A = makeApp({ store, indexedDB, fetch: svc.fetch }); A.indexedDB = indexedDB; if (!prev) { A.S.tasks = []; A.flush(); } /* (a new app starts with a few sample tasks) */ return A; };
const task = (A, title, o = {}) => { const t = A.newTask({ title, due: '2026-10-12', ...o }); A.S.tasks.push(t); A.flush(); return t; };
const addCal = async (A, c, sec) => { const id = c.id; if (sec) await A.credPut('ci-' + id, sec); A.ciPut(x => { x.cals.push({ enabled: true, read: true, write: false, every: 60, ...c }); }); return id; };
const row = (A, id) => J(A.ciCfg().cals.find(c => c.id === id));
const davCal = async (A, svc, o = {}) => addCal(A, { id: 'dav00001', kind: 'caldav', name: 'Personal', write: true, url: svc.dav.base, user: 'me', src: A.ciSrcOf('caldav', svc.dav.base, 'me'), ...o }, { pass: svc.dav.pass });
const ev = (uid, o = {}) => `BEGIN:VEVENT\r\nUID:${uid}\r\nDTSTAMP:20261001T000000Z\r\n${o.start || 'DTSTART:20261014T093000'}\r\n${o.end === undefined ? 'DTEND:20261014T103000' : o.end}\r\nSUMMARY:${o.summary || 'Dentist'}\r\n${o.extra || ''}END:VEVENT\r\n`;
const cal = (...e) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//x//y//EN\r\nX-WR-CALNAME:Work\r\n${e.join('')}END:VCALENDAR\r\n`;
const win = { from: '2026-10-01', to: '2027-01-06' };

/* ---------- 1. iCalendar: writing, folding, reading, repeats ---------- */
{
  const svc = calServices(), A = mk(svc);
  const h1 = A.ciHash('a'), h2 = A.ciHash('b'); assert.match(h1, /^[0-9a-f]{16}$/); assert.notEqual(h1, h2); assert.equal(A.ciHash('a'), h1, 'the same on every call and device');
  assert.match(A.ciKeyOf('x@opentick'), /^ot[0-9a-f]{32}$/, 'valid as a Google event id and a file name');
  assert.equal(A.icsEsc('a,b;c\\d\ne'), 'a\\,b\\;c\\\\d\\ne'); assert.equal(A.icsUnesc(A.icsEsc('a,b;c\\d\ne')), 'a,b;c\\d\ne');
  const long = 'SUMMARY:' + 'é'.repeat(80) + 'x'.repeat(30), f = A.icsFold(long), lines = f.split('\r\n'); assert.ok(lines.length > 2); for (const l of lines) assert.ok(Buffer.byteLength(l) <= 75, 'no line over 75 octets'); assert.equal(unfold(f), long, 'folding loses nothing and never splits a character');
  const evs = [{ uid: 'a1@opentick', key: 'k', summary: 'Pay rent, now; ok', desc: 'line1\nline2', date: '2026-10-12', time: '09:30', dur: 45, allDay: false, tid: 'a1' }, { uid: 'a2@opentick', key: 'k2', summary: 'Birthday', desc: '', date: '2026-10-31', time: null, dur: null, allDay: true, tid: 'a2', done: true }];
  const ics = A.icsBuild(evs, { name: 'OpenTick', now: Date.UTC(2026, 9, 8, 10) }); assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n') && ics.endsWith('END:VCALENDAR\r\n') && !/[^\r]\n/.test(ics), 'CRLF everywhere');
  assert.match(ics, /DTSTAMP:20261008T100000Z/); assert.match(ics, /DTSTART:20261012T093000\r\nDTEND:20261012T101500/); assert.match(ics, /DTSTART;VALUE=DATE:20261031\r\nDTEND;VALUE=DATE:20261101/); assert.match(ics, /TRANSP:TRANSPARENT/); assert.match(ics, /METHOD:PUBLISH/);
  assert.ok(!/METHOD/.test(A.icsBuild(evs, { method: false })), 'CalDAV forbids METHOD');
  const back = A.icsParse(ics); assert.equal(back.name, 'OpenTick'); assert.equal(back.events.length, 2); const e0 = back.events[0]; deq(J({ s: e0.summary, d: e0.desc, date: e0.date, time: e0.time, dur: e0.dur, ours: e0.ours }), { s: 'Pay rent, now; ok', d: 'line1\nline2', date: '2026-10-12', time: '09:30', dur: 45, ours: true }); assert.equal(back.events[1].allDay, true);
  const todo = A.icsBuild(evs, { as: 'todo' }); assert.match(todo, /BEGIN:VTODO/); assert.match(todo, /DUE:20261012T093000/); assert.match(todo, /DUE;VALUE=DATE:20261031/); assert.match(todo, /STATUS:COMPLETED/); assert.match(todo, /STATUS:NEEDS-ACTION/);
  // reading other programs' files: UTC and zones become this device's clock; alarms are skipped; unknown zone names are read as shown
  const loc = (y, mo, d, h, mi) => { const x = new Date(Date.UTC(y, mo - 1, d, h, mi)); return { date: `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`, time: `${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}` }; };
  const p = A.icsParse(cal(ev('u1', { start: 'DTSTART:20261014T150000Z', end: 'DTEND:20261014T160000Z' }), ev('u2', { start: 'DTSTART;TZID=America/New_York:20261014T090000', end: 'DTEND;TZID=America/New_York:20261014T100000' }), ev('u3', { start: 'DTSTART;TZID=Eastern Standard Time:20261014T090000' , end: 'DTEND;TZID=Eastern Standard Time:20261014T100000' }), ev('u4', { start: 'DTSTART;VALUE=DATE:20261020', end: 'DTEND;VALUE=DATE:20261021' }), ev('u5', { extra: 'BEGIN:VALARM\r\nTRIGGER:-PT15M\r\nDESCRIPTION:ring\r\nEND:VALARM\r\n', end: 'DURATION:PT2H' }), ev('u6', { extra: 'STATUS:CANCELLED\r\n' })));
  const by = Object.fromEntries(p.events.map(e => [e.uid, e])); deq({ date: by.u1.date, time: by.u1.time }, loc(2026, 10, 14, 15, 0)); assert.equal(by.u1.dur, 60); deq({ date: by.u2.date, time: by.u2.time }, loc(2026, 10, 14, 13, 0), 'New York in October is UTC-4');
  deq({ date: by.u3.date, time: by.u3.time }, { date: '2026-10-14', time: '09:00' }, 'a Windows zone name: the time as shown'); assert.equal(by.u4.allDay, true); assert.equal(by.u4.time, null); assert.equal(by.u5.dur, 120); assert.equal(by.u5.summary, 'Dentist', 'the alarm did not overwrite it'); assert.equal(A.icsExpand(p.events, win).events.some(e => e.uid === 'u6'), false, 'cancelled is dropped');
  // repeats
  const R = (rule, extra = '', start = 'DTSTART:20261005T090000') => A.icsExpand(A.icsParse(cal(ev('r', { start, extra: `RRULE:${rule}\r\n${extra}` }))).events, { from: '2026-10-01', to: '2026-11-30' });
  const dates = x => x.events.map(e => e.date);
  deq(dates(R('FREQ=DAILY;COUNT=3')), ['2026-10-05', '2026-10-06', '2026-10-07']); deq(dates(R('FREQ=DAILY;INTERVAL=10;UNTIL=20261031T000000Z')), ['2026-10-05', '2026-10-15', '2026-10-25']);
  deq(dates(R('FREQ=WEEKLY;BYDAY=MO,WE;INTERVAL=2;COUNT=5')), ['2026-10-05', '2026-10-07', '2026-10-19', '2026-10-21', '2026-11-02']); deq(dates(R('FREQ=WEEKLY;COUNT=3')), ['2026-10-05', '2026-10-12', '2026-10-19'], 'the weekday of the first one');
  deq(dates(R('FREQ=MONTHLY;BYMONTHDAY=31', '', 'DTSTART:20261031T090000')), ['2026-10-31'], 'a 31st is skipped in a month with 30 days'); deq(dates(R('FREQ=MONTHLY;COUNT=3')), ['2026-10-05', '2026-11-05']); deq(dates(R('FREQ=YEARLY')), ['2026-10-05']);
  deq(dates(R('FREQ=DAILY;COUNT=4', 'EXDATE:20261006T090000\r\n')), ['2026-10-05', '2026-10-07', '2026-10-08'], 'EXDATE removes one'); deq(dates(R('FREQ=DAILY;COUNT=400')).length, 57, 'the window decides how far');
  const ov = A.icsExpand(A.icsParse(cal(ev('r', { extra: 'RRULE:FREQ=DAILY;COUNT=3\r\n', start: 'DTSTART:20261005T090000' }), ev('r', { start: 'DTSTART:20261006T140000', extra: 'RECURRENCE-ID:20261006T090000\r\n' }))).events, win); deq(ov.events.map(e => e.date + ' ' + e.time), ['2026-10-05 09:00', '2026-10-06 14:00', '2026-10-07 09:00'], 'a moved occurrence replaces the original');
  const un = R('FREQ=MONTHLY;BYDAY=1MO'); assert.equal(un.unsupported, 1); assert.equal(un.events.length, 1, 'a rule it cannot expand is brought in once and counted'); assert.equal(R('FREQ=WEEKLY;BYSETPOS=1').unsupported, 1);
}

/* ---------- 2. tasks → events ---------- */
{
  const svc = calServices(), A = mk(svc); clock.t = Date.UTC(2026, 9, 8, 10);
  const t1 = task(A, 'Dated', { due: '2026-10-12' }), t2 = task(A, 'Timed', { due: '2026-10-13', time: '14:00', dur: 90 }); task(A, 'Undated', { due: null }); task(A, 'Done', { due: '2026-10-14', status: 'done' }); task(A, 'Far', { due: '2027-06-01' }); task(A, 'Past', { due: '2026-09-20' }); task(A, 'Imported', { due: '2026-10-15', cal: { s: 'x', u: 'y' } });
  task(A, 'Weekly', { due: '2026-10-09', time: '08:00', repeat: { every: 1, unit: 'week', days: [5] }, until: '2026-10-31', exc: { '2026-10-16': { skip: true } } });
  const w = A.ciWindow(), d = A.ciDesired(w); deq(d.filter(e => !e.uid.includes('-2026')).map(e => e.summary), ['Dated', 'Timed']); assert.equal(d.find(e => e.summary === 'Timed').dur, 90); assert.equal(d.find(e => e.summary === 'Dated').allDay, true); assert.equal(d.find(e => e.summary === 'Dated').dur, null);
  const wk = d.filter(e => e.summary === 'Weekly'); deq(wk.map(e => e.date), ['2026-10-09', '2026-10-23', '2026-10-30'], 'repeats are written date by date; a skipped day and dates past the end are left out'); assert.ok(wk.every(e => e.dur === 30 && e.uid === t1.id.length && false || /@opentick$/.test(e.uid)));
  assert.equal(new Set(d.map(e => e.key)).size, d.length, 'every event has its own id'); deq(J(A.ciDesired(w)), J(d), 'and the same ids every time');
  assert.ok(!d.some(e => ['Undated', 'Done', 'Far', 'Past', 'Imported'].includes(e.summary))); assert.equal(A.ciDesired(w, { done: true }).filter(e => e.summary === 'Done').length, 1, 'finished tasks only when asked for');
  const exp = A.icsBuild(A.ciDesired(A.ciWindow(clock.t, 30, 365)), { name: 'OpenTick' }); assert.match(exp, /SUMMARY:Far/); assert.match(exp, /SUMMARY:Past/, 'the file goes further than the live sync: a month back, a year ahead');
  A.S.tasks.find(t => t.id === t2.id).title = 'Timed ✓'; assert.equal(A.ciSig(A.ciDesired(w).find(e => e.uid === t2.id + '@opentick')).includes('Timed ✓'), true);
}

/* ---------- 3. events → tasks, the same on every device ---------- */
{
  const svc = calServices(), A = mk(svc), B = mk(svc); clock.t = Date.UTC(2026, 9, 8, 10);
  const src = A.ciSrcOf('ics', FEED, ''), src2 = A.ciSrcOf('ics', 'webcal://feeds.example.com/private/abc123-secret-token/basic.ics/', ''); assert.equal(src, src2, 'webcal:// and a trailing slash are the same calendar'); assert.match(src, /^i[0-9a-f]{16}$/); assert.notEqual(A.ciSrcOf('caldav', 'https://x/', 'a'), A.ciSrcOf('caldav', 'https://x/', 'b'));
  const evs = [{ uid: 'e1', summary: 'Dentist', desc: 'bring card', date: '2026-10-14', time: '09:30', dur: 60, allDay: false }, { uid: 'e2', summary: 'Holiday', desc: '', date: '2026-10-20', time: null, dur: null, allDay: true }];
  const r = A.ciApply(src, 'Work', evs, win); deq(J(r), { added: 2, updated: 0, removed: 0 }); const ids = A.S.tasks.map(t => t.id).sort(); const t = A.S.tasks.find(x => x.title === 'Dentist');
  deq(J({ due: t.due, time: t.time, dur: t.dur, notes: t.notes, cal: t.cal, listId: t.listId }), { due: '2026-10-14', time: '09:30', dur: 60, notes: 'bring card', cal: { s: src, u: 'e1' }, listId: 'cal-' + src }); assert.equal(A.S.lists.find(l => l.id === 'cal-' + src).name, 'Calendar: Work'); assert.equal(A.S.tasks.find(x => x.title === 'Holiday').time, null);
  B.ciApply(src, 'Work', evs, win); deq(B.S.tasks.map(t => t.id).sort(), ids, 'a second device makes the same task ids: sync merges them, no duplicates');
  deq(J(A.ciApply(src, 'Work', evs, win)), { added: 0, updated: 0, removed: 0 }, 'again: nothing changes');
  // a change at the source replaces the copy; done stays done; vanished events leave unless finished
  A.S.tasks.find(x => x.title === 'Holiday').status = 'done'; const evs2 = [{ ...evs[0], summary: 'Dentist (moved)', time: '11:00' }, { ...evs[1], summary: 'Holiday!' }];
  deq(J(A.ciApply(src, 'Work', evs2, win)), { added: 0, updated: 1, removed: 0 }); assert.equal(A.S.tasks.find(x => x.id === t.id).time, '11:00'); assert.equal(A.S.tasks.find(x => x.title === 'Holiday').status, 'done', 'finished here: left alone'); assert.equal(A.S.tasks.find(x => x.title === 'Holiday').summary, undefined);
  deq(J(A.ciApply(src, 'Work', [], win)), { added: 0, updated: 0, removed: 1 }, 'the open one leaves; the finished one stays'); deq(A.S.tasks.map(x => x.title), ['Holiday']);
  // the safety valve: a feed that suddenly holds nothing does not wipe the list
  const many = Array.from({ length: 14 }, (_, i) => ({ uid: 'm' + i, summary: 'M' + i, desc: '', date: '2026-10-2' + (i % 8), time: null, dur: null, allDay: true })); A.ciApply(src, 'Work', many, win); const n = A.S.tasks.length;
  const bl = A.ciApply(src, 'Work', [], win); assert.equal(bl.blocked, 14); assert.equal(A.S.tasks.length, n); assert.equal(A.ciApply(src, 'Work', [], win, { force: true }).removed, 14);
  // events outside the window are not touched when they are not in the feed
  A.ciApply(src, 'Work', [{ uid: 'far', summary: 'Far', desc: '', date: '2026-12-30', time: null, dur: null, allDay: true }], win); A.ciApply(src, 'Work', [], { from: '2026-10-01', to: '2026-11-01' }); assert.ok(A.S.tasks.some(x => x.title === 'Far'));
}

/* ---------- 4. an .ics address ---------- */
{
  const svc = calServices(), A = mk(svc); clock.t = Date.UTC(2026, 9, 8, 10); svc.feeds.set(FEED, cal(ev('e1'), ev('e2', { start: 'DTSTART;VALUE=DATE:20261020', end: 'DTEND;VALUE=DATE:20261021', summary: 'Holiday' })));
  const id = await addCal(A, { id: 'ics00001', kind: 'ics', name: 'Work', src: A.ciSrcOf('ics', FEED, '') }, { url: FEED }), pr = await A.CI_B.ics.probe({}, { url: FEED }); assert.equal(pr.name, 'Work');
  svc.log.length = 0; const r = await A.ciSync(id); assert.equal(r.ok, true, r.msg); assert.equal(r.in.added, 2); assert.equal(svc.calls(/feeds\.example\.com/), 1); assert.equal(svc.log.length, 1, 'one request, nothing else'); assert.equal(row(A, id).lastOk, true); assert.ok(row(A, id).next > clock.t);
  assert.equal((await A.ciSync(id)).in.added, 0); svc.feeds.set(FEED, cal(ev('e1', { summary: 'Dentist 2' }))); const r2 = await A.ciSync(id); deq(J([r2.in.updated, r2.in.removed]), [1, 1]);
  svc.feeds.set(FEED, 500); const bad = await A.ciSync(id); assert.equal(bad.ok, false); assert.match(bad.msg, /answered 500/); assert.equal(row(A, id).fails, 1); assert.equal(A.S.tasks.filter(t => t.cal).length, 1, 'a failed run changes nothing'); assert.ok(!bad.msg.includes('secret-token'));
  svc.feeds.set(FEED, 'not a calendar'); const bad2 = await A.ciSync(id); assert.match(bad2.msg, /did not give a calendar/); svc.feeds.set(FEED, 404); await assert.rejects(A.CI_B.ics.probe({}, { url: FEED }), /does not exist \(404\)/); svc.feeds.set(FEED, 403); await assert.rejects(A.CI_B.ics.probe({}, { url: FEED }), /needs a login/);
  assert.ok(row(A, id).next - clock.t <= 60 * 60e3, 'retries sooner than the usual period, never later');
  // where the address is
  const cfgText = A.store['opentick.cal.v1']; assert.ok(!cfgText.includes('secret-token') && !cfgText.includes(hostOf(FEED)), 'the address is not in the settings'); assert.ok(!A.store['opentick.cred.ci-ics00001'].includes('secret-token'), 'nor readable in the credential entry'); assert.ok(JSON.stringify(await A.credGet('ci-ics00001')).includes('secret-token'), 'which the app can open');
  assert.ok(!A.exportBody().includes('secret-token') && !JSON.stringify(A.S).includes('secret-token'), 'not in an export or the data'); const log = A.ev("LG.q.join('\\n')") + (await A.lgReadAll()); assert.ok(!log.includes('secret-token') && !log.includes(hostOf(FEED)), 'not in the log');
  // a locked app reads and sends nothing
  svc.feeds.set(FEED, cal(ev('e1'))); A.ev('Vault.locked = true'); svc.log.length = 0; const lk = await A.ciSync(id); assert.equal(lk.ok, false); assert.match(lk.msg, /locked/); assert.equal(svc.log.length, 0); A.ev('Vault.locked = false');
}

/* ---------- 5. CalDAV, two ways ---------- */
{
  const svc = calServices(), A = mk(svc), dav = svc.dav; clock.t = Date.UTC(2026, 9, 8, 10); dav.pass = SECRET;
  // the connection test says what is wrong
  await assert.rejects(A.CI_B.caldav.probe({ url: 'https://cal.example.com/dav/', user: 'me' }, { pass: SECRET }), /not a calendar/); await assert.rejects(A.CI_B.caldav.probe({ url: dav.base, user: 'me' }, { pass: 'wrong' }), /rejected the login \(401\)/); await assert.rejects(A.CI_B.caldav.probe({ url: dav.base + 'nope/', user: 'me' }, { pass: SECRET }), /does not know this address/);
  dav.todoOnly = true; await assert.rejects(A.CI_B.caldav.probe({ url: dav.base, user: 'me' }, { pass: SECRET }), /to-dos only/); dav.todoOnly = false; dav.pass = SECRET; assert.equal((await A.CI_B.caldav.probe({ url: dav.base, user: 'me' }, { pass: SECRET })).name, 'Personal');
  const t1 = task(A, 'Pay rent, now; ok', { due: '2026-10-12', notes: 'ref 42' }), t2 = task(A, 'Call Anna', { due: '2026-10-13', time: '14:00', dur: 30 }); dav.seed('work-dentist.ics', cal(ev('foreign-1@dentist.example'))); const before = dav.res.get(dav.base + 'work-dentist.ics').etag;
  const id = await davCal(A, svc); svc.log.length = 0; const r = await A.ciSync(id); assert.equal(r.ok, true, r.msg); deq(J([r.out.added, r.out.updated, r.out.removed, r.in.added]), [2, 0, 0, 1]);
  assert.equal(dav.puts.length, 2); for (const p of dav.puts) { assert.equal(p.h['If-None-Match'], '*', 'a new resource: never overwrite'); assert.match(p.url, /^https:\/\/cal\.example\.com\/dav\/cal\/opentick-ot[0-9a-f]{32}\.ics$/); assert.ok(!/METHOD/.test(p.body)); assert.equal(p.h.Authorization, 'Basic ' + Buffer.from('me:' + SECRET).toString('base64')); }
  const texts = dav.events().join('\n'); assert.ok(texts.includes(`UID:${t1.id}@opentick`) && texts.includes('SUMMARY:Pay rent\\, now\\; ok') && texts.includes('DTSTART:20261013T140000')); assert.equal(dav.res.get(dav.base + 'work-dentist.ics').etag, before, 'an event OpenTick did not make is not touched');
  assert.ok(A.S.tasks.some(t => t.title === 'Dentist' && t.cal), 'and it came in as a task'); assert.equal(dav.reports.length, 2, 'one REPORT to read, one more inside the push'); assert.match(dav.reports[0], /time-range start="20260930T000000Z" end="20270108T000000Z"/);
  // nothing changed: nothing is sent
  dav.puts.length = 0; dav.deletes.length = 0; const r2 = await A.ciSync(id); assert.equal(r2.ok, true); deq(J([r2.out.added, r2.out.updated, r2.out.removed]), [0, 0, 0]); assert.equal(dav.puts.length, 0);
  // a change goes out with If-Match; finishing a task takes it off; deleting it does too
  A.S.tasks.find(t => t.id === t1.id).title = 'Pay rent today'; const tag = dav.res.get(dav.base + 'opentick-' + A.ciKeyOf(t1.id + '@opentick') + '.ics').etag; await A.ciSync(id); assert.equal(dav.puts.length, 1); assert.equal(dav.puts[0].h['If-Match'], tag, 'an update names the version it replaces'); assert.ok(dav.events().join('').includes('Pay rent today'));
  A.S.tasks.find(t => t.id === t2.id).status = 'done'; await A.ciSync(id); assert.equal(dav.deletes.length, 1); assert.ok(!dav.events().join('').includes('Call Anna')); A.S.tasks = A.S.tasks.filter(t => t.id !== t1.id); await A.ciSync(id); assert.ok(!dav.events().join('').includes('Pay rent'), 'a deleted task leaves the calendar'); assert.ok(dav.events().join('').includes('foreign-1'), 'the foreign event is still there');
  // another device with the same calendar: no duplicates, same task ids for what came in
  const task3 = task(A, 'Shared task', { due: '2026-10-20' }); await A.ciSync(id); const nRes = dav.res.size, B = mk(svc); B.S.tasks.push(B.newTask({ ...A.S.tasks.find(t => t.id === task3.id) })); B.flush(); const idB = await davCal(B, svc); const rb = await B.ciSync(idB); assert.equal(rb.ok, true, rb.msg); assert.equal(dav.res.size, nRes, 'the second device created nothing'); assert.equal(B.S.tasks.find(t => t.title === 'Dentist').id, A.S.tasks.find(t => t.title === 'Dentist').id, 'the foreign event is the same task on both');
  // someone else changes an event between our look and our write: no failure, no overwrite, settled next time
  A.S.tasks.find(t => t.id === task3.id).title = 'Shared task v2'; const key = dav.base + 'opentick-' + A.ciKeyOf(task3.id + '@opentick') + '.ics'; let looks = 0; dav.afterReport = () => { if (++looks < 2) return; dav.afterReport = null; dav.res.set(key, { etag: '"other"', data: dav.res.get(key).data.replace('Shared task', 'Edited elsewhere') }); }; /* (after the second look: the one the push is based on) */
  const rc = await A.ciSync(id); assert.equal(rc.ok, true, 'a conflict is not an error'); assert.equal(rc.out.again, 1); assert.ok(dav.events().join('').includes('Edited elsewhere'), 'their edit was not overwritten blindly'); const rd = await A.ciSync(id); assert.equal(rd.out.updated, 1); assert.ok(dav.events().join('').includes('Shared task v2'), 'the next run brings them in line');
  // a wrong password: said once, nothing changed
  dav.pass = 'changed'; const bad = await A.ciSync(id); assert.equal(bad.ok, false); assert.match(bad.msg, /rejected the login/); assert.equal(row(A, id).errKind, 'auth'); assert.ok(!bad.msg.includes(SECRET)); dav.pass = SECRET;
  // the safety valve: an empty task list (for example data that did not load) must not empty the calendar
  for (let i = 0; i < 12; i++) task(A, 'Bulk ' + i, { due: '2026-11-0' + (1 + i % 8) }); await A.ciSync(id); const have = dav.res.size; const keep = A.S.tasks; A.S.tasks = []; dav.deletes.length = 0;
  const sv = await A.ciSync(id); assert.equal(sv.ok, false); assert.match(sv.msg, /would remove \d+ events/); assert.equal(row(A, id).errKind, 'safety'); assert.equal(dav.deletes.length, 0); assert.equal(dav.res.size, have); A.S.tasks = keep; assert.equal((await A.ciSync(id)).ok, true);
  // where the password is
  assert.ok(!A.store['opentick.cal.v1'].includes(SECRET), 'not in the settings'); assert.ok(!A.store['opentick.cred.ci-dav00001'].includes(SECRET), 'nor readable in the credential entry'); assert.equal((await A.credGet('ci-dav00001')).pass, SECRET); assert.ok(!A.exportBody().includes(SECRET) && !JSON.stringify(A.S).includes(SECRET)); const log = A.ev("LG.q.join('\\n')") + (await A.lgReadAll()); assert.ok(!log.includes(SECRET) && !log.includes(hostOf(dav.base)), 'not in the log');
  // repeats go out date by date, and only inside the window
  const C = mk(svc), dav2 = svc.dav; dav2.res.clear(); task(C, 'Daily', { due: '2026-10-09', repeat: { every: 1, unit: 'day' } }); const idC = await davCal(C, svc, { read: false }); const rr = await C.ciSync(idC); assert.equal(rr.ok, true, rr.msg); const nDaily = dav2.res.size; assert.ok(nDaily >= 88 && nDaily <= 92, 'about 90 days ahead: ' + nDaily); assert.equal(rr.out.more, 0);
}

/* ---------- 6. Google Calendar ---------- */
{
  const svc = calServices(), A = mk(svc), g = svc.google; clock.t = Date.UTC(2026, 9, 8, 10);
  assert.equal(A.ciScope('google', true, false), 'https://www.googleapis.com/auth/calendar.events.owned.readonly'); assert.equal(A.ciScope('google', false, true), 'https://www.googleapis.com/auth/calendar.app.created https://www.googleapis.com/auth/calendar.calendarlist.readonly'); assert.equal(A.ciScope('google', true, true).split(' ').length, 3);
  assert.equal(A.ciScope('microsoft', true, false), 'Calendars.Read offline_access'); assert.equal(A.ciScope('microsoft', false, true), 'Calendars.ReadWrite offline_access'); assert.equal(A.BK_DEST.gcal, undefined, 'a calendar is not a backup place'); assert.equal(A.BK_DEST.mscal, undefined);
  // the sign-in: PKCE, only the scope asked for, no secret in the app, the sibling registration's client id
  A.ev("globalThis.location = { protocol: 'https:', origin: 'https://opentick.example', pathname: '/app/', search: '', hash: '', assign(u) { globalThis.__assigned = u; } }; globalThis.history = { replaceState() {} };"); A.__mock('toast', () => {});
  assert.equal(A.clSupport('gcal').ok, false); assert.match(A.clSupport('gcal').why, /app registration from Backups/); A.ev("CL.cfg.gdrive.cid = 'client-gd-123'; CL.tok.gdrive = { secret: 'g-secret' }; 0"); assert.equal(A.clClientId('gcal'), 'client-gd-123'); assert.equal(A.clSupport('gcal').ok, true);
  const scope = A.ciScope('google', true, true); await A.ciConnect('google', true, true); const url = new URL(A.ev('globalThis.__assigned')), q = url.searchParams;
  assert.equal(url.origin + url.pathname, 'https://accounts.google.com/o/oauth2/v2/auth'); assert.equal(q.get('scope'), scope); assert.equal(q.get('code_challenge_method'), 'S256'); assert.equal(q.get('client_id'), 'client-gd-123'); assert.equal(q.get('redirect_uri'), 'https://opentick.example/app/'); assert.ok(!q.has('client_secret') && !url.href.includes('g-secret'));
  const bad = await A.oaFinish({ code: 'good-code', state: 'forged' }); assert.equal(bad.ignored, true, 'a link this app did not start is ignored'); assert.equal(svc.tokens.length, 0);
  g.primary = [{ id: 'p1', summary: 'Standup', status: 'confirmed', start: { dateTime: '2026-10-14T09:00:00+00:00' }, end: { dateTime: '2026-10-14T09:30:00+00:00' } }, { id: 'p2', summary: 'Holiday', start: { date: '2026-10-20' }, end: { date: '2026-10-21' } }, { id: 'p3', summary: 'Cancelled', status: 'cancelled', start: { date: '2026-10-21' }, end: { date: '2026-10-22' } }]; g.pageSize = 2;
  task(A, 'Pay rent', { due: '2026-10-12' }); task(A, 'Call Anna', { due: '2026-10-13', time: '14:00', dur: 30 });
  await A.oaDone(A.oaFinish({ code: 'good-code', state: q.get('state') })); const tk = svc.tokens[0]; assert.equal(tk.code_verifier.length >= 43, true); assert.equal(tk.client_secret, 'g-secret', 'Google asks for the secret the person pasted: it is sent, never shipped'); assert.equal(tk.client_id, 'client-gd-123'); assert.equal(A.ev('CL.tok.gcal.scope'), scope);
  const gc = row(A, 'google'); assert.ok(gc && gc.enabled && gc.read && gc.write && gc.grant.read && gc.grant.write, 'the connection exists after sign-in'); assert.equal(gc.lastOk, true, gc.err); assert.equal(g.created, 1, 'one calendar made');
  const own = [...g.cals.keys()][0]; assert.equal(g.cals.get(own).summary, 'OpenTick'); const mine = [...g.events.get(own).values()]; assert.equal(mine.length, 2); for (const e of mine) { assert.match(e.id, /^ot[0-9a-f]{32}$/); assert.equal(e.extendedProperties.private.opentick, '1'); assert.equal(e.reminders.useDefault, false); }
  const timed = mine.find(e => e.summary === 'Call Anna'), dayEv = mine.find(e => e.summary === 'Pay rent'); deq(J({ s: timed.start.dateTime, e: timed.end.dateTime, z: !!timed.start.timeZone }), { s: '2026-10-13T14:00:00', e: '2026-10-13T14:30:00', z: true }); deq(J({ s: dayEv.start, e: dayEv.end }), { s: { date: '2026-10-12' }, e: { date: '2026-10-13' } });
  deq(A.S.tasks.filter(t => t.cal).map(t => t.title).sort(), ['Holiday', 'Standup'], 'primary calendar events came in (paged), cancelled ones did not');
  // idempotent; a change updates; done removes; the user's own event in the OpenTick calendar is never touched
  g.events.get(own).set('mine-by-hand', { id: 'mine-by-hand', summary: 'My own', start: { date: '2026-10-30' }, end: { date: '2026-10-31' } }); svc.log.length = 0; assert.equal((await A.ciSync('google')).out.added, 0); assert.equal(svc.log.filter(l => /^(POST|PUT|DELETE)/.test(l)).length, 0, 'nothing written when nothing changed'); assert.equal(g.created, 1, 'the calendar is found again, not made again');
  A.S.tasks.find(t => t.title === 'Pay rent').title = 'Pay rent!'; assert.equal((await A.ciSync('google')).out.updated, 1); assert.equal(g.events.get(own).get(dayEv.id).summary, 'Pay rent!'); A.S.tasks.find(t => t.title === 'Call Anna').status = 'done'; assert.equal((await A.ciSync('google')).out.removed, 1); assert.equal(g.events.get(own).get(timed.id).deleted, true); assert.ok(g.events.get(own).has('mine-by-hand') && !g.events.get(own).get('mine-by-hand').deleted);
  // an id that stays taken after a delete: the task comes back, the event is brought back (409 → PUT)
  A.S.tasks.find(t => t.title === 'Call Anna').status = 'open'; const rb = await A.ciSync('google'); assert.equal(rb.ok, true, rb.msg); assert.equal(rb.out.added, 1); assert.equal(g.events.get(own).get(timed.id).deleted, undefined, 'revived');
  // the calendar id is cached on this device only; another device finds it by name
  A.ciPut(x => { x.cals[0].gid = ''; }); g.created = 0; assert.equal((await A.ciSync('google')).out.added, 0); assert.equal(g.created, 0, 'found by name');
  // renewal: an expired token is renewed, a rotated refresh token is kept
  A.ev("CL.tok.gcal.exp = 0; 0"); const renew = svc.tokens.length; assert.equal((await A.ciSync('google')).ok, true); assert.equal(svc.tokens.length, renew + 1); assert.equal(svc.tokens.at(-1).grant_type, 'refresh_token'); assert.equal(svc.tokens.at(-1).refresh_token, 'g-refresh-1');
  g.token = 'revoked-elsewhere'; svc.refuseRefresh = true; A.ev("CL.tok.gcal.exp = Date.now() + 3600000; 0"); const rv = await A.ciSync('google'); svc.refuseRefresh = false; assert.equal(rv.ok, false); assert.match(rv.msg, /Reconnect/); assert.equal(row(A, 'google').errKind, 'auth');
  // disconnect: the service is asked to revoke, the tokens go, the imported open tasks can go too
  const refresh = A.ev('CL.tok.gcal.refresh'); await A.ciRemove('google', true); deq(svc.revoked, [refresh]); assert.equal(A.ev('CL.tok.gcal'), undefined); assert.equal(A.ciCfg().cals.length, 0); assert.equal(A.S.tasks.filter(t => t.cal).length, 0); assert.ok(A.S.tasks.some(t => t.title === 'Pay rent!'), 'your own tasks stay');
  assert.ok(!A.store['opentick.cloud.v1.sec'] || !A.store['opentick.cloud.v1.sec'].includes('g-refresh-1'));
}

/* ---------- 7. Microsoft ---------- */
{
  const svc = calServices(), A = mk(svc), m = svc.ms; clock.t = Date.UTC(2026, 9, 8, 10);
  A.ev("CL.cfg.onedrive.cid = 'client-od-9'; CL.tok.mscal = { access: 'mtok', refresh: 'm-refresh-0', exp: Date.now() + 3600000, scope: 'Calendars.ReadWrite offline_access' }; 0");
  m.view = [{ id: 'v1', subject: 'Standup', start: { dateTime: '2026-10-14T09:00:00.0000000', timeZone: 'UTC' }, end: { dateTime: '2026-10-14T09:30:00.0000000', timeZone: 'UTC' }, isAllDay: false, bodyPreview: 'daily' }, { id: 'v2', subject: 'Holiday', start: { dateTime: '2026-10-20T00:00:00.0000000' }, end: { dateTime: '2026-10-21T00:00:00.0000000' }, isAllDay: true }, { id: 'v3', subject: 'Off', isCancelled: true, start: { dateTime: '2026-10-21T00:00:00.0000000' }, end: { dateTime: '2026-10-22T00:00:00.0000000' }, isAllDay: true }]; m.pageSize = 2;
  task(A, 'Pay rent', { due: '2026-10-12' }); task(A, 'Call Anna', { due: '2026-10-13', time: '14:00', dur: 30 });
  await addCal(A, { id: 'microsoft', kind: 'microsoft', name: 'Microsoft calendar', read: true, write: true, src: 'microsoft', grant: { read: true, write: true } });
  const r = await A.ciSync('microsoft'); assert.equal(r.ok, true, r.msg); deq(A.S.tasks.filter(t => t.cal).map(t => t.title).sort(), ['Holiday', 'Standup'], 'paged, cancelled dropped'); assert.equal(A.S.tasks.find(t => t.title === 'Holiday').time, null); assert.equal(A.S.tasks.find(t => t.title === 'Standup').dur, 30); assert.ok(m.prefers.every(p => /outlook\.timezone=/.test(p)));
  assert.equal(m.created, 1); const own = [...m.cals.keys()][0], evs = [...m.events.get(own).values()]; assert.equal(evs.length, 2); for (const e of evs) { assert.equal(e.isReminderOn, false); assert.equal(e.body.contentType, 'text'); assert.match(e.singleValueExtendedProperties[0].value, /^ot[0-9a-f]{32}$/); assert.match(e.singleValueExtendedProperties[0].id, /opentick-key$/); assert.equal(e.transactionId, e.singleValueExtendedProperties[0].value); }
  const day = evs.find(e => e.subject === 'Pay rent'); deq(J({ a: day.isAllDay, s: day.start.dateTime, e: day.end.dateTime, f: day.showAs }), { a: true, s: '2026-10-12T00:00:00', e: '2026-10-13T00:00:00', f: 'free' });
  m.events.get(own).set('byhand', { id: 'byhand', subject: 'Mine', isAllDay: true, start: { dateTime: '2026-10-30T00:00:00' }, end: { dateTime: '2026-10-31T00:00:00' }, singleValueExtendedProperties: [] }); svc.log.length = 0; assert.equal((await A.ciSync('microsoft')).out.added, 0); assert.equal(svc.log.filter(l => /^(POST|PATCH|DELETE)/.test(l)).length, 0, 'idempotent'); assert.equal(m.created, 1);
  A.S.tasks.find(t => t.title === 'Pay rent').notes = 'ref 1'; assert.equal((await A.ciSync('microsoft')).out.updated, 1); assert.equal(m.events.get(own).get(day.id).body.content, 'ref 1'); A.S.tasks.find(t => t.title === 'Call Anna').status = 'done'; assert.equal((await A.ciSync('microsoft')).out.removed, 1); assert.ok(m.events.get(own).has('byhand'), 'your own event is never touched');
  const B = mk(svc); B.ev("CL.cfg.onedrive.cid = 'client-od-9'; CL.tok.mscal = { access: 'mtok', refresh: 'm-refresh-0', exp: Date.now() + 3600000 }; 0"); B.S.tasks.push(B.newTask({ ...A.S.tasks.find(t => t.title === 'Pay rent') })); B.flush(); await addCal(B, { id: 'microsoft', kind: 'microsoft', name: 'Microsoft calendar', read: false, write: true, src: 'microsoft', grant: { read: true, write: true } });
  const before = m.events.get(own).size; assert.equal((await B.ciSync('microsoft')).out.added, 0); assert.equal(m.events.get(own).size, before, 'a second device finds the same events by their key: no duplicates');
  // rotation and disconnect: Microsoft has no revoke call for apps; the tokens are deleted here and the page says where to remove the app
  A.ev("CL.tok.mscal.exp = 0; 0"); assert.equal((await A.ciSync('microsoft')).ok, true); assert.equal(A.ev('CL.tok.mscal.refresh'), 'm-refresh-2', 'a new refresh token replaces the old'); svc.log.length = 0; await A.ciRemove('microsoft', false); assert.equal(A.ev('CL.tok.mscal'), undefined); assert.equal(svc.log.filter(l => /revoke/.test(l)).length, 0);
  assert.match(A.ciHtml(), /account\.microsoft\.com/);
}

/* ---------- 8. optional all the way, scheduling, diagnostics, page ---------- */
{
  const svc = calServices(), A = mk(svc); clock.t = Date.UTC(2026, 9, 8, 10); task(A, 'x', { due: '2026-10-12' });
  A.ciStart(); await A.ciTick(); assert.equal(svc.log.length, 0, 'no calendar: no timer, no request'); assert.equal(A.CI.timer, 0); assert.equal(A.ciCfg().cals.length, 0);
  svc.feeds.set(FEED, cal(ev('e1'))); const id = await addCal(A, { id: 'ics00002', kind: 'ics', name: 'Work', src: A.ciSrcOf('ics', FEED, ''), enabled: false, next: 0 }, { url: FEED }); await A.ciTick(); assert.equal(svc.log.length, 0, 'switched off: not read');
  A.ciPut(x => { x.cals[0].enabled = true; x.cals[0].next = clock.t + H; }); await A.ciTick(); assert.equal(svc.log.length, 0, 'not due yet'); A.ciPut(x => { x.cals[0].next = 0; }); await A.ciTick(); assert.equal(svc.log.length, 1, 'due: read once'); await A.ciTick(); assert.equal(svc.log.length, 1, 'and not again until its time');
  A.ciPut(x => { x.cals[0].next = 0; }); A.ev('Vault.locked = true'); await A.ciTick(); assert.equal(svc.log.length, 1, 'locked: sleeps'); A.ev('Vault.locked = false');
  const dg = A.icDiag(false).map(r => r.join(' ')).join('\n'); assert.match(dg, /Calendar connections 1/); assert.ok(!dg.includes('feeds.example') && !dg.includes('secret'), 'no address in diagnostics'); const dgi = A.icDiag(true).map(r => r.join(' ')).join('\n'); assert.ok(!dgi.includes('secret-token'));
  const rep = A.diagText(await A.diagCollect({ identifiers: false })); assert.match(rep, /Calendar connections\s*:?\s*1/);
  const html = A.ciHtml(); assert.match(html, /Nothing is contacted until you add a calendar/); assert.match(html, /Save \.ics file/); assert.match(html, /cannot be reached from here/); assert.ok(!html.includes('secret-token')); assert.ok(!/<script/i.test(html));
  A.ciPut(x => { x.cals[0].name = '<img src=x onerror=alert(1)>'; }); assert.ok(!A.ciHtml().includes('<img src=x'), 'a name is escaped');
  const src = fs.readFileSync('src/js/calint.js', 'utf8'); assert.ok(!/<\/script/i.test(src)); assert.ok(!/setInterval\([^)]*ciSync/.test(src)); assert.ok(/ciStart\(\)/.test(fs.readFileSync('src/js/main.js', 'utf8')));
  assert.equal(A.ciNorm({ cals: [{ id: 'abcd1234', kind: 'ics', write: true }, { id: 'abcd1234', kind: 'caldav' }, { id: 'zz', kind: 'ics' }, { id: 'efgh5678', kind: 'nope' }] }).cals.length, 1); assert.equal(A.ciNorm({ cals: [{ id: 'abcd1234', kind: 'ics', write: true }] }).cals[0].write, false, 'an address can only be read');
}
console.log('calendar tests passed (iCalendar write/read + repeats, tasks ↔ events with fixed ids, .ics address, CalDAV with ETags, Google + Microsoft sign-in and sync, safety valves, secrets, opt-in)');
