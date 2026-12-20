/* OpenTick histx: History also records what changed in Settings, and what was imported or installed (packs, themes, sections, data).
   Settings: after every save the settings are compared with how they were; a change to one of the options the person sets (not to where a panel
   was dragged or what was scrolled) becomes one line: "Sound: volume 70 → 40". Changes made within a minute to the same group fold into one
   line, so dragging a slider is one entry. Anything that looks like a secret (token, password, key) is noted as "changed" without its value.
   Imports and installs call histNote() where they happen (packs.js, themes.js, import.js, data.js); this file only adds the filter names, the
   icons, the settings comparison and the page each line opens.
   Everything here is read by flush() through function declarations only (flush can run while the app is still loading). */
var HX_READY = false, HX_PREV = null;
function hxGroups() { // top-level setting -> [label, Settings page]
  return {
    theme: ['Theme', 'appearance'], customThemes: ['Custom themes', 'appearance'], themeOpts: ['Theme options', 'appearance'], look: ['Fonts & text', 'appearance'], iconSet: ['Icon set', 'appearance'], bg: ['Background', 'appearance'], eink: ['E-ink mode', 'appearance'],
    banners: ['Banners', 'general'], secLook: ['Section names, icons & colours', 'appearance'], layout: ['Layout', 'appearance'], glass: ['Glass effects', 'appearance'],
    weekStart: ['Week starts on', 'general'], dateFmt: ['Date style', 'general'], clock: ['Clock & time format', 'general'], tz: ['Time zone', 'general'], tt: ['Planner hours', 'general'], tips: ['Tips', 'general'],
    tasks: ['Task defaults', 'input'], qb: ['Quick buttons', 'input'], kw: ['Keywords', 'input'], cf: ['Custom fields', 'input'], draw: ['Drawing', 'notes'], notes: ['Notes', 'notes'],
    quiet: ['Quiet hours', 'notifications'], digest: ['Daily digest', 'notifications'], sound: ['Sound', 'sound'], pomo: ['Focus timer', 'sound'], a11y: ['Accessibility', 'access'], keys: ['Keyboard shortcuts', 'keys'],
    backup: ['Automatic backups', 'backups'], upd: ['Updates', 'about'], pkUpd: ['Pack updates', 'sections'], svc: ['Background service', 'about'], bridge: ['Connected apps', 'widgets'], history: ['History', 'integrity'], watch: ['Watch face', 'widgets'], cd: ['Countdowns', 'general'], ct: ['Contacts', 'general'],
  };
}
const hxUiPaths = () => ({ 'ui.hidePages': 'Hidden views', 'ui.pins': 'Pinned views', 'ui.navOrder': 'Order of sections', 'ui.density': 'Density', 'ui.autoDetail': 'Task panel opens by itself' });
const hxSecret = p => /(token|secret|password|passphrase|credential|apikey|api_key|auth)/i.test(p);
function hxFlat(s) { // { 'group.sub': value }, two levels deep (deeper values are kept whole)
  const out = {}, G = hxGroups(), U2 = hxUiPaths();
  for (const k of Object.keys(s || {})) {
    const v = s[k];
    if (k === 'ui') { for (const p of Object.keys(U2)) { const sub = p.slice(3); if (v && sub in v) out[p] = v[sub]; } continue; }
    if (!G[k]) continue;
    if (v && typeof v === 'object' && !Array.isArray(v)) { for (const sub of Object.keys(v)) out[k + '.' + sub] = v[sub]; }
    else out[k] = v;
  }
  return out;
}
const hxHuman = t => String(t).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase();
// what a History line may keep of a value: short, never a secret, never a whole object
function hxKeep(path, v) {
  if (hxSecret(path)) return '•••';
  if (path === 'customThemes') return (Array.isArray(v) ? v : []).map(x => String((x && x.name) || '').slice(0, 60));
  if (Array.isArray(v)) return v.slice(0, 30).map(x => (x && typeof x === 'object' ? JSON.stringify(x) : String(x)).slice(0, 60));
  if (v && typeof v === 'object') return JSON.stringify(v).slice(0, 120);
  return typeof v === 'string' ? v.slice(0, 120) : v;
}
function hxVal(path, v) {
  if (hxSecret(path)) return '•••';
  if (path === 'clock.h24') return v ? '24-hour' : '12-hour';
  if (v === true) return 'on'; if (v === false) return 'off'; if (v === undefined) return 'default'; if (v === null || v === '') return 'none';
  if (path === 'theme') { const t = (typeof THEMES !== 'undefined' ? THEMES : []).find(x => x[0] === v) || (typeof customTheme === 'function' ? (customTheme(v) ? [v, customTheme(v).name] : null) : null); return t ? t[1] : String(v); }
  if (typeof v === 'number') return String(v);
  if (typeof v === 'string') return v.length > 40 ? v.slice(0, 39) + '…' : v;
  return null; // a list or an object: told by hxDelta
}
function hxDelta(path, a, b) {
  const label = hxUiPaths()[path] || (path === 'clock.h24' ? 'time format' : hxHuman(path.includes('.') ? path.slice(path.indexOf('.') + 1) : path));
  if (path === 'customThemes') { const A = (a || []).map(x => x && x.name), B = (b || []).map(x => x && x.name), add = B.filter(x => !A.includes(x)), rem = A.filter(x => !B.includes(x)); return [add.length && 'added ' + add.join(', '), rem.length && 'removed ' + rem.join(', ')].filter(Boolean).join('; ') || 'edited'; }
  if (Array.isArray(a) || Array.isArray(b)) { const A = (a || []).map(String), B = (b || []).map(String), add = B.filter(x => !A.includes(x)), rem = A.filter(x => !B.includes(x)); return label + ': ' + ([add.length && '+' + add.slice(0, 4).join(', +'), rem.length && '−' + rem.slice(0, 4).join(', −')].filter(Boolean).join(' ') || 'reordered'); }
  const x = hxVal(path, a), y = hxVal(path, b); if (x == null || y == null) return label + ' changed';
  return path.includes('.') || hxUiPaths()[path] ? `${label}: ${x} → ${y}` : `${x} → ${y}`;
}
// called by flush() after the records were stamped
function histSettings() {
  if (!HX_READY || typeof histOn !== 'function' || !S.settings) return;
  let cur; try { cur = hxFlat(S.settings); } catch (e) { return; }
  const prev = HX_PREV; HX_PREV = JSON.parse(JSON.stringify(cur)); if (!prev || !histOn()) return;
  const G = hxGroups(), groups = {};
  for (const p of new Set([...Object.keys(prev), ...Object.keys(cur)])) {
    if (JSON.stringify(prev[p]) === JSON.stringify(cur[p])) continue;
    const top = p === 'ui' || p.startsWith('ui.') ? 'ui' : p.split('.')[0]; (groups[top] ||= []).push(p);
  }
  const now = Date.now();
  for (const top of Object.keys(groups)) {
    const g = top === 'ui' ? ['Sidebar & sections', 'appearance'] : G[top]; if (!g) continue;
    const e = S.history.slice(-12).reverse().find(x => x.k === 'settings' && x.sg === top && now - x.t < 60000), f = e ? e.sf : {};
    for (const p of groups[top]) f[p] = f[p] ? [f[p][0], hxKeep(p, cur[p])] : [hxKeep(p, prev[p]), hxKeep(p, cur[p])];
    for (const p of Object.keys(f)) if (JSON.stringify(f[p][0]) === JSON.stringify(f[p][1])) delete f[p];
    const ps = Object.keys(f), d = ps.slice(0, 3).map(p => hxDelta(p, f[p][0], f[p][1])).join(' · ') + (ps.length > 3 ? ` · and ${ps.length - 3} more` : '');
    if (e) { if (!ps.length) S.history.splice(S.history.indexOf(e), 1); else { e.t = now; e.sf = f; e.d = d; } }
    else if (ps.length) { S.history.push({ t: now, k: 'settings', a: 'edit', id: 'tab:' + g[1], n: g[0], d, sg: top, sf: f }); if (S.history.length > HIST_MAX) S.history.splice(0, S.history.length - HIST_MAX); }
  }
}
// the page a settings line opens
function histOpenSettings(id) { const tab = String(id || '').replace(/^tab:/, ''); openSettings(SET_TABS.some(t => t[0] === tab) ? tab : 'general'); }
HX_READY = true;
