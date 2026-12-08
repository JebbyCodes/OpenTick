/* OpenTick liblink (0.10.1): links from the pack library's website.

   opentick://pack/K7QM-3XRD  (or web+opentick:pack/K7QM-3XRD)  →  "Add a pack by code" opens with that code filled in. That is all a link does:
   it never adds anything, never sends anything, and does not even look the code up: the person still presses "Find pack", and then looks the pack
   over before anything is added (so a link from anywhere else can do no more than open a dialog). It works with the Bridge (integrations) switched
   OFF: it is not a Bridge command and gives no other app any access. Anything else with our scheme is left to the Bridge.
   opentick://library/pair?code=ABCD-EFGH&site=https%3A%2F%2F… is the other library link: the website asks to link this device to a library account. It too only opens a screen (libaccount.js) that
   says who asked and what will happen; nothing is linked until the person presses the button, and an address other than the one the library itself publishes is refused.

   The scheme itself: macOS and iOS declare it in Info.plist, Android in its manifest, the .deb in its desktop entry. On Windows and for other Linux
   installs OpenTick registers it for the current user only when asked: while integrations are on, while a cloud-backup sign-in is under way, or when
   the person switches on "Open library links in this app" (Settings → Sections & packs; device only, off by default; never synced). */
const LL_KEY = 'opentick.liblink.v1';
function llCfg() { try { const c = JSON.parse(localStorage.getItem(LL_KEY) || 'null'); return { open: !!(c && c.open === true) }; } catch (e) { return { open: false }; } }
const llSchemeWanted = () => llCfg().open;
function llSet(open) {
  try { localStorage.setItem(LL_KEY, JSON.stringify({ open: !!open })); } catch (e) { /* storage off: the switch just does not stick */ }
  if (typeof bridgeNative === 'function') bridgeNative(); // register (or remove) the scheme with the system now
}
// the code in a link, or null when it is not a library link, or { bad: true } when it is one without a usable code
function llParse(raw) {
  if (typeof raw !== 'string' || raw.length > 300) return null;
  let u; try { u = new URL(raw); } catch (e) { return null; }
  if (!/^(opentick|web\+opentick):$/.test(u.protocol)) return null;
  const parts = ((u.hostname || '') + '/' + (u.pathname || '')).split('/').filter(Boolean).map(x => { try { return decodeURIComponent(x); } catch (e) { return x; } });
  const head = String(parts[0] || '').toLowerCase();
  if (head === 'library' && String(parts[1] || '').toLowerCase() === 'pair' && parts.length === 2) { // opentick://library/pair?code=ABCD-EFGH&site=https%3A%2F%2F… : the library website asks to link this device (libaccount.js shows who asked, and asks)
    const code = typeof pkCode === 'function' ? pkCode(u.searchParams.get('code') || '') : '', site = typeof pkstUrlOk === 'function' ? pkstUrlOk(u.searchParams.get('site') || '') : '';
    return code && site ? { pair: { code, site } } : { bad: true, pair: true };
  }
  if (head !== 'pack') return null;
  const code = parts.length === 2 && typeof pkCode === 'function' ? pkCode(parts[1]) : '';
  return code ? { code } : { bad: true };
}
let llLast = { code: '', at: 0 };
// true when the link was ours (handled here, whatever came of it), so the Bridge does not see it
function llHandleUrl(raw) {
  const r = llParse(raw); if (!r) return false;
  if (typeof WIDGET !== 'undefined' && WIDGET) return true;
  if (r.bad) { if (typeof toast === 'function') toast(r.pair ? 'That link does not hold a valid sign-in code' : 'That link does not hold a valid pack code'); return true; }
  if (r.pair) { // only OFFERS to link: nothing happens until the person has read who asked and pressed the button
    if (llLast.code === r.pair.code && Date.now() - llLast.at < 4000) return true; llLast = { code: r.pair.code, at: Date.now() };
    const go = n => { if (typeof Vault !== 'undefined' && Vault.locked && n < 60) setTimeout(() => go(n + 1), 1500); else if (typeof lacctOffer === 'function') lacctOffer(r.pair); };
    go(0); return true;
  }
  if (llLast.code === r.code && Date.now() - llLast.at < 4000) return true; // the same link arriving twice (the shell's event and its queue)
  llLast = { code: r.code, at: Date.now() };
  const go = n => { if (typeof Vault !== 'undefined' && Vault.locked && n < 60) setTimeout(() => go(n + 1), 1500); else packCodeOpen(r.code); }; // wait for the unlock, for a minute and a half at most
  go(0); return true;
}
// the switch (shown where it can matter: the desktop app on Windows and Linux)
const llSwitchShown = () => typeof desktopApp === 'function' && desktopApp() && !/Mac/i.test((typeof navigator !== 'undefined' && (navigator.platform || navigator.userAgent)) || '');
function llSettingsHtml() {
  if (!llSwitchShown()) return '';
  return `<label class="chkl"><input type="checkbox" data-ll="open"${llCfg().open ? ' checked' : ''}> Open library links in this app</label><p class="hint">Lets the library website’s <b>Open with app</b> button start OpenTick on this computer. A link only opens “Add a pack by code” with the code filled in; nothing is added until you look the pack over and confirm. (Integrations also turn this on.) Stays on this device.</p>`;
}
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  document.addEventListener('change', e => { const t = e && e.target; if (t && t.dataset && t.dataset.ll === 'open') llSet(!!t.checked); });
}
