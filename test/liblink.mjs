// Links from the pack library's website (0.10.1): opentick://pack/<CODE> opens "Add a pack by code" with the code filled in. It adds nothing, looks nothing up,
// works with integrations OFF, ignores anything that is not a code, waits for the unlock, and the scheme is registered for the person only when they ask.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeApp, fakeIndexedDB } from './harness.mjs';
const J = o => JSON.parse(JSON.stringify(o));
const app = (o = {}) => { const store = o.store || {}, a = makeApp({ store, indexedDB: fakeIndexedDB() }); a.__run(`globalThis.__opened = []; packCodeOpen = (c) => { __opened.push(c); }; globalThis.__toasts = []; toast = m => { __toasts.push(m); };`); return { a, store }; };
const opened = a => J(a.__run('__opened')), parse = (a, u) => J(a.__run(`llParse(${JSON.stringify(u)})`));

/* ---------- 1. what is a library link ---------- */
{ const { a } = app();
  for (const u of ['opentick://pack/K7QM-3XRD', 'opentick://pack/k7qm3xrd', 'OPENTICK://PACK/K7QM-3XRD', 'opentick://pack/K7QM-3XRD?v=1.2.3', 'opentick://pack/K7QM-3XRD/', 'web+opentick:pack/K7QM-3XRD', 'web+opentick://pack/K7QM-3XRD', 'opentick://pack/k7qm%203xrd', 'opentick://pack/K7QM-3XRD#x'])
    assert.deepEqual(parse(a, u), { code: 'K7QM-3XRD' }, u + ' is the code K7QM-3XRD');
  assert.deepEqual(parse(a, 'opentick://pack/KOQM-3XRD'), { code: 'K0QM-3XRD' }, 'a letter O is read as the digit 0, as when a code is typed');
  assert.deepEqual(parse(a, 'opentick://pack/KUQM-3XRD'), { bad: true }, 'a letter that is never in a code (U) is not accepted');
}
{ const { a } = app();
  for (const u of ['opentick://pack/K7QM', 'opentick://pack/', 'opentick://pack', 'opentick://pack/K7QM-3XRD-EXTRA', 'opentick://pack/K7QM-3XRD/more', 'opentick://pack/../../etc', 'opentick://pack/%00%00%00%00%00%00%00%00', 'opentick://pack/<script>alert(1)</script>']) { const r = parse(a, u); assert.ok(r === null || r.bad === true, `${u} is not a usable library link`); assert.equal(r && r.code, undefined); }
  for (const u of ['opentick://x-callback-url/tasks.list?app=a.b', 'opentick://tasks.add', 'https://example.com/pack/K7QM-3XRD', 'javascript:alert(1)', 'pack/K7QM-3XRD', '', null, 42, undefined, 'opentick://pack/' + 'A'.repeat(400)]) assert.equal(parse(a, u), null, `${String(u).slice(0, 40)} is not a library link, the Bridge keeps it`);
}

/* ---------- 2. handling: opens the dialog with the code, once, and with integrations OFF ---------- */
{ const { a } = app(); assert.equal(a.brCfg().on, false, 'integrations are off'); const fp0 = a.fingerprint(a.snapshot());
  assert.equal(await a.bridgeHandleUrl('opentick://pack/K7QM-3XRD'), true, 'handled'); assert.deepEqual(opened(a), ['K7QM-3XRD'], 'the dialog opens with the code');
  assert.equal(a.brCfg().apps && Object.keys(a.brCfg().apps).length, 0, 'no app was paired, nothing was granted'); assert.equal(J(a.__run('__toasts')).length, 0);
  await a.bridgeHandleUrl('opentick://pack/K7QM-3XRD'); assert.equal(opened(a).length, 1, 'the same link arriving twice (event + queue) opens it once');
  await a.bridgeHandleUrl('opentick://pack/ABCD-EFGH'); assert.deepEqual(opened(a), ['K7QM-3XRD', 'ABCD-EFGH'], 'a different code opens again');
  assert.equal(a.fingerprint(a.snapshot()), fp0, 'nothing was added to the data');
  const r = await a.bridgeHandleUrl('opentick://pack/nope'); assert.equal(r, true, 'a pack link without a code is still ours'); assert.equal(opened(a).length, 2); assert.ok(J(a.__run('__toasts'))[0].includes('valid pack code'), 'and says so');
  const other = await a.bridgeHandleUrl('opentick://tasks.add?app=a.b'); assert.notEqual(other, true, 'a Bridge link still goes to the Bridge'); assert.equal(opened(a).length, 2); }
// the lookup is not made by the link: only the dialog opens (the library is contacted when the person presses Find pack)
{ const calls = []; const a = makeApp({ store: {}, indexedDB: fakeIndexedDB(), fetch: async u => { calls.push(String(u)); throw new Error('no network in this test'); } }); a.__run(`globalThis.__n = 0; openModal = () => { __n++; };`);
  await a.bridgeHandleUrl('opentick://pack/K7QM-3XRD'); assert.deepEqual(calls, [], 'no request is made by the link itself'); assert.equal(J(a.__run('__n')), 1, 'the “Add a pack by code” dialog is what opens'); }

/* ---------- 3. a locked app waits for the unlock ---------- */
{ const { a } = app(); a.__run('Vault.locked = true'); a.__run(`llLast = { code: '', at: 0 }`); await a.bridgeHandleUrl('opentick://pack/K7QM-3XRD'); assert.deepEqual(opened(a), [], 'locked: nothing opens over the lock screen');
  a.__run('Vault.locked = false'); await new Promise(r => setTimeout(r, 1700)); assert.deepEqual(opened(a), ['K7QM-3XRD'], 'after the unlock it opens'); }

/* ---------- 4. the scheme is registered only when asked ---------- */
{ const { a, store } = app(); a.__run(`globalThis.__reg = []; window.__TAURI__ = { core: { invoke: async (c, o) => { if (c === 'link_scheme') __reg.push(o.on); return []; } }, event: { listen: async () => {} } }`);
  assert.equal(J(a.__run('llSchemeWanted()')), false, 'off by default'); await a.__run('bridgeNative()'); assert.deepEqual(J(a.__run('__reg')), [false], 'nothing registers the scheme by itself');
  a.__run('brNativeOn = true'); a.__run('llSet(true)'); await new Promise(r => setTimeout(r, 20)); assert.equal(J(a.__run('__reg')).pop(), true, 'switching it on registers it now'); assert.equal(JSON.parse(store['opentick.liblink.v1']).open, true, 'and remembers it on this device');
  a.__run('llSet(false)'); await new Promise(r => setTimeout(r, 20)); assert.equal(J(a.__run('__reg')).pop(), false, 'switching it off removes it again');
  assert.equal(JSON.stringify(a.S).includes('liblink'), false, 'the choice is device-only: it is not in the synced data'); }
{ const { a } = app(); a.__run(`window.__TAURI__ = { core: { invoke: async () => [] } }`); assert.equal(/data-ll="open"/.test(J(a.__run('llSettingsHtml()'))), true, 'the switch is shown in the desktop app (Windows/Linux)'); a.__run('window.__TAURI__ = null'); assert.equal(J(a.__run('llSettingsHtml()')), '', 'and not on the web'); a.__run(`window.__TAURI__ = { core: {} }; navigator.userAgent = 'Android 14'`); }
const lib = readFileSync(new URL('../src/js/packlib.js', import.meta.url), 'utf8'); assert.ok(lib.includes('llSettingsHtml'), 'the switch is in Settings → Sections & packs');
console.log('library link tests passed (opentick://pack/<code>: strict parsing, opens the dialog only, Bridge off, waits for unlock, scheme only on request)');
process.exit(0);
