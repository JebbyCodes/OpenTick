/* Where the logins of the services you connect are kept (0.12.0).
   A password, token or key that OpenTick needs to talk to a server for you (WebDAV, S3, Git, Google Drive, a notifier, a calendar) is a secret. Where it is kept depends on what
   the device can do, and Diagnostics says which of these is in use:
   • 'os'     the operating system's own secure store (macOS and iOS Keychain, Windows Credential Manager, Linux Secret Service), reached by src-tauri/src/secret.rs. OpenTick's own
              storage then holds only a marker, never the secret. Used by the desktop apps and iOS.
   • 'local'  everywhere else (the web app; Android, whose Keystore needs a Kotlin plugin that this build does not have): this device's storage, as before, and sealed with the
              device passphrase when the person turned device encryption on.
   Device encryption (a passphrase) always wins where it is on: those entries stay sealed with it, exactly as they were.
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
const secretWhere = () => (SECRET.mode === 'os' ? 'the operating system’s secure store' : SECRET.mode === 'local' ? 'this device’s storage' + (typeof vaultLocalOn === 'function' && vaultLocalOn() ? ', sealed with your device passphrase' : ' (not in an operating-system store: this version has none for this device)') : 'not looked at yet');
async function secretGet(name) { if (!SECRET_NAME.test(name) || !secretOs()) return null; try { const v = await secretCall('secret_get', { name }); return typeof v === 'string' ? v : null; } catch (e) { return null; } }
// true when the value is now in the OS store and reads back identical
async function secretPut(name, text) { if (!SECRET_NAME.test(name) || !secretOs() || typeof text !== 'string') return false; try { await secretCall('secret_set', { name, value: text }); return (await secretCall('secret_get', { name })) === text; } catch (e) { return false; } }
async function secretDrop(name) { if (!SECRET_NAME.test(name) || !secretOs()) return false; try { await secretCall('secret_delete', { name }); return true; } catch (e) { return false; } }
// a credential of the NEW features (backup servers, the notifier, calendars): { get, put, drop } by name. Where there is no OS store it is kept in this device's storage under opentick.cred.<id>, sealed when device encryption is on.
const CRED_LS = 'opentick.cred.';
async function credGet(id) {
  const n = 'opentick.cred.' + id; await secretInit();
  if (secretOs()) { const v = await secretGet(n); if (v != null) { try { return JSON.parse(v); } catch (e) { return null; } } }
  try { const raw = localStorage.getItem(CRED_LS + id); if (!raw) return null; const o = JSON.parse(raw); if (o && o.plain) return o.plain; if (o && o.os) return null; return JSON.parse(await vOpen(o, 'cred')); } catch (e) { return null; }
}
async function credPut(id, obj) {
  const n = 'opentick.cred.' + id; await secretInit(); const body = JSON.stringify(obj);
  if (!(typeof vaultLocalOn === 'function' && vaultLocalOn()) && await secretPut(n, body)) { try { localStorage.setItem(CRED_LS + id, '{"os":1}'); } catch (e) { /* the store has it */ } return 'os'; }
  try { localStorage.setItem(CRED_LS + id, JSON.stringify(typeof vaultLocalOn === 'function' && vaultLocalOn() ? await vSeal(body, 'cred') : { plain: obj })); } catch (e) { throw new Error('This device could not store the login (is its storage full?).'); } return 'local';
}
async function credDrop(id) { await secretInit(); await secretDrop('opentick.cred.' + id); try { localStorage.removeItem(CRED_LS + id); } catch (e) { /* nothing */ } }
