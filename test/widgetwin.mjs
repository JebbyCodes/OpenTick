// Desktop mini-widgets (0.10.1): closing one must close the window, never leave an empty one behind.
// Root cause of the old bug: widget windows are labelled widget-<kind> but the capability that lets a window close itself only listed "main" and "widget",
// so close() was refused, and the fallback window.close() does nothing inside Tauri (an empty, borderless window stayed). Both halves are checked here.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { makeApp } from './harness.mjs';
const A = makeApp(), J = o => JSON.parse(JSON.stringify(o));
const caps = readdirSync(new URL('../src-tauri/capabilities/', import.meta.url)).filter(f => f.endsWith('.json')).map(f => JSON.parse(readFileSync(new URL('../src-tauri/capabilities/' + f, import.meta.url), 'utf8')));
const glob = (pat, s) => new RegExp('^' + pat.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$').test(s);
const grants = (label, perm) => caps.some(c => c.windows.some(w => glob(w, label)) && c.permissions.some(p => (typeof p === 'string' ? p : p.identifier) === perm));

/* ---------- 1. every window the app can open is covered by a capability that lets it close, move and be focused ---------- */
const kinds = J(A.__run('WG_KINDS.map(k => k[0])')); assert.ok(kinds.length >= 8 && kinds.includes('timetable'), 'the widget kinds are known');
for (const k of kinds) for (const p of ['core:window:allow-close', 'core:window:allow-destroy', 'core:window:allow-start-dragging', 'core:window:allow-set-focus', 'core:window:allow-show', 'core:default'])
  assert.ok(grants('widget-' + k, p), `the window "widget-${k}" is granted ${p}`);
assert.ok(grants('main', 'core:webview:allow-create-webview-window'), 'the main window may open widgets');
// least privilege: the backup file permissions are for the main window only; a widget never lists, renames or removes files
for (const p of ['fs:allow-remove', 'fs:allow-rename', 'fs:allow-read-dir', 'fs:allow-exists']) { assert.ok(grants('main', p), `main has ${p}`); for (const k of kinds) assert.equal(grants('widget-' + k, p), false, `widget-${k} does not have ${p}`); }

/* ---------- 2. closeMiniWidget ---------- */
const setup = (name, behaviour) => { // behaviour: what close() and destroy() do on the current window
  A.__run(`globalThis.__w = { calls: [], closedTab: 0, toasts: [] }; window.close = () => { __w.closedTab++; }; window.__TAURI__ = { window: { getCurrentWindow: () => ({ close: async () => { __w.calls.push('close'); ${behaviour.close}; }, destroy: async () => { __w.calls.push('destroy'); ${behaviour.destroy}; } }) } };`);
  A.__run(`toast = m => { __w.toasts.push(m); }`);
};
const state = () => J(A.__run('({ calls: __w.calls, closedTab: __w.closedTab, toasts: __w.toasts })'));
const go = async () => { await A.__run('closeMiniWidget()'); return state(); };
{ setup('ok', { close: '', destroy: '' }); const s = await go(); assert.deepEqual(s.calls, ['close'], 'a normal close uses the window API'); assert.equal(s.closedTab, 0); assert.equal(s.toasts.length, 0); }
{ setup('close refused', { close: "throw new Error('window.close not allowed')", destroy: '' }); const s = await go(); assert.deepEqual(s.calls, ['close', 'destroy'], 'if close() is refused, destroy() is tried'); assert.equal(s.closedTab, 0, 'and window.close() is NEVER called inside the app (that is what left the empty window)'); assert.equal(s.toasts.length, 0); }
{ setup('both refused', { close: "throw new Error('no')", destroy: "throw new Error('no')" }); const s = await go(); assert.deepEqual(s.calls, ['close', 'destroy']); assert.equal(s.closedTab, 0, 'still not window.close()'); assert.equal(s.toasts.length, 1, 'the person is told, and the widget keeps working'); assert.ok(/Close all widgets/.test(s.toasts[0]), 'and where to go'); }
{ A.__run(`globalThis.__w = { closedTab: 0 }; window.__TAURI__ = null; window.close = () => { __w.closedTab++; }`); await A.__run('closeMiniWidget()'); assert.equal(J(A.__run('__w.closedTab')), 1, 'a browser popup (no app shell) still closes itself'); }

/* ---------- 3. "Close all widgets" from the main window ---------- */
{
  A.__run(`globalThis.__x = { open: new Set(['widget-tasks', 'widget-timetable', 'widget']), closed: [], refuse: new Set(['widget-timetable']) };
    const mk = l => ({ close: async () => { if (__x.refuse.has(l) && !__x.destroyOk) throw new Error('refused'); __x.open.delete(l); __x.closed.push('close:' + l); }, destroy: async () => { __x.open.delete(l); __x.closed.push('destroy:' + l); } });
    window.__TAURI__ = { webviewWindow: { WebviewWindow: { getByLabel: async l => __x.open.has(l) ? mk(l) : null } } };`);
  const n = await A.__run('closeAllWidgets()'); const x = J(A.__run('({ open: [...__x.open], closed: __x.closed })'));
  assert.equal(n, 3, 'three open windows were closed, whatever way it took'); assert.deepEqual(x.open, [], 'none is left'); assert.ok(x.closed.includes('destroy:widget-timetable'), 'one that refused to close was destroyed instead'); assert.ok(x.closed.includes('close:widget'), 'the old unlabelled one is closed too');
  assert.equal(await A.__run('closeAllWidgets()'), 0, 'nothing open: 0');
  A.__run('window.__TAURI__ = null'); assert.equal(await A.__run('closeAllWidgets()'), 0, 'outside the app it does nothing');
}
const main = readFileSync(new URL('../src/js/main.js', import.meta.url), 'utf8');
assert.ok(main.includes('data-m="widget-close"') && main.includes("a === 'widget-close'"), 'Settings → Widgets has the button and it is wired');
console.log('widget window tests passed (capabilities cover widget-*, close → destroy → message, never window.close() in the app, close-all)');
process.exit(0);
