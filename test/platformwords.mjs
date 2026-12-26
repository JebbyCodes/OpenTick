// 0.12.0: wording follows where OpenTick runs. In the installed apps nothing says "browser" where it is not true, and no browser-only fix button is offered;
// on the web the browser wording (and the "Ask the browser to protect it" button) stays.
import assert from 'node:assert/strict';
import { makeApp, fakeIndexedDB } from './harness.mjs';
const boot = app => {
  const A = makeApp({ indexedDB: fakeIndexedDB() }); if (app) A.win.__TAURI__ = { core: { invoke: async () => [] } };
  A.__run(`globalThis.__persistAsked = 0; navigator.storage = { estimate: async () => ({ usage: 2e6, quota: 8e9 }), persisted: async () => false, persist: async () => { __persistAsked++; return true; } };`);
  return A;
};
const quota = async A => { const R = await A.integChecks(); const r = R.find(x => x.id === 'quota'); assert.ok(r, 'the storage-room row is there'); return r; };
const BROWSERISH = /browser|cookie|site data|password manager/i;

{ const A = boot(true), r = await quota(A);
  assert.ok(!BROWSERISH.test(r.title + ' ' + r.detail), 'app: no browser wording: ' + r.title + ' / ' + r.detail);
  assert.equal(r.fix, null, 'app: no browser-only fix button'); assert.notEqual(r.level, 'warn', 'app: "not protected" is not a warning when there is nothing to ask for');
  assert.ok(/app’s own storage|uninstalled/.test(r.detail), 'app: says where the data lives: ' + r.detail);
  const msg = await A.INTEG_FIX.persist(); assert.ok(!/promised|did not agree/.test(msg), 'app: the browser promise is never claimed'); assert.equal(A.__run('__persistAsked'), 0, 'app: the browser is never asked to protect anything');
}
{ const A = boot(false), r = await quota(A);
  assert.ok(/browser/i.test(r.title), 'web: browser wording stays: ' + r.title); assert.equal(r.fix && r.fix.id, 'persist', 'web: the protect button is offered'); assert.equal(r.fix.label, 'Ask the browser to protect it');
  const msg = await A.INTEG_FIX.persist(); assert.ok(/promised/.test(msg)); assert.equal(A.__run('__persistAsked'), 1);
}
/* the in-app backup place and the motion toast */
{ const A = boot(true); const s = A.__run(`(() => { const i = indexedDB; indexedDB = undefined; try { return BK_DEST.app.support(); } finally { indexedDB = i; } })()`); assert.equal(s.ok, false); assert.ok(!/browser/i.test(s.why), 'app: ' + s.why); }
{ const A = boot(false); const s = A.__run(`(() => { const i = indexedDB; indexedDB = undefined; try { return BK_DEST.app.support(); } finally { indexedDB = i; } })()`); assert.ok(/browser/i.test(s.why), 'web: ' + s.why); }
/* the help text says nothing false for either */
{ const A = boot(true); const t = A.__run(`JSON.stringify(HELP)`); assert.ok(!/in the browser’s file database/.test(t), 'help: no browser-only storage claim'); }
/* the disconnect question is honest for a service with no revoke call (Microsoft) and plain for one with (Google, Dropbox) */
{ const A = boot(false); assert.ok(!A.__run('CL_P.onedrive.revoke'), 'OneDrive has no revoke call'); assert.ok(A.__run('CL_P.gdrive.revoke') && A.__run('CL_P.dropbox.revoke')); }
console.log('platformwords ok');
