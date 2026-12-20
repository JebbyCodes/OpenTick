/* OpenTick exitsync: leaving the app never loses or skips a sync.

   Sync runs 5 seconds after your last edit (sync.js), so tick a task and close the window straight away and that sync used to be skipped (the
   change stayed on this device until the next start). Now:
     * desktop app: while sync is set up (or the data is encrypted on this device) the shell asks the page before it exits. If something is still
       to be sent, a "Syncing…" screen covers the app, the sync is finished, and then the app exits. Nothing to send: it exits at once, with no
       screen. The shell never waits for ever: a page that does not answer is left after 3 seconds, one that is still working after 35.
       The Rust side (src-tauri/src/bg.rs) holds the other half: `bg_exit_guard`, `bg_exit_ack`, `bg_quit`, `bg_exit_cancel`, and the event "opentick-quit-asked".
     * browser tab / installed web app: a tab cannot be held open, so the page starts the sync the moment it is hidden or closing, and the browser's own
       "leave this page?" question appears while something is unsent.
     * phones: the sync starts the moment the app goes to the background.
   Functions and `var` only (this file is read before main.js). */

var EX = { run: 0, seq: 0, armed: null, timer: 0, quitting: false };
var EX_MAX = 20000; // the most the screen waits for a sync before leaving anyway (the data is saved on this device either way)

const exWait = ms => new Promise(r => setTimeout(r, ms));
// is there still something to send? (also writes any edit that is waiting to be saved, so the answer includes it)
function exDirty() {
  try {
    if (typeof Vault !== 'undefined' && Vault.locked) return false;
    if (!Sync.on) return false;
    flush();
    if (Sync.busy || Sync.queued) return true;
    if (!Sync.cfg.auto) return false; // sync by hand: the person decides when
    return Sync.cfg.fp !== fingerprint(snapshot());
  } catch (e) { return false; }
}
// the moment the page is hidden or leaving: send now instead of waiting out the 5 seconds
function exSendNow() {
  try {
    if (!Sync.on || !Sync.cfg.auto || Sync.busy || (typeof Vault !== 'undefined' && Vault.locked) || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
    if (exDirty()) syncNow();
  } catch (e) { /* the sync that runs later still covers it */ }
}
async function exUntilIdle(ms) { const end = Date.now() + ms; while (Sync.busy && Date.now() < end) await exWait(80); return !Sync.busy; }

/* ---------- the screen ---------- */
function exEl() {
  let el = document.getElementById('exit-sync');
  if (el) return el;
  el = document.createElement('div'); el.id = 'exit-sync'; el.className = 'exs'; el.hidden = true; el.setAttribute('role', 'alertdialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'exs-t'); el.setAttribute('aria-describedby', 'exs-d');
  el.innerHTML = '<div class="exs-card" tabindex="-1"><div class="exs-spin" aria-hidden="true"></div><h2 id="exs-t"></h2><p id="exs-d" aria-live="polite"></p><div class="exs-bar" aria-hidden="true"><i></i></div>'
    + '<div class="exs-act"><button type="button" class="btn" data-exs="stay">Stay open</button><button type="button" class="btn" data-exs="quit">Exit now</button></div>'
    + '<div class="exs-ask" hidden><h2 id="exs-at">Exit before syncing finishes?</h2><p id="exs-ad">Your latest changes (if there are any) are saved on this device, but they have not been synced yet. They will sync the next time you open OpenTick.</p>'
    + '<div class="exs-act"><button type="button" class="btn pri" data-exs="keep">Keep syncing</button><button type="button" class="btn" data-exs="force">Exit anyway</button></div></div></div>';
  el.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-exs]'); if (!b) return; const k = b.dataset.exs;
    if (k === 'quit') exAskQuit(); else if (k === 'force') exQuit(); else if (k === 'keep') exAskBack(); else exStay();
  });
  el.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (el.dataset.ask) exAskBack(); else exStay(); }
    else if (e.key === 'Tab') { const bs = [...el.querySelectorAll('button')].filter(b => !b.closest('[hidden]')), i = bs.indexOf(document.activeElement); e.preventDefault(); if (bs.length) bs[(i + (e.shiftKey ? -1 : 1) + bs.length) % bs.length].focus(); }
  });
  document.body.appendChild(el); return el;
}
/* "Exit now": while the sync is still being sent, the person is asked first, because leaving now means the latest changes are only on this device until the next start.
   (Nothing left to send, or a screen that is already saying it could not sync: it just exits.) */
function exAskQuit() {
  const el = document.getElementById('exit-sync'); if (!el || el.hidden) return exQuit();
  if (el.dataset.state !== 'busy' || !exDirty()) return exQuit();
  el.dataset.ask = '1'; el.querySelector('.exs-ask').hidden = false; const b = el.querySelector('[data-exs=keep]'); if (b) b.focus();
}
function exAskBack() { // back to the syncing screen (the sync never stopped)
  const el = document.getElementById('exit-sync'); if (!el) return; delete el.dataset.ask; el.querySelector('.exs-ask').hidden = true;
  const b = el.querySelector('[data-exs=stay]'); if (b && !el.hidden) b.focus();
}
// state: 'busy' (spinner, bar moving), 'done', 'warn' (could not finish; the changes are safe here)
function exShow(title, text, state) {
  const el = exEl(), first = el.hidden; el.hidden = false; el.dataset.state = state || 'busy';
  if (el.dataset.ask) { delete el.dataset.ask; el.querySelector('.exs-ask').hidden = true; } // the sync ended while the question was up: the answer is on the screen now
  el.querySelector('#exs-t').textContent = title; el.querySelector('#exs-d').textContent = text;
  if (first) { EX.prevFocus = document.activeElement; const b = el.querySelector('[data-exs=stay]'); if (b) b.focus(); }
}
function exHide() { const el = document.getElementById('exit-sync'); if (el) { el.hidden = true; delete el.dataset.ask; const q = el.querySelector('.exs-ask'); if (q) q.hidden = true; } clearTimeout(EX.timer); const f = EX.prevFocus; EX.prevFocus = null; try { if (f && f.focus && f.isConnected) f.focus(); } catch (e) { /* the page moved on */ } }

/* ---------- leaving ---------- */
async function exQuit() {
  if (EX.quitting) return; EX.quitting = true; clearTimeout(EX.timer);
  try { flush(); await Promise.race([vDrain(), exWait(4000)]); } catch (e) { /* what could be saved has been */ }
  const T = typeof TAURI === 'function' ? TAURI() : null;
  try { if (T && T.core && T.core.invoke) { await T.core.invoke('bg_quit'); return; } } catch (e) { /* try the window itself */ }
  try { const w = T && T.window && T.window.getCurrentWindow && T.window.getCurrentWindow(); if (w) { await w.destroy(); return; } } catch (e) { /* last resort below */ }
  EX.quitting = false; // (could not leave: stay usable)
  try { window.close(); } catch (e) { /* a browser tab cannot close itself */ }
  exHide();
}
function exStay() {
  EX.run = 0; EX.quitting = false; exHide();
  const T = typeof TAURI === 'function' ? TAURI() : null; try { if (T && T.core && T.core.invoke) T.core.invoke('bg_exit_cancel').catch(() => {}); } catch (e) { /* nothing was asked */ }
}
/* The whole leave: finish what is being saved, make sure the sync has everything, then exit. Returns when it has decided (it exits itself). */
async function exLeave() {
  if (EX.run) return; const mine = ++EX.seq; EX.run = mine; const t0 = Date.now(), budget = Sync.state === 'error' || Sync.state === 'offline' ? 6000 : EX_MAX /* the last sync failed: one short try */, left = () => budget - (Date.now() - t0), live = () => EX.run === mine;
  const wait = exDirty(); // (writes any edit that is waiting)
  let shown = false, soon = 0;
  const label = (typeof PROVIDERS !== 'undefined' && Sync.on && (PROVIDERS[Sync.cfg.provider] || {}).label) || 'your sync location';
  if (wait) { shown = true; exShow('Syncing your changes…', 'OpenTick closes as soon as they are saved to ' + label + '.', 'busy'); }
  else soon = setTimeout(() => { if (live() && !EX.quitting) { shown = true; exShow('Saving…', 'OpenTick closes as soon as your last change is written.', 'busy'); } }, 350); // only if it takes a moment
  let ok = true, why = '';
  try {
    flush(); await Promise.race([vDrain(), exWait(Math.min(6000, left()))]);
    for (let n = 0; wait && live() && n < 3 && left() > 0; n++) {
      if (Sync.busy && !(await exUntilIdle(left()))) { ok = false; why = 'It is taking longer than expected.'; break; }
      if (!exDirty()) break;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) { ok = false; why = 'You are offline.'; break; }
      await Promise.race([syncNow(), exWait(Math.max(1, left()))]);
      if (Sync.busy) { await exUntilIdle(Math.max(1, left())); }
      if (Sync.state === 'error' || Sync.state === 'offline') { ok = false; why = Sync.msg || 'The sync did not finish.'; break; }
    }
    if (wait && ok && exDirty()) { ok = false; why = 'It is taking longer than expected.'; }
  } catch (e) { ok = false; why = 'The sync did not finish.'; }
  clearTimeout(soon);
  if (!live()) return; // the person chose to stay
  if (ok) { if (shown) exShow('All synced', 'Closing…', 'done'); await exWait(shown ? 350 : 0); if (live()) exQuit(); return; }
  exShow('Closing without syncing', why + ' Your changes are saved on this device and will sync the next time OpenTick opens.', 'warn');
  EX.timer = setTimeout(() => { if (live()) exQuit(); }, 3500);
}
// the shell asks (the window's close button, or Quit in the tray menu)
function exAsked(id) {
  const T = typeof TAURI === 'function' ? TAURI() : null;
  try { if (id && T && T.core && T.core.invoke) T.core.invoke('bg_exit_ack', { id }).catch(() => {}); } catch (e) { /* the shell leaves on its own after a few seconds */ }
  if (EX.run) { exAskQuit(); return; } // asked to close again while it is working: the same question as pressing Exit now
  exLeave();
}
// tells the shell whether to ask first: while sync is on (something may be unsent) or the data is encrypted here (the last write must land)
function exArm() {
  try {
    const T = typeof TAURI === 'function' ? TAURI() : null; if (!T || !T.core || !T.core.invoke || typeof bgPlat !== 'function' || bgPlat() !== 'desktop') return;
    const want = !!((Sync.on && Sync.cfg.auto) || (typeof vaultLocalOn === 'function' && vaultLocalOn()));
    if (want === EX.armed) return; EX.armed = want;
    T.core.invoke('bg_exit_guard', { on: want }).catch(() => { EX.armed = null; });
  } catch (e) { EX.armed = null; }
}
function exWire() {
  if (typeof window === 'undefined' || (typeof WIDGET !== 'undefined' && WIDGET)) return;
  const T = typeof TAURI === 'function' ? TAURI() : null;
  if (T && T.event && T.event.listen && typeof bgPlat === 'function' && bgPlat() === 'desktop') { try { const r = T.event.listen('opentick-quit-asked', e => exAsked(Number(e && e.payload) || 0)); if (r && r.catch) r.catch(() => {}); } catch (e) { /* no event bridge */ } }
  exArm(); setInterval(exArm, 4000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) exSendNow(); });
  window.addEventListener('pagehide', exSendNow);
  window.addEventListener('beforeunload', e => { if (T) return; if ((Sync.busy || (Sync.state !== 'error' && Sync.state !== 'offline')) && exDirty()) { exSendNow(); e.preventDefault(); e.returnValue = ''; } }); // a browser tab: its own "leave this page?" while something is unsent
}
