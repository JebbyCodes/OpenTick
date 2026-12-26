// The diagnostic log (0.10.1): levels, a quiet default, line format, what never gets written (content, secrets), folding and flood limits, a bounded file with rotation,
// the browser fallback, failure handling, and that it is device-only.
import assert from 'node:assert/strict';
import { makeApp, fakeIndexedDB, clock } from './harness.mjs';
const J = o => JSON.parse(JSON.stringify(o));
// an app with a fake desktop file system (a Map), so every write can be seen
const desk = (o = {}) => {
  const store = o.store || {}, a = makeApp({ store, indexedDB: fakeIndexedDB() });
  a.__run(`globalThis.__fs = new Map(); globalThis.__w = { writes: 0, fail: false, appends: 0 };
    const fs = { mkdir: async () => {}, stat: async f => { if (!__fs.has(f)) throw new Error('not found'); return { size: new TextEncoder().encode(__fs.get(f)).length }; }, readTextFile: async f => { if (!__fs.has(f)) throw new Error('not found'); return __fs.get(f); },
      writeTextFile: async (f, t, op) => { if (__w.fail) throw new Error('disk full'); __w.writes++; if (op && op.append) { __w.appends++; __fs.set(f, (__fs.get(f) || '') + t); } else __fs.set(f, t); } };
    window.__TAURI__ = { path: { appDataDir: async () => '/data/app' }, fs, opener: { revealItemInDir: async p => { __w.shown = p; } } };`);
  return { a, store };
};
const files = a => J(a.__run('[...__fs.entries()]')), file = (a, n = 'opentick.log') => (J(a.__run(`__fs.get('/data/app/logs/${n}') || ''`)));
const flush = async a => { await a.__run('lgFlush()'); await new Promise(r => setTimeout(r, 5)); };
const setLevel = (a, level, mb) => a.__run(`lgSetCfg(${JSON.stringify({ level, ...(mb ? { mb } : {}) })})`);
const all = a => file(a) + file(a, 'opentick.1.log');

/* ---------- 1. a quiet default, and the levels ---------- */
{ const { a } = desk(); assert.equal(J(a.__run('lgCfg()')).level, 'error', 'the default is Errors'); assert.equal(J(a.__run('lgCfg()')).mb, 2);
  a.__run(`logI('app', 'info'); logW('sync', 'warn'); logD('storage', 'debug'); logT('render', 'trace')`); await flush(a); assert.equal(J(a.__run('__w.writes')), 0, 'below the level nothing is written: a normal session writes nothing at all');
  a.__run(`logE('storage', 'it broke')`); await flush(a); const t = file(a); assert.match(t, /^--- OpenTick .* log level error .* ---\n/, 'a header, once, with the first line'); assert.match(t, /\d{4}-\d\d-\d\dT[\d:.]+Z ERROR \[storage\] it broke\n/, 'timestamp, level, area, message');
  const w0 = J(a.__run('__w.writes')); a.__run(`logE('storage', 'again')`); await flush(a); assert.equal(file(a).split('--- OpenTick').length, 2, 'the header is not repeated within a session'); assert.ok(J(a.__run('__w.writes')) > w0); }
for (const [lv, n] of [['off', 0], ['error', 1], ['warn', 2], ['info', 3], ['debug', 4], ['trace', 5]]) { const { a } = desk(); setLevel(a, lv); a.__run(`logE('a', 'e1'); logW('a', 'w1'); logI('a', 'i1'); logD('a', 'd1'); logT('a', 't1')`); await flush(a); const lines = file(a).split('\n').filter(l => /^\d{4}-/.test(l)); assert.equal(lines.length, n, `level ${lv} writes ${n} of the 5 lines`); if (!n) assert.equal(J(a.__run('__w.writes')), 0, 'off: not even a header'); }
{ const { a, store } = desk(); setLevel(a, 'warn', 5); assert.deepEqual(JSON.parse(store['opentick.log.v1']), { level: 'warn', mb: 5, logcat: false }, 'the setting is in localStorage (the Android logcat switch, 0.12.0, is off unless asked for)'); const b = makeApp({ store, indexedDB: fakeIndexedDB() }); assert.deepEqual(J(b.__run('lgCfg()')), { level: 'warn', mb: 5, logcat: false }, 'and is there after a restart');
  for (const bad of ['{"level":"verbose","mb":3}', 'junk', '[]', 'null']) assert.deepEqual(J(makeApp({ store: { 'opentick.log.v1': bad }, indexedDB: fakeIndexedDB() }).__run('lgCfg()')), { level: 'error', mb: 2, logcat: false }, `damaged setting (${bad}) → the default`); }

/* ---------- 2. what is never written ---------- */
{ const { a } = desk(); setLevel(a, 'trace');
  a.__run(`logI('sync', 'uploaded to https://user:hunter2@dav.example.org/remote.php/dav/files/jane/Secret%20Folder?token=abc123token#frag Bearer abcdefghij1234 and joined ' + 'jane.doe@example.com from /home/jane/notes', {
      title: 'My secret diary', body: 'SECRETNOTEBODY', notes: ['SECRETNOTE2'], name: 'Dentist for Tom', passphrase: 'correct horse battery', pass: 'hunter2', accessToken: 'ya29.A0AfH6SM', refresh_token: 'r-tok', code: '4/0AX4XfWh', key: 'KEYMATERIAL', authorization: 'Bearer xyz',
      client_secret: 'CSEC', url: 'https://secret.example.com/a?b=c', path: '/home/jane/Documents/diary.md', n: 42, ok: true, ids: [1, 2, 3], nested: { text: 'NESTEDTEXT', count: 7, deep: { deeper: { deepest: 'x' } } }, big: 'x'.repeat(5000),
      plain: 'a harmless note about sync', envelope: 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789AbCdEf', jwt: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dBjftJeZ4CVPmB92K27uhbUJU1p1r_wW1gFWFOEjXk' })`);
  await flush(a); const t = all(a);
  for (const bad of ['hunter2', 'SECRETNOTE', 'My secret diary', 'Dentist', 'Tom', 'correct horse', 'ya29', 'r-tok', '4/0AX4', 'KEYMATERIAL', 'CSEC', 'abc123token', 'abcdefghij1234', 'jane.doe', 'Secret%20Folder', '/home/jane', 'secret.example.com', 'NESTEDTEXT', 'AbCdEfGhIjKlMnOpQrStUvWxYz01234', 'dBjftJeZ4CVPmB92K27', 'Documents/diary', 'frag', 'files/jane', 'xyz"'])
    assert.equal(t.includes(bad), false, `“${bad}” is not in the log`);
  for (const good of ['dav.example.org', '[email]', '[redacted]', '[omitted:15]', '"n":42', '"ok":true', '"ids":[1,2,3]', 'a harmless note about sync', '"count":7', '[object]', '~']) assert.ok(t.includes(good), `“${good}” is in the log`);
  assert.ok(t.length < 3000, 'a 5000 character value is cut: ' + t.length); }
{ const { a } = desk(); setLevel(a, 'trace'); // errors: name, message without quoted text, stack without paths
  a.__run(`const e = new SyntaxError('Unexpected token \\'S\\', "Secret title for you"... is not valid JSON'); e.stack = 'SyntaxError: x\\n    at JSON.parse (<anonymous>)\\n    at load (file:///home/jane/app/index.html:123:45)\\n    at Object.run (https://example.org/assets/app.js?v=1:7:9)'; logE('storage', 'could not read', { err: e });
    logE('storage', 'cannot read', { err: new TypeError("Cannot read properties of undefined (reading 'title')") });`);
  await flush(a); const t = all(a); assert.equal(t.includes('Secret title'), false, 'text quoted by an error message is removed'); assert.ok(/SyntaxError/.test(t) && /is not valid JSON/.test(t) && t.includes('…'), 'the error name and the shape of the message stay');
  assert.ok(/reading 'title'/.test(t), 'a short identifier quoted by the error stays (it says what failed)'); assert.equal(/\/home\/jane|file:\/\//.test(t), false, 'no paths in stack frames'); assert.ok(/at load \(index\.html:123:45\)/.test(t), 'the frame keeps function, file name and position'); assert.ok(/    at JSON\.parse/.test(t), 'frames are indented under the line'); }
{ const { a } = desk(); setLevel(a, 'trace'); // a real Error's stack starts with its message in Chrome and Node: that line (and a message that runs over several lines) must not reach the file
  a.__run(`const e = new Error('could not save "Dentist for Tom"\\nat least one jane.doe@example.com entry is missing'); logE('app', 'real error', { err: e }); const f = new Error('plain secret words'); f.message = 'changed after creation: Private Words'; logE('app', 'late message', { err: f });
    const g = new Error('x'); g.stack = 'Error: x\\n    at fn (https://example.org/app.js:10:5)\\nsecret line with an @ sign\\nbar@https://example.org/app.js:3:4'; logE('app', 'mixed stack', { err: g });`);
  await flush(a); const t = all(a); for (const bad of ['Dentist', 'Tom', 'jane.doe', 'plain secret', 'secret line']) assert.equal(t.includes(bad), false, `“${bad}” from an error's stack header is not written`);
  assert.equal(t.split('at least one').length - 1, 1, 'the second line of a message is in the message (redacted) and NOT again in the stack'); assert.equal(t.split('Private Words').length - 1, 1, 'a message changed after the error was made: once, from the message, not from the old header');
  assert.ok(/real error/.test(t) && /app\.js:10:5/.test(t) && /bar@|app\.js:3:4/.test(t), 'real frames are kept'); }
{ const { a } = desk(); setLevel(a, 'trace'); // never throws, whatever it is given
  a.__run(`const c = {}; c.self = c; const g = { get boom() { throw new Error('getter'); } }; let ok = 0;
    for (const x of [c, g, Symbol('s'), 10n, () => 1, new Proxy({}, { ownKeys() { throw new Error('p'); } }), 'x'.repeat(1e6), undefined, null, NaN, Infinity, new Error('e'), new Date(0), [c], { a: c }]) { try { logE('a', 'm', x); logW('a', x); logI(x, 'm', () => x); ok++; } catch (e) { throw new Error('threw for ' + String(x).slice(0, 20)); } }
    logE('a', 'ctx function that throws', () => { throw new Error('nope'); }); globalThis.__ok = ok;`); assert.equal(J(a.__run('__ok')), 15, 'otLog never throws'); await flush(a); assert.ok(file(a).length > 0); }

/* ---------- 3. folding and floods ---------- */
{ const { a } = desk(); a.__run(`for (let i = 0; i < 1000; i++) logE('sync', 'same problem')`); await flush(a); const lines = file(a).split('\n').filter(l => /same problem/.test(l)); assert.equal(lines.length, 1, 'a repeated line is written once'); a.__run(`logE('sync', 'something else')`); await flush(a);
  assert.match(file(a), /the line above repeated 999 more times/, 'and says how many times'); }
{ const { a } = desk(); a.__run(`for (let i = 0; i < 2000; i++) logE('sync', 'distinct ' + i)`); await flush(a); const n = file(a).split('\n').filter(l => /ERROR/.test(l)).length; assert.ok(n <= 300, 'a flood is capped: ' + n); clock.t += 61000; a.__run(`logE('sync', 'after the flood')`); await flush(a); assert.match(file(a), /1700 log lines were dropped/, 'and what was dropped is counted, not silent'); }

// two lines that say the same words but differ in what they report are two events: both are kept (a pack added, then another pack added)
{ const { a } = desk(); setLevel(a, 'info'); a.__run(`logI('packs', 'pack added', { pack: 'first-one' }); logI('packs', 'pack added', { pack: 'second-one' }); logI('packs', 'pack added', { pack: 'second-one' }); logW('crypto', 'unlock failed', { reason: 'wrong', err: null })`); await flush(a); const t = file(a);
  assert.ok(t.includes('first-one') && t.includes('second-one'), 'both differing lines are written'); assert.match(t, /the line above repeated 1 more time/, 'a true repeat is still folded'); assert.equal(/"err"/.test(t), false, 'err: null writes no error object'); }

/* ---------- 4. bounded, with rotation ---------- */
{ const { a } = desk(); setLevel(a, 'info', 1); const line = 'lorem ipsum '.repeat(15);
  for (let k = 0; k < 140; k++) { a.__run(`for (let i = 0; i < 60; i++) logI('sync', 'batch ${k} line ' + i + ' ${line}')`); clock.t += 61000; await flush(a); }
  const cur = new TextEncoder().encode(file(a)).length, old = new TextEncoder().encode(file(a, 'opentick.1.log')).length; assert.ok(old > 0, 'the previous part exists'); assert.ok(cur + old <= 1048576 + 8192, `the two parts together stay within the chosen size (1 MB): ${cur + old}`);
  assert.ok(/batch 139 line 59/.test(file(a)), 'the newest line is there'); assert.equal(/batch 0 line 0 /.test(all(a)), false, 'the oldest are gone'); assert.ok(file(a).includes('batch 139') && !file(a).includes('batch 0 '), 'a part never holds old and new mixed up'); }

/* ---------- 5. a failing disk is survived ---------- */
{ const { a } = desk(); a.__run('__w.fail = true; logE("storage", "while the disk is full")'); await flush(a); assert.match(J(a.__run('LG.err')), /disk full/, 'the failure is remembered, not thrown'); a.__run('__w.fail = false; logE("storage", "later")'); await flush(a);
  assert.ok(/while the disk is full/.test(file(a)) && /later/.test(file(a)), 'what could not be written is written once the disk works again'); assert.equal(J(a.__run('LG.err')), ''); }

/* ---------- 6. no file system: kept inside the browser, same limits ---------- */
{ const store = {}, a = makeApp({ store, indexedDB: fakeIndexedDB() }); setLevel(a, 'info', 1); a.__run(`logI('app', 'first'); logE('app', 'second')`); await flush(a);
  const txt = J(await a.__run('lgReadAll()')); assert.ok(/first/.test(txt) && /second/.test(txt) && /^--- OpenTick/.test(txt), 'lines are kept in the browser'); assert.equal(J(await a.__run('lgOpen().then(s => s.kind)')), 'browser');
  for (let k = 0; k < 60; k++) { a.__run(`for (let i = 0; i < 120; i++) logI('sync', 'b${k} ' + i + ' ' + 'lorem ipsum '.repeat(15))`); clock.t += 61000; await flush(a); }
  const size = J(await a.__run('lgOpen().then(s => s.size())')); assert.ok(size <= 1048576 + 20000, 'bounded inside the browser too: ' + size); const t2 = J(await a.__run('lgReadAll()')); assert.ok(/b59 119/.test(t2) && !/ b0 0 /.test(t2), 'oldest dropped first');
  await a.__run('lgClear()'); assert.equal(J(await a.__run('lgReadAll()')), '', 'clear empties it'); }

/* ---------- 7. clearing, the status, the folder ---------- */
{ const { a } = desk(); a.__run(`logE('a', 'x')`); await flush(a); assert.ok(file(a).length > 0); await a.__run('lgClear()'); assert.equal(file(a), '', 'clear empties the file'); a.__run(`logE('a', 'y')`); await flush(a); assert.match(file(a), /^--- OpenTick/, 'a new header after clearing'); 
  assert.equal(J(await a.__run('lgOpen().then(s => s.reveal())')), true); assert.equal(J(a.__run('__w.shown')), '/data/app/logs/opentick.log', 'Show log file reveals the file'); assert.equal(J(await a.__run('lgOpen().then(s => s.where)')), '/data/app/logs'); }

/* ---------- 8. device-only ---------- */
{ const { a, store } = desk(); setLevel(a, 'trace'); a.__run(`logE('a', 'x')`); await flush(a);
  assert.equal(JSON.stringify(a.S).includes('opentick.log'), false, 'not in the data that syncs'); assert.equal(a.__run('exportBody()').includes('ERROR'), false, 'the log is not in a backup or export'); assert.deepEqual(Object.keys(store).filter(k => /log/.test(k)), ['opentick.log.v1'], 'only the setting is in localStorage, never the lines');
  const h = J(a.__run('logSettingsHtml()')); for (const w of ['Off', 'Errors', 'Warnings', 'Information', 'Debug', 'Trace', 'Export log', 'Show log file', 'Clear log', 'never contains the text of your notes']) assert.ok(h.includes(w), `settings: ${w}`);
  const el = { dataset: { lg: 'level' }, value: 'debug' }; assert.equal(a.__run(`logSettingsChange(${JSON.stringify(el)}, null)`), true); assert.equal(J(a.__run('lgCfg().level')), 'debug'); assert.equal(a.__run('logSettingsChange({ dataset: {}, value: "" }, null)'), false, 'other controls are left alone'); }
/* ---------- 0.12.0: the Android system log (logcat) is a copy of the same redacted lines, off unless asked for, and only in the Android app ---------- */
{ const { a } = desk(); a.__run(`globalThis.__lc = []; window.__TAURI__.core = { invoke: async (c, o) => { if (c === 'diag_log') __lc.push([c, o]); return null; } }; navigator.userAgent = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36';`);
  setLevel(a, 'info'); a.__run(`logI('sync', 'sync finished', { provider: 'webdav' })`); await flush(a); assert.equal(J(a.__run('__lc.length')), 0, 'off by default: nothing is handed to the system log');
  a.__run(`lgSetCfg({ logcat: true })`); a.__run(`logI('sync', 'sync finished', { provider: 'webdav' }); logE('app', 'uncaught error', { err: { name: 'Error', message: 'crash for dana@example.com with token abcdefghijklmnopqrstuvwxyz0123456789' } })`); await flush(a);
  const lc = J(a.__run('__lc')); assert.ok(lc.length >= 1 && lc.every(([c]) => c === 'diag_log'), 'on: the lines go to the app shell, which prints them'); const text = JSON.stringify(lc);
  assert.ok(/sync finished/.test(text) && !/dana@example\.com/.test(text) && !/abcdefghijklmnopqrstuvwxyz0123456789/.test(text), 'and they are the redacted ones: ' + text.slice(0, 200));
  assert.equal(JSON.parse(a.store ? '{}' : '{}') && J(a.__run('lgCfg().logcat')), true, 'the choice is kept');
}
{ const { a } = desk(); a.__run(`globalThis.__lc = []; window.__TAURI__.core = { invoke: async (c, o) => { if (c === 'diag_log') __lc.push([c, o]); return null; } }; navigator.userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)';`);
  setLevel(a, 'info'); a.__run(`lgSetCfg({ logcat: true }); logI('sync', 'sync finished', {})`); await flush(a); assert.equal(J(a.__run('__lc.length')), 0, 'not on Android (a desktop app or a web page): never handed to a system log'); }
{ const hostLog = console.log; const { a } = desk(); a.__run(`globalThis.__co = []; window.__TAURI__.core = { invoke: async () => { throw new Error('unknown command'); } }; console.log = (...x) => __co.push(x.join(' ')); navigator.userAgent = 'Mozilla/5.0 (Linux; Android 14)';`);
  setLevel(a, 'info'); a.__run(`lgSetCfg({ logcat: true }); logI('sync', 'sync finished', {})`); await flush(a); await new Promise(r => setTimeout(r, 10)); assert.ok(J(a.__run('__co')).some(l => /OpenTick .*sync finished/.test(l)), 'an older shell without the command: the browser console gets it instead'); console.log = hostLog; }

console.log('diagnostic log tests passed (levels, quiet default, redaction at every level, folding, flood cap, bounded rotation, browser fallback, failure, device-only)');
process.exit(0);
