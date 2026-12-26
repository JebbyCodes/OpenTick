/* Diagnostics report (0.12.0).

   ONE builder for everything that shows or copies "diagnostics": Settings → About, Settings → Diagnostic log, and the head of an exported log. It is meant to be pasted into a
   public GitHub issue, so what it leaves out matters as much as what it holds:

   • Always left out: tasks, notes and any other text a person wrote; names, e-mail addresses, accounts, user names; passphrases, tokens, keys, codes; server addresses and
     folder or file paths; device serial numbers and other hardware IDs; the advertising or install ID; the exact time zone name and location; the contents of the log's quoted text.
   • Held by default (technical, shared by every device of that kind): version, build, platform, OS and WebView/browser version, device model and CPU architecture, screen,
     language tag, UTC offset, storage totals, which features this device supports and why not, counts of things (not what they say), the kind of sync/backup in use and how
     the last run ended, which integrations are connected (yes/no), the last few problem lines of the diagnostic log (already redacted by the log).
   • "Show identifiers" (off, and the person is warned): also the full user-agent text, the time zone name, the language list, the host name (never the path or login) of the
     sync and backup servers, and the text of the last backup error. Even then every free-text value goes through the log's own scrubber (tokens, e-mail addresses, home folders).

   A report is generated when asked for, never stored, never sent: the person copies or saves it. Its shape is versioned (DIAG_SCHEMA) so an issue can say which one it is.
   Rows are [key, label, value]; the text and the JSON forms are made from the same rows. A section that cannot be read says so instead of failing the whole report. */
const DIAG_SCHEMA = 1;
const DIAG_API = { 26: '8.0', 27: '8.1', 28: '9', 29: '10', 30: '11', 31: '12', 32: '12L', 33: '13', 34: '14', 35: '15', 36: '16' };

const diagMb = b => (b == null || !isFinite(b) ? '?' : b < 1024 ? Math.round(b) + ' B' : b < 1048576 ? Math.round(b / 1024) + ' KB' : b < 1073741824 ? (b / 1048576).toFixed(b < 10485760 ? 1 : 0) + ' MB' : (b / 1073741824).toFixed(1) + ' GB');
const diagAge = t => { if (!t) return 'never'; const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 90 ? m + ' min ago' : m < 2880 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' days ago'; };
const diagOff = () => { const o = -new Date().getTimezoneOffset(), a = Math.abs(o); return 'UTC' + (o < 0 ? '-' : '+') + String(Math.floor(a / 60)).padStart(2, '0') + ':' + String(a % 60).padStart(2, '0'); };
const diagHost = u => { try { return new URL(String(u)).host; } catch (e) { return ''; } };
// a value taken from free text (an error, the user agent): the log's scrubber removes tokens, e-mail addresses and home folders, and cuts it short
const diagTxt = (v, max = 200) => (typeof lgText === 'function' ? lgText(v, max) : String(v == null ? '' : v).slice(0, max)).replace(/\s*\n\s*/g, ' ');

/* what the user-agent text says (it is all a plain web page can know). A modern browser freezes parts of it, so the high-entropy hints and, in the apps, the shell fill the gaps. */
function diagParseUA(ua) {
  ua = String(ua || ''); const o = { os: 'unknown', osVersion: '', browser: 'unknown', engine: '', model: '', webview: false };
  let m;
  if ((m = /Android (\d+(?:\.\d+)*)/.exec(ua))) { o.os = 'Android'; o.osVersion = m[1]; const mm = /Android [\d.]+; ([^;)]+?)(?: Build\/[^;)]*)?[;)]/.exec(ua); if (mm && !/^(K|Mobile|wv)$/.test(mm[1].trim())) o.model = mm[1].trim(); }
  else if (/iPhone|iPad|iPod/.test(ua) && (m = /OS (\d+)[_.](\d+)(?:[_.](\d+))?/.exec(ua))) { o.os = /iPad/.test(ua) ? 'iPadOS' : 'iOS'; o.osVersion = m[1] + '.' + m[2] + (m[3] ? '.' + m[3] : ''); }
  else if ((m = /Windows NT (\d+\.\d+)/.exec(ua))) { o.os = 'Windows'; o.osVersion = m[1] === '10.0' ? '10 or 11' : m[1]; }
  else if ((m = /Mac OS X (\d+)[_.](\d+)(?:[_.](\d+))?/.exec(ua))) { o.os = 'macOS'; o.osVersion = m[1] + '.' + m[2] + (m[3] ? '.' + m[3] : ''); }
  else if (/CrOS/.test(ua)) o.os = 'ChromeOS'; else if (/Linux/.test(ua)) o.os = 'Linux';
  o.webview = /; wv\)|Version\/[\d.]+ Chrome\/[\d.]+ (?:Mobile )?Safari/.test(ua) && /Android/.test(ua);
  if ((m = /Edg(?:e|A|iOS)?\/(\d+)/.exec(ua))) { o.browser = 'Edge/WebView2'; o.engine = 'Chromium ' + m[1]; }
  else if ((m = /(?:Firefox|FxiOS)\/(\d+)/.exec(ua))) { o.browser = 'Firefox'; o.engine = 'Gecko ' + m[1]; }
  else if ((m = /(?:Chrome|CriOS)\/(\d+)/.exec(ua))) { o.browser = o.webview ? 'Android System WebView' : 'Chrome/Chromium'; o.engine = 'Chromium ' + m[1]; }
  else if ((m = /Version\/(\d+(?:\.\d+)?).*Safari/.exec(ua))) { o.browser = 'Safari/WebKit'; o.engine = 'WebKit ' + m[1]; }
  else if ((m = /AppleWebKit\/(\d+(?:\.\d+)*)/.exec(ua))) { o.browser = 'WebKit view'; o.engine = 'WebKit ' + m[1]; }
  return o;
}

async function diagHints() { // navigator.userAgentData: Chromium only, and only what is not personal
  const d = typeof navigator !== 'undefined' && navigator.userAgentData; if (!d) return null;
  const out = { mobile: !!d.mobile, platform: d.platform || '' };
  try { const h = await d.getHighEntropyValues(['platformVersion', 'model', 'architecture', 'bitness', 'fullVersionList']); out.platformVersion = h.platformVersion || ''; out.model = h.model || ''; out.arch = (h.architecture || '') + (h.bitness ? '-' + h.bitness : ''); out.full = (h.fullVersionList || []).filter(b => !/not.?a.?brand/i.test(b.brand)).map(b => b.brand + ' ' + b.version).slice(0, 3).join(', '); } catch (e) { /* refused: the low-entropy part stands */ }
  return out;
}
// the app's own shell (Rust): device facts a web page cannot read. Null in a browser and in an older shell. Read-only; see src-tauri/src/diag.rs for what it will and will not say.
async function diagNative() {
  const T = typeof TAURI === 'function' ? TAURI() : null; if (!T || !T.core || !T.core.invoke) return null;
  try { return await T.core.invoke('diag_native'); } catch (e) { return null; }
}
async function diagLogcat(lines) {
  const T = typeof TAURI === 'function' ? TAURI() : null; if (!T || !T.core || !T.core.invoke || !isAndroidApp()) return null;
  try { return String(await T.core.invoke('diag_logcat', { lines: lines || 300 })); } catch (e) { return null; }
}
const diagSafeInsets = () => { try { const d = document.createElement('div'); d.style.cssText = 'position:fixed;visibility:hidden;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)'; document.body.appendChild(d); const c = getComputedStyle(d), v = [c.paddingTop, c.paddingRight, c.paddingBottom, c.paddingLeft].map(x => Math.round(parseFloat(x) || 0)); d.remove(); return v.join('/'); } catch (e) { return '?'; } };
const diagMq = q => { try { return !!(window.matchMedia && window.matchMedia(q).matches); } catch (e) { return false; } };

// the log's last problems: area and message only, never the structured part (it has already been through the log's redaction, and this is a second pass)
async function diagProblems(n) {
  try {
    const all = typeof lgReadAll === 'function' ? await lgReadAll() : ''; const out = [];
    for (const l of String(all || '').slice(-300000).split('\n')) { const m = /^(\d{4}-\d\d-\d\dT[\d:.]+Z) (ERROR|WARN ) \[([\w.-]*)\] (.*)$/.exec(l); if (m) out.push(`${m[1].slice(0, 19)}Z ${m[2].trim()} [${m[3]}] ${diagTxt(m[4].replace(/ \{.*$/, ''), 160)}`); }
    return out.slice(-n);
  } catch (e) { return null; }
}

async function diagCollect(opts) {
  opts = opts || {}; const ids = !!opts.identifiers, sections = [];
  const sec = (id, title, fn) => { const rows = []; const add = (k, l, v) => { if (v !== undefined && v !== '') rows.push([k, l, v]); }; return Promise.resolve().then(() => fn(add)).catch(e => add('error', 'Could not be read', diagTxt(e && e.message || e, 80))).then(() => sections.push({ id, title, rows })); };
  const n = typeof navigator !== 'undefined' ? navigator : {}, ua = n.userAgent || '', p = diagParseUA(ua), hints = await diagHints(), nat = await diagNative(), T = typeof TAURI === 'function' ? TAURI() : null;
  const android = typeof isAndroidApp === 'function' && isAndroidApp(), s = (typeof S !== 'undefined' && S.settings) || {};

  await sec('app', 'OpenTick', add => {
    add('version', 'Version', typeof APP_VERSION === 'string' ? APP_VERSION : 'unknown'); add('built', 'Build date', OTMETA.built || '');
    add('commit', 'Commit', /^[0-9a-f]{7,40}$/.test(OTMETA.commit || '') ? OTMETA.commit : ''); add('channel', 'Channel', OTMETA.channel || '');
    add('runsAs', 'Runs as', typeof runsAs === 'function' ? runsAs() : '?'); if (android) add('versionCode', 'Android version code', versionCode(APP_VERSION));
    add('variant', 'Build variant', OTMETA.eink ? 'e-ink' : OTMETA.watch ? 'watch' : 'standard');
    add('reportSchema', 'Report format', DIAG_SCHEMA);
  });
  await sec('system', 'System', add => {
    let os = p.os, ver = p.osVersion, src = 'user agent';
    if (hints && hints.platformVersion) { if (/Windows/i.test(hints.platform)) { os = 'Windows'; ver = (parseInt(hints.platformVersion, 10) >= 13 ? '11' : '10') + ' (build ' + hints.platformVersion + ')'; src = 'browser hints'; } else if (/Android/i.test(hints.platform)) { ver = hints.platformVersion; src = 'browser hints'; } else if (/mac/i.test(hints.platform)) { ver = hints.platformVersion; src = 'browser hints'; } }
    if (nat && nat.osVersion) { ver = nat.osVersion + (nat.sdk ? ` (API ${nat.sdk})` : ''); src = 'app shell'; if (nat.os === 'linux' && nat.osName) os = nat.osName; }
    else if (os === 'Android' && ver) { const api = Object.keys(DIAG_API).find(k => DIAG_API[k] === ver.split('.')[0] || DIAG_API[k] === ver); if (api) ver += ` (API ${api})`; }
    add('os', 'Operating system', os); add('osVersion', 'OS version', ver ? ver + ' [' + src + ']' : 'not exposed by this browser');
    if (nat && nat.securityPatch) add('securityPatch', 'Security patch level', nat.securityPatch);
    add('arch', 'CPU architecture', (nat && (nat.abi || nat.arch)) || (hints && hints.arch) || '');
    if (nat && nat.cores) add('cores', 'CPU cores', nat.cores); else if (n.hardwareConcurrency) add('cores', 'CPU cores', n.hardwareConcurrency);
    if (n.deviceMemory) add('memory', 'Memory (rounded by the browser)', '≥ ' + n.deviceMemory + ' GB');
    add('browser', T ? 'Web view' : 'Browser', p.engine ? `${p.browser} (${hints && hints.full ? hints.full : p.engine})` : p.browser);
    if (nat && nat.desktop) add('desktop', 'Desktop environment', nat.desktop);
    if (ids) add('userAgent', 'User agent (full)', diagTxt(ua, 320));
  });
  await sec('device', 'Device', add => {
    const mfr = nat && nat.manufacturer, model = (nat && nat.model) || (hints && hints.model) || p.model;
    add('manufacturer', 'Manufacturer', mfr || ''); add('model', 'Model', model || (android ? 'not exposed (the web view hides it; the app shell may add it)' : ''));
    if (nat && nat.buildType) add('buildType', 'OS build type', nat.buildType);
    add('form', 'Form factor', (hints ? hints.mobile : /Mobi|Android|iPhone/.test(ua)) ? 'phone or tablet' : 'computer');
    add('touch', 'Touch points', n.maxTouchPoints || 0); add('pointer', 'Primary pointer', diagMq('(pointer: coarse)') ? 'touch' : diagMq('(pointer: fine)') ? 'mouse or pen' : 'unknown');
    add('hover', 'Hover', diagMq('(hover: hover)') ? 'yes' : 'no');
    add('online', 'Network', n.onLine === false ? 'offline' : 'online');
    add('haptics', 'Haptics', typeof tactileNative === 'function' && tactileNative() ? 'the app\u2019s own haptics' : typeof n.vibrate === 'function' ? 'web vibration' : 'none (a web page on a computer, iPhone or iPad cannot vibrate)');
    add('tactile', 'Tactile feedback setting', (s.a11y && s.a11y.tactile) ? 'on, ' + (typeof tactileLevel === 'function' ? tactileLevel() : '?') : 'off');
  });
  await sec('display', 'Display', add => {
    add('screen', 'Screen', typeof screen !== 'undefined' ? `${screen.width}×${screen.height} @${devicePixelRatio || 1}x` : '?'); add('window', 'Window', `${innerWidth}×${innerHeight}`);
    add('orientation', 'Orientation', (screen.orientation && screen.orientation.type) || (innerWidth > innerHeight ? 'landscape' : 'portrait')); add('safeAreas', 'Safe-area insets top/right/bottom/left', diagSafeInsets());
    add('dark', 'System dark mode', diagMq('(prefers-color-scheme: dark)') ? 'on' : 'off'); add('motion', 'Reduce motion', diagMq('(prefers-reduced-motion: reduce)') ? 'on' : 'off');
    add('contrast', 'Increased contrast', diagMq('(prefers-contrast: more)') ? 'on' : 'off'); add('layout', 'Layout', innerWidth <= 820 ? (innerWidth > innerHeight ? 'phone, landscape' : 'phone') : 'wide');
    add('interfaceSize', 'Interface size', zPct(s.ui && s.ui.scale) + '%'); add('theme', 'Theme', s.theme || 'default'); add('clock', 'Clock', s.clock && s.clock.h24 ? '24-hour' : '12-hour');
    const bg = typeof bgNorm === 'function' ? bgNorm(s.bg) : {}; add('background', 'Background effect', bg.on ? `${bg.style}/${bg.shape}, ${bg.intensity}%, ${bg.animate ? 'moving' : 'still'}` : 'off');
  });
  await sec('locale', 'Language and time', add => {
    add('language', 'Language', n.language || 'unknown'); add('utcOffset', 'Time zone', diagOff());
    if (ids) { add('languages', 'Languages (all)', (n.languages || []).slice(0, 6).join(', ')); try { add('timeZone', 'Time zone name', Intl.DateTimeFormat().resolvedOptions().timeZone); } catch (e) { /* none */ } }
  });
  await sec('storage', 'Storage', async add => {
    add('indexedDb', 'IndexedDB', typeof indexedDB !== 'undefined' ? 'available' : 'not available'); add('secureContext', 'Secure context', typeof isSecureContext !== 'undefined' && isSecureContext ? 'yes' : 'no');
    try { if (n.storage && n.storage.estimate) { const e = await n.storage.estimate(); add('quota', 'Space this app may use', diagMb(e.quota)); add('used', 'Space used', diagMb(e.usage)); } } catch (e) { /* not offered */ }
    try { if (n.storage && n.storage.persisted) add('persisted', 'Storage protected from clean-up', (await n.storage.persisted()) ? 'yes' : 'no'); } catch (e) { /* not offered */ }
    if (nat && nat.dataFree != null) { add('diskFree', 'Free space on the device', diagMb(nat.dataFree)); add('diskTotal', 'Total space on the device', diagMb(nat.dataTotal)); }
    try { add('dataSize', 'Size of your data (JSON)', diagMb(JSON.stringify(S).length)); } catch (e) { /* too big to measure */ }
    const e2 = vaultScope('local'); add('encLocal', 'Data on this device is encrypted', e2 ? 'yes' : 'no'); add('vaultLocked', 'Vault locked now', Vault.locked ? 'yes' : 'no');
  });
  await sec('features', 'What this device can do', add => {
    const yes = (k, l, ok, why) => add(k, l, ok ? 'yes' : 'no' + (why ? ' — ' + why : ''));
    yes('webCrypto', 'Web Crypto (encryption)', !!(typeof crypto !== 'undefined' && crypto.subtle), 'sync encryption and backups cannot work without it');
    yes('fsAccess', 'Pick a folder from a web page', typeof window.showDirectoryPicker === 'function', T ? 'the app uses its own file access instead' : 'only Chromium browsers have it');
    yes('opfs', 'Private app file store (OPFS)', !!(n.storage && n.storage.getDirectory), 'older browser');
    yes('clipboard', 'Copy to clipboard', !!(n.clipboard && n.clipboard.writeText), 'blocked or not offered here');
    yes('share', 'System share sheet', typeof n.share === 'function', 'not offered here');
    yes('serviceWorker', 'Offline (service worker)', !!(n.serviceWorker), T ? 'not used inside the app' : 'not available in this context');
    yes('wakeLock', 'Keep screen on', !!(n.wakeLock));
    add('notifications', 'Notification permission', typeof Notification !== 'undefined' ? Notification.permission : 'not offered');
    if (T) { for (const k of ['fs', 'dialog', 'notification', 'http', 'opener', 'path']) add('tauri_' + k, 'App shell: ' + k, T[k] ? 'available' : 'missing'); add('tauriInvoke', 'App shell: commands', T.core && T.core.invoke ? 'available' : 'missing'); add('diagShell', 'App shell: device facts', nat ? 'available' : 'not available (older shell)'); }
    if (android) add('logcat', 'Log mirrored to Android logcat', (typeof lgCfg === 'function' && lgCfg().logcat) ? 'on' : 'off');
  });
  await sec('data', 'Your data (counts only)', add => {
    const c = dataCounts(); for (const k of ['tasks', 'lists', 'projects', 'notes', 'habits', 'templates', 'countdowns', 'boards', 'contacts', 'slots', 'files']) if (c[k]) add(k, k[0].toUpperCase() + k.slice(1), c[k]);
    add('drawings', 'Drawings', (S.drawings || []).length); add('packs', 'Installed packs', (S.packs || []).length);
    add('permissionScope', 'Permissions follow', (typeof pkpScope === 'function' ? pkpScope() : 'device') === 'sync' ? 'all devices (synced)' : 'this device only');
    if (typeof pkpWaiting === 'function') add('permissionsWaiting', 'Pack permissions waiting for an OK here', pkpWaiting().length);
  });
  await sec('sync', 'Sync', add => {
    const c = Sync.cfg, kind = c.provider || 'off'; add('provider', 'Sync service type', kind); if (!c.provider) return;
    add('state', 'State', Sync.state); add('auto', 'Automatic', c.auto ? 'on' : 'off'); add('last', 'Last successful sync', diagAge(c.last)); add('encrypted', 'Encrypted before upload', vaultScope('sync') ? 'yes' : 'no');
    if (Sync.state === 'error' && Sync.msg) add('problem', 'Last problem', ids ? diagTxt(Sync.msg, 160) : diagTxt(Sync.msg, 160).replace(/https?:\/\/\S+/g, '[server]'));
    if (ids) { const h = c.provider === 'webdav' ? diagHost(c.webdav && c.webdav.url) : c.provider === 's3' ? diagHost(c.s3 && c.s3.endpoint) : c.provider === 'git' ? diagHost(c.git && c.git.base) : ''; add('host', 'Server host', h); }
  });
  await sec('backup', 'Backups', add => {
    const b = typeof bkCfg === 'function' ? bkCfg() : {}; add('on', 'Automatic backups', b.on ? 'on' : 'off'); add('dest', 'Destination type', b.dest || 'none'); if (!b.on && b.dest === 'none') return;
    add('every', 'How often', b.freq || ''); add('last', 'Last successful backup', diagAge(b.last)); add('encrypted', 'Backups are encrypted', b.sealed ? 'yes' : 'no'); add('lastSize', 'Size of the last backup', b.size ? diagMb(b.size) : '');
    if (b.errKind) add('errorKind', 'Last problem (kind)', b.errKind); if (b.fails) add('fails', 'Failed runs in a row', b.fails); if (ids && b.err) add('error', 'Last problem (text)', diagTxt(b.err, 160));
    if (typeof backupSupport === 'function') { const sp = backupSupport(); add('supported', 'Folder backups here', sp.ok ? 'supported' : 'not supported — ' + (sp.why || '')); }
    if (typeof bpDiag === 'function') for (const r of bpDiag(ids)) rowsPush(add, r);
  });
  await sec('integrations', 'Integrations (connected: yes/no)', add => {
    for (const id of ['gdrive', 'onedrive', 'dropbox']) add('cloud_' + id, 'Cloud account: ' + id, (typeof CL !== 'undefined' && CL.tok && CL.tok[id]) ? 'connected' : 'not connected');
    add('bridge', 'OpenTick Bridge', typeof brOn === 'function' && brOn() ? 'on' : 'off');
    if (typeof nfDiag === 'function') for (const r of nfDiag(ids)) rowsPush(add, r);
    if (typeof icDiag === 'function') for (const r of icDiag(ids)) rowsPush(add, r);
  });
  await sec('log', 'Diagnostic log', async add => {
    const c = lgCfg(); add('level', 'Detail level', c.level); add('size', 'Largest size', c.mb + ' MB');
    const pr = await diagProblems(8); if (pr === null) add('problems', 'Recent problems', 'the log could not be read'); else if (!pr.length) add('problems', 'Recent problems', 'none recorded'); else pr.forEach((l, i) => add('problem' + (i + 1), 'Problem ' + (i + 1), l));
  });
  return { schema: DIAG_SCHEMA, generated: new Date().toISOString().slice(0, 19) + 'Z', identifiers: ids, sections };
}
const rowsPush = (add, r) => add(r[0], r[1], r[2]);

function diagText(rep) {
  const out = [`OpenTick diagnostics · report format ${rep.schema} · ${rep.generated}`, rep.identifiers ? 'Identifiers: SHOWN (check before posting this in public)' : 'Identifiers: hidden (no names, accounts, servers, paths, serial numbers or content)', ''];
  for (const s of rep.sections) { out.push(`[${s.title}]`); for (const [, l, v] of s.rows) out.push(`${l}: ${v}`); out.push(''); }
  return out.join('\n').replace(/\n+$/, '\n');
}
function diagJson(rep) {
  const o = { schema: rep.schema, generated: rep.generated, identifiers: rep.identifiers };
  for (const s of rep.sections) { o[s.id] = {}; for (const [k, , v] of s.rows) o[s.id][k] = v; }
  return JSON.stringify(o, null, 2);
}
const diagGithub = rep => '<details><summary>OpenTick diagnostics</summary>\n\n```\n' + diagText(rep) + '```\n\n</details>\n';

/* ---------- the person's side: one block used by About and by the Log screen ---------- */
const DIAG_UI = { ids: false };
function diagPanelHtml() {
  return `<div class="diag" id="diag-p"><pre class="about-d" id="diag-pre" tabindex="0" aria-live="polite">Reading this device…</pre>
<label class="chkl diag-id"><input type="checkbox" id="diag-ids"${DIAG_UI.ids ? ' checked' : ''}> Show identifiers</label>
<p class="hint diag-w" id="diag-w">Off: the report has no names, accounts, servers, folder paths, serial numbers or content, so it is safe to paste into a public GitHub issue. On: it also adds the full user-agent text, the time-zone name, the language list, the host name of your sync and backup servers and the text of the last backup error. Check it before you post it.</p>
<div class="mact" style="justify-content:flex-start;flex-wrap:wrap"><button data-m="diag-copy">${ic('copy', 15)} Copy report</button><button data-m="diag-gh">${ic('copy', 15)} Copy for GitHub</button><button data-m="diag-save-txt">${ic('download', 15)} Save .txt</button><button data-m="diag-save-json">${ic('download', 15)} Save .json</button></div></div>`;
}
async function diagPanelFill(m) {
  const pre = $('#diag-pre', m); if (!pre) return; const seq = (diagPanelFill.n = (diagPanelFill.n || 0) + 1);
  const rep = await diagCollect({ identifiers: DIAG_UI.ids }); if (seq !== diagPanelFill.n) return; diagPanelFill.rep = rep; pre.textContent = diagText(rep);
  const w = $('#diag-w', m); if (w) w.classList.toggle('on', DIAG_UI.ids);
}
// returns true when the click belonged to the diagnostics block
function diagPanelAct(a, m) {
  if (a === 'diag-copy' || a === 'diag-gh') {
    (async () => { const rep = diagPanelFill.rep || await diagCollect({ identifiers: DIAG_UI.ids }), txt = a === 'diag-gh' ? diagGithub(rep) : diagText(rep);
      try { await navigator.clipboard.writeText(txt); toast(a === 'diag-gh' ? 'Copied: paste it into the issue' : 'Diagnostics copied'); }
      catch (err) { const d = $('#diag-pre', m); if (d) { const r = document.createRange(); r.selectNodeContents(d); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); } toast('Copy is blocked here: the text is selected, press Ctrl+C or long-press → Copy'); } })();
    return true;
  }
  if (a === 'diag-save-txt' || a === 'diag-save-json') {
    (async () => { const rep = diagPanelFill.rep || await diagCollect({ identifiers: DIAG_UI.ids }), day = new Date().toISOString().slice(0, 10), json = a === 'diag-save-json';
      await saveBlob(`opentick-diagnostics-${day}.${json ? 'json' : 'txt'}`, new Blob([json ? diagJson(rep) : diagText(rep)], { type: json ? 'application/json' : 'text/plain' })); })().catch(e => toast('Could not save: ' + diagTxt(e && e.message || e, 80)));
    return true;
  }
  return false;
}
function diagPanelBind(m) {
  const c = $('#diag-ids', m); if (c && !c.__bound) { c.__bound = true; c.addEventListener('change', () => { DIAG_UI.ids = c.checked; diagPanelFill(m); }); }
  diagPanelFill(m);
}
