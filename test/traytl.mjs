// The desktop tray's timetable with encryption on (0.10.1): opt-in, only while unlocked, only times/subjects/rooms, never for teachers or reminder text,
// gone the moment the app locks, and the choice is device-only (never in the synced vault header or in a backup).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeApp, fakeIndexedDB, clock } from './harness.mjs';
const PASS = 'correct horse battery staple', J = o => JSON.parse(JSON.stringify(o));
const plan = a => J(a.__run('bgPlan(Date.now())'));
// a real school day: a standard set of periods, Maths with a teacher in room R4 every day, and a reminder with a readable title
const setup = async () => {
  const store = {}, a = makeApp({ store, indexedDB: fakeIndexedDB() });
  a.__run(`window.__TAURI__ = { core: { invoke: async () => {} } }`); // the desktop app shell (not Android: the test user agent is empty)
  a.S.settings.tt.mode = 'school'; a.scSeedPeriods(); const per = a.scPeriods().filter(p => !p.brk);
  a.S.school.push({ id: 'su1', k: 'subject', name: 'Maths', short: 'Maths', color: '#e5484d' }, { id: 'te1', k: 'teacher', name: 'Ms Secret' });
  for (const d of [0, 1, 2, 3, 4, 5, 6]) a.S.school.push({ id: 'l' + d, k: 'lesson', day: d, periodId: per[0].id, subjectId: 'su1', teacherId: 'te1', room: 'R4', week: 0 });
  a.S.tasks.push(a.newTask({ title: 'Private task', due: a.todayStr(), remind: [{ t: 'at' }] })); a.save(); a.flush();
  return { a, store };
};
const names = p => p.tl.flatMap(d => d.items.map(i => i.n)).sort();

/* ---------- 1. no encryption: unchanged (full timetable, teachers included) ---------- */
{ const { a } = await setup(); const p = plan(a); assert.equal(p.locked, false); assert.deepEqual(names(p).filter((v, i, x) => x.indexOf(v) === i), ['Maths']); assert.ok(p.tl[0].items.some(i => i.te === 'Ms Secret'), 'without encryption the tray is as it always was'); }

/* ---------- 2. encryption on, option off: nothing readable ---------- */
const { a, store } = await setup(); await a.vaultEnable(PASS, { local: true, backup: true, sync: true }, {}); await a.vDrain();
{ const p = plan(a); assert.equal(a.Vault.cfg.tray, false, 'the option is off by default'); assert.equal(p.locked, true, 'the tray is told it is hidden'); assert.deepEqual(p.tl, [], 'no lessons'); assert.ok(p.rem.every(r => r.t === 'OpenTick reminder'), 'reminder text is generic'); assert.equal(JSON.stringify(p).includes('Maths'), false); assert.equal(JSON.stringify(p).includes('Private task'), false); }

/* ---------- 3. option on, unlocked: times, subjects and rooms only ---------- */
a.Vault.cfg.tray = true;
{ const p = plan(a); assert.equal(p.locked, false, 'the tray may show it'); assert.deepEqual(names(p).filter((v, i, x) => x.indexOf(v) === i), ['Maths']); const it = p.tl[0].items.find(i => i.n === 'Maths');
  assert.equal(it.r, 'R4'); assert.ok(it.tm && it.as < it.bs); assert.equal(it.te, '', 'NO teacher name with encryption on'); assert.equal(JSON.stringify(p).includes('Ms Secret'), false);
  assert.ok(p.rem.every(r => r.t === 'OpenTick reminder' && r.b === 'Open OpenTick to see it'), 'reminders stay generic: the option is only for the timetable'); assert.equal(JSON.stringify(p).includes('Private task'), false, 'tasks are never in the plan'); }
// the tray toggle in the background settings still wins: with the tray switched off nothing is sent for it
{ a.S.settings.svc = { ...(a.S.settings.svc || {}), tray: false }; assert.deepEqual(plan(a).tl, [], 'tray off → no lessons'); a.S.settings.svc.tray = true; }
// not on the desktop (Android keeps its own widgets switch; the web has no tray)
{ a.__run(`window.__TAURI__ = null`); assert.deepEqual(plan(a).tl, [], 'the option is for the desktop app only'); a.__run(`window.__TAURI__ = { core: { invoke: async () => {} } }`); }
// encryption that does not cover this device's data: nothing is hidden in the first place
{ const sc = { ...a.Vault.cfg.scopes }; a.Vault.cfg.scopes.local = false; const p = plan(a); assert.equal(p.locked, false); assert.ok(p.tl.length > 0); a.Vault.cfg.scopes = sc; }

/* ---------- 4. locking removes it at once, and unlocking brings it back ---------- */
{ const pushes = []; a.__run(`globalThis.__pushes = []; window.__TAURI__.core.invoke = async (c, o) => { if (c === 'bg_set') __pushes.push(o.plan); }`);
  a.__run('bgLastBody = ""; bgPushed = false'); await a.__run('bgPush()'); let last = JSON.parse(J(a.__run('__pushes')).pop()); assert.ok(last.tl.length, 'unlocked: pushed with the timetable');
  a.Vault.cfg.auto = 1; await a.vaultLockNow(); await new Promise(r => setTimeout(r, 30)); const all = J(a.__run('__pushes')); last = JSON.parse(all[all.length - 1]);
  assert.equal(last.locked, true, 'locking pushed a new plan straight away (not at the next refresh)'); assert.deepEqual(last.tl, [], 'with no lessons'); assert.deepEqual(last.rem, [], 'and no reminders'); assert.equal(all[all.length - 1].includes('Maths'), false, 'nothing readable is left in what the tray holds');
  const p = plan(a); assert.equal(p.locked, true); assert.deepEqual(p.tl, []); }

/* ---------- 5. the choice is device-only: nothing in the synced header, a sealed backup or the export changes with it ---------- */
{ const { a: b } = await setup(); await b.vaultEnable(PASS, { local: true, backup: true, sync: true }, {}); await b.vDrain();
  const exp = () => JSON.stringify(J(b.__run('JSON.parse(exportBody())')).data === undefined ? J(b.__run('JSON.parse(exportBody())')) : J(b.__run('JSON.parse(exportBody())')).data);
  const hdr = () => JSON.stringify(J(b.__run('vaultHeader()'))), e0 = exp(), h0 = hdr(); b.Vault.cfg.tray = true; b.Vault.cfg.widgets = true; b.Vault.cfg.remember = true;
  assert.equal(exp(), e0, 'switching the device-only choices changes nothing in an export'); assert.equal(hdr(), h0, 'or in the header that is synced');
  assert.deepEqual(Object.keys(JSON.parse(h0)).sort(), ['hv', 'id', 'kdf', 'p', 'r', 'v'], 'the synced header holds the key material only: no device choices'); }

/* ---------- 6. the settings and the wording ---------- */
{ const ui = readFileSync(new URL('../src/js/vaultui.js', import.meta.url), 'utf8'); assert.ok(ui.includes('data-vo="tray"') && ui.includes("k === 'tray'"), 'the switch is in the encryption settings and wired');
  assert.ok(/memory only, never in a file/.test(ui), 'it says where the data lives'); assert.ok(/anyone who can see your screen/.test(ui), 'and the real trade-off');
  const lock = ui.slice(ui.indexOf('async function vaultLockNow'), ui.indexOf('async function vaultReset')); assert.ok(lock.includes('bgSync(true)'), 'locking pushes a new plan');
  const policy = readFileSync(new URL('../docs/privacy-policy.md', import.meta.url), 'utf8'); assert.ok(/tray menu while OpenTick is unlocked/.test(policy), 'the privacy policy says so');
  const rs = readFileSync(new URL('../src-tauri/src/bg.rs', import.meta.url), 'utf8'); assert.ok(rs.includes('Timetable hidden while locked or encrypted'), 'the tray text points to the setting');
  assert.equal(/fs::write\([^)]*plan/.test(rs), false, 'the Rust side never writes the plan to a file'); }
console.log('tray timetable tests passed (opt-in, unlocked only, no teachers, generic reminders, cleared on lock, device-only)');
process.exit(0);
