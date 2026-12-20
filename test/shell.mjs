// Leaving the desktop app (0.11.0): closing the window right after a change must neither freeze nor skip the sync.
// The Rust side cannot be compiled in this test (no Tauri toolchain), so the rules that keep it from freezing are checked in the source, and the page's half is run.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeApp } from './harness.mjs';

const rs = f => readFileSync(new URL('../src-tauri/src/' + f, import.meta.url), 'utf8');
const strip = t => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '');
const bg = strip(rs('bg.rs')), lib = strip(rs('lib.rs'));
const body = (src, head) => { const i = src.indexOf(head); assert.ok(i >= 0, head + ' exists'); let d = 0, j = src.indexOf('{', i); const a = j; for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && --d === 0) break; } return src.slice(a, j + 1); };

/* ---------- 1. the rule that prevents the freeze ----------
   The main thread (window close, a new plan arriving) and the background thread (every 15 s) share one lock. The background thread must not ask the window or the tray for
   anything while it holds it: those are answered by the main thread, which may at that moment be waiting for the same lock. */
{
  const ev = body(bg, 'pub fn on_window_event');
  assert.ok(!/\.lock\(/.test(ev), 'the window-close handler never takes the lock (it runs on the main thread)');
  assert.ok(/state\.close\.load/.test(ev) && /state\.guard\.load/.test(ev), 'it decides from the atomic flags');
  const tick = body(bg, 'fn tick(');
  const lockAt = tick.indexOf('state.st.lock()'), hiddenAt = tick.indexOf('window_hidden(app)');
  assert.ok(hiddenAt >= 0 && hiddenAt < lockAt, 'the window is asked before the lock is taken');
  const held = tick.slice(lockAt, tick.indexOf('(g.plan.clone()'));
  for (const bad of ['window_hidden', 'refresh_tray', 'tray_by_id', 'notification()', 'get_webview_window', 'set_menu', 'is_visible']) assert.ok(!held.includes(bad), `${bad} is not called while the lock is held`);
  assert.ok(!/fn refresh_tray\(app: &AppHandle, inner/.test(bg), 'the tray menu is built from a copy of the plan, not from the locked data');
  const set = body(bg, 'pub fn bg_set');
  assert.ok(/state\.close\.store/.test(set) && !/g\.close/.test(bg), 'close-to-tray is an atomic flag');
}

/* ---------- 2. the page and the shell agree on the names, and neither can wait for ever ---------- */
{
  const js = readFileSync(new URL('../src/js/exitsync.js', import.meta.url), 'utf8');
  const used = [...js.matchAll(/invoke\('(bg_[a-z_]+)'/g)].map(m => m[1]);
  assert.deepEqual([...new Set(used)].sort(), ['bg_exit_ack', 'bg_exit_cancel', 'bg_exit_guard', 'bg_quit'], 'the page uses exactly these commands');
  for (const c of used) { assert.ok(new RegExp(`pub fn ${c}\\(`).test(bg), `${c} exists in bg.rs`); assert.ok(lib.includes('bg::' + c), `${c} is registered in lib.rs`); }
  assert.ok(js.includes("'opentick-quit-asked'") && bg.includes('"opentick-quit-asked"'), 'the same event name on both sides');
  const num = n => +new RegExp(`const ${n}: u64 = (\\d+);`).exec(bg)[1], answer = num('QUIT_ANSWER_SECS'), grace = num('QUIT_GRACE_SECS'), max = +/var EX_MAX = (\d+)/.exec(js)[1] / 1000;
  assert.ok(answer <= 5 && grace > answer, 'a page that never answers is left after a few seconds');
  assert.ok(max + 5 < grace, `the page's own limit (${max}s plus its closing message) ends before the shell's (${grace}s), so the page decides when it can`);
  assert.ok(/handle\.exit\(0\)/.test(bg) && /app\.exit\(0\)/.test(bg), 'every path ends in an exit');
  assert.ok(/"quit" => request_quit\(app\)/.test(bg), 'Quit in the tray menu goes through the same question');
}

/* ---------- 3. the page's half: when is there something left to send? ---------- */
{
  const a = makeApp({});
  assert.equal(a.exDirty(), false, 'no sync set up: nothing to wait for');
  a.Sync.cfg.provider = 'webdav'; a.Sync.cfg.auto = true; a.Sync.cfg.fp = null;
  assert.equal(a.exDirty(), true, 'sync set up and never sent: there is something to send');
  a.Sync.cfg.fp = a.fingerprint(a.snapshot());
  assert.equal(a.exDirty(), false, 'everything sent');
  a.S.tasks.push(a.newTask({ title: 'Ticked a second ago' })); a.save(); // (a change that is still waiting to be saved)
  assert.equal(a.exDirty(), true, 'a change waiting in the 120 ms save is counted too');
  a.Sync.cfg.auto = false;
  assert.equal(a.exDirty(), false, 'sync by hand: the person decides when, so leaving does not force one');
  a.Sync.cfg.auto = true; a.Sync.busy = true;
  assert.equal(a.exDirty(), true, 'a sync that is running is waited for');
  a.Sync.busy = false; a.Vault.locked = true;
  assert.equal(a.exDirty(), false, 'locked: there is nothing readable to send');
}
console.log('shell exit tests passed (no lock held across window/tray calls, the page and shell agree, the page knows what is left to send)');
