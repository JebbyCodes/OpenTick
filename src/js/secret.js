/* Where the logins of the services you connect are kept (0.12.0).
   A password, token or key that OpenTick needs to talk to a server for you (WebDAV, S3, Git, Google Drive, a notifier, a calendar) is a secret. None of them is kept as
   readable text in OpenTick's own storage. Which protection is used depends on the device and its settings, in this order (loginSeal below):
   • the device passphrase, when device encryption is on: the entry is sealed with it.
   • 'os'     the operating system's own secure store (macOS and iOS Keychain, Windows Credential Manager, Linux Secret Service), reached by src-tauri/src/secret.rs. OpenTick's own
              storage then holds only a marker, never the secret. Used by the desktop apps and iOS.
   • 'local'  everywhere else (the web app; Android, whose Keystore needs a Kotlin plugin that this build does not have): this device's storage, sealed with a key made on this
              device (devSeal below).
   The one exception: a browser that offers no encryption at all (a page opened over plain http from another machine, or one that will not keep a database). There the logins of
   sync, backup servers, the notifier and calendar addresses are kept as before, so that they still work, and Settings says so. (Cloud sign-ins are never kept readable.)
   A secret is moved into the OS store only after it was written there AND read back identical, and only then removed from OpenTick's own storage; if the store does not answer,
   nothing is removed. A secret never goes through sync, a backup file, the log or a diagnostics report. */
const SECRET = { mode: '', p: null };
const SECRET_NAME = /^opentick\.[A-Za-z0-9._:-]{1,70}$/;
const secretCall = async (cmd, args) => { const T = typeof TAURI === 'function' ? TAURI() : null; if (!T || !T.core || !T.core.invoke) throw new Error('no store'); return T.core.invoke(cmd, args); };
// one look at what this device has (the answer is kept for the whole run)
function secretInit() {
  if (!SECRET.p) SECRET.p = (async () => { try { SECRET.mode = (await secretCall('secret_probe')) === 'os' ? 'os' : 'local'; } catch (e) { SECRET.mode = 'local'; } return SECRET.mode; })();
  return SECRET.p;
}
const secretOs = () => SECRET.mode === 'os';
const loginSealable = () => typeof crypto !== 'undefined' && !!crypto.subtle && typeof indexedDB !== 'undefined';
const secretWhere = () => {
  if (typeof vaultLocalOn === 'function' && vaultLocalOn()) return 'this device’s storage, sealed with your device passphrase';
  if (SECRET.mode === 'os') return 'the operating system’s secure store';
  if (SECRET.mode !== 'local') return 'not looked at yet';
  return 'this device’s storage' + (loginSealable() ? ', encrypted with a key kept on this device' : ' (readable: this browser offers no encryption here, which it would over https)');
};
async function secretGet(name) { if (!SECRET_NAME.test(name) || !secretOs()) return null; try { const v = await secretCall('secret_get', { name }); return typeof v === 'string' ? v : null; } catch (e) { return null; } }
// true when the value is now in the OS store and reads back identical
async function secretPut(name, text) { if (!SECRET_NAME.test(name) || !secretOs() || typeof text !== 'string') return false; try { await secretCall('secret_set', { name, value: text }); return (await secretCall('secret_get', { name })) === text; } catch (e) { return false; } }
async function secretDrop(name) { if (!SECRET_NAME.test(name) || !secretOs()) return false; try { await secretCall('secret_delete', { name }); return true; } catch (e) { return false; } }
/* ---------- a key of this device's own, for a sign-in that has to stay in OpenTick's storage ----------
   Where there is no OS store and no device passphrase, the stored entry is still not readable text: it is sealed (AES-256-GCM) with a key made on this device and kept in
   IndexedDB as a NON-EXTRACTABLE CryptoKey. That protects the entry when it is read on its own (a copy of localStorage, a look in the browser's storage panel). It does NOT
   protect against code running inside OpenTick, or against someone who has the whole browser profile: only the device passphrase does that. */
const DEV_KEY = 'device-login-key';
const devKeyRead = async () => (await idb('readonly', s => s.get(DEV_KEY))) || null;
async function devKey() { // the key, made the first time it is needed
  let k = await devKeyRead(); if (k) return k;
  const fresh = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  try { await idb('readwrite', s => s.add(fresh, DEV_KEY)); } catch (e) { /* another window made one first: that one is used */ }
  k = await devKeyRead(); if (!k) throw new Error('This device cannot keep a key'); return k;
}
const devAad = purpose => vEnc('opentick|device1|' + purpose);
async function devSeal(text, purpose) {
  const key = await devKey(), iv = vRand(12), ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: devAad(purpose) }, key, vEnc(text)));
  return { dev: 1, iv: v64(iv), ct: v64(ct) };
}
// null: nothing on this device can ever read the entry (the key is gone, or it is another device's). Throws: the key could not be looked at just now.
async function devOpen(env, purpose) {
  const key = await devKeyRead(); if (!key) return null;
  try { return vDec(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u64(env.iv), additionalData: devAad(purpose) }, key, u64(env.ct))); } catch (e) { return null; }
}
/* ---------- one rule for every saved login ----------
   loginSeal returns what OpenTick's own storage may hold for it: sealed with the passphrase, else a marker saying the OS store has it, else sealed with this device's key.
   '' means nothing here can ever protect it (see the exception at the top of this file). null means it could not be protected just now (the key database did not answer):
   the caller keeps what is stored already and writes nothing readable. */
async function loginSeal(osName, text, purpose) {
  if (typeof vaultLocalOn === 'function' && vaultLocalOn()) return JSON.stringify(await vSeal(text, 'cred'));
  await secretInit();
  if (await secretPut(osName, text)) return '{"os":1}';
  if (!loginSealable()) return '';
  try { return JSON.stringify(await devSeal(text, purpose)); } catch (e) { return null; }
}
// the text of a stored entry (parsed). null: nothing here can ever read it (its key is gone). Throws: it cannot be read just now, so nothing may overwrite it.
async function loginOpen(osName, entry, purpose) {
  if (entry.os) { await secretInit(); const v = await secretGet(osName); if (v == null) throw new Error('The secure store does not answer'); return v; }
  if (entry.dev) return devOpen(entry, purpose);
  return vOpen(entry, 'cred');
}
// a credential of the NEW features (backup servers, the notifier, calendars): { get, put, drop } by name, kept under opentick.cred.<id> by the rule above.
const CRED_LS = 'opentick.cred.';
let credBusy = Promise.resolve();
const credQueue = fn => { const r = credBusy.then(fn); credBusy = r.catch(() => {}); return r; }; // one writer at a time, so sealing an old entry can never bring back a replaced login
const credReadable = obj => JSON.stringify({ plain: obj }); // only where nothing can protect it (also the form 0.12.0 wrote, which credReseal replaces)
async function credGet(id) {
  const n = CRED_LS + id; await secretInit(); await credBusy;
  try {
    const raw = localStorage.getItem(n), o = raw ? JSON.parse(raw) : { os: 1 }; // (no entry of our own: the OS store may still have it)
    if (o.plain) return o.plain;
    if (o.os && !secretOs()) return null;
    const t = await loginOpen(n, o, 'login:' + id); return t == null ? null : JSON.parse(t);
  } catch (e) { return null; }
}
async function credPut(id, obj) {
  const n = CRED_LS + id; await secretInit();
  return credQueue(async () => {
    try {
      const sealed = await loginSeal(n, JSON.stringify(obj), 'login:' + id);
      if (sealed === '{"os":1}') { try { localStorage.setItem(n, sealed); } catch (e) { /* the store has it */ } return 'os'; }
      if (sealed === null) { if (typeof toast === 'function') toast('The login could not be stored safely just now, so it is kept only until OpenTick is closed.'); return ''; } // what was stored before stays
      localStorage.setItem(n, sealed || credReadable(obj)); await secretDrop(n); return 'local';
    } catch (e) { throw new Error('This device could not store the login (is its storage full?).'); }
  });
}
async function credDrop(id) { const n = CRED_LS + id; await secretInit(); return credQueue(async () => { await secretDrop(n); try { localStorage.removeItem(n); } catch (e) { /* nothing */ } }); }
const credIds = () => { const out = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(CRED_LS)) out.push(k.slice(CRED_LS.length)); } } catch (e) { /* none */ } return out; };
// every saved login is brought into the form today's settings ask for: at start (what 0.12.0 and earlier left readable) and when device encryption is turned on, off or re-keyed
async function credReseal() {
  await secretInit();
  for (const id of credIds()) await credQueue(async () => {
    const n = CRED_LS + id;
    try {
      if (typeof Vault !== 'undefined' && Vault.cfg && Vault.cfg.scopes.local && !Vault.key) return; // locked: the next unlock does it
      const raw = localStorage.getItem(n); if (!raw) return;
      const o = JSON.parse(raw), vault = typeof vaultLocalOn === 'function' && vaultLocalOn();
      if (vault ? o.vid === Vault.cfg.id : (o.os || (o.dev && !secretOs()))) return; // already as it should be
      const text = o.plain ? JSON.stringify(o.plain) : await loginOpen(n, o, 'login:' + id); if (text == null) return;
      let next = await loginSeal(n, text, 'login:' + id);
      if (!next) { if (!o.vid) return; next = credReadable(JSON.parse(await vOpen(o, 'cred'))); } // (encryption is being turned off where nothing else can protect it)
      if (localStorage.getItem(n) !== raw) return; // another window saved or removed it meanwhile
      localStorage.setItem(n, next); if (next !== '{"os":1}') await secretDrop(n);
    } catch (e) { /* this one stays as it was */ }
  });
}
const credWipeAll = async () => { for (const id of credIds()) await credDrop(id); };
