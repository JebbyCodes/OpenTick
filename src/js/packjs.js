/* OpenTick packjs: pack format 6 (0.11): PANELS. A pack can draw its own things inside the app: on the page of one of its own sections, or on top of (or under) any
   page of OpenTick, such as the Focus tab. A panel is one of two kinds:
     embed   a live part of the app, drawn BY OpenTick (packembed.js): the real Focus timer, a list of records, one value, a drawing, some words. No code.
     code    the pack's own html, css and javascript (this file), for anything an embed cannot say. The code runs here, and only here:
   HOW THE CODE IS KEPT IN A BOX. The page of the panel is an iframe with sandbox="allow-scripts" and nothing else, so it is a stranger to OpenTick (an opaque origin: no
   cookies, no storage of the app, no access to the page around it). Its Content-Security-Policy allows nothing from the network (no fetch, sockets, frames, forms, fonts or
   pictures except data), so even the code that runs there cannot send anything out. The pack's javascript does not even run in that page: it runs in a Worker made by the
   page (no screen, no links, no way to navigate), after the dangerous globals were taken away. It draws by sending html to the page; the page rebuilds it from an allow-list
   of tags and attributes (never a script, an event attribute, a link, a form, a style sheet or a picture from anywhere but "data:"), and tells the Worker what was clicked.
   It reads and writes the app only through ot.call(), which arrives here and is answered by pkApi(packId): the same permissions, the same ownership rules and the same
   record of what happened as for every other thing a pack does. A panel that changes something can only do so right after the person pressed or typed in it, and a deletion
   is asked about first. A panel with code does nothing until the person turns it on, for this device only, for exactly this code (a new version of the code asks again).
   In the pack file:  panels: [{ id, name, place: { section: '<key of one of its sections>' | page: 'home|tasks|notes|calendar|timetable|gantt|matrix|habits|focus|templates|
                                countdowns|zones|kanban|contacts|stats|history', at: 'top'|'bottom' }, height (the most a panel with code may grow to, 80 to 900),
                       embed: { type, … } (packembed.js)   or   html, css, js }]
   Everything that migrate() reaches while core.js is loading here is a function declaration with literals (no top-level const of this file). */
function pkjLimits() { return { panels: 6, html: 40000, css: 40000, js: 100000, minH: 80, maxH: 900, defH: 360 }; }
function pkjPages() { return ['home', 'tasks', 'notes', 'calendar', 'timetable', 'gantt', 'matrix', 'habits', 'focus', 'templates', 'countdowns', 'zones', 'kanban', 'contacts', 'stats', 'history']; }
function pkjTxt(v, n) { return String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n); }
// code keeps its line breaks (and tabs): only the control characters that mean nothing are taken out
function pkjSrc(v, n) { return typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u2028\u2029]/g, '').slice(0, n) : ''; }
// the CSS of a panel: the same clean-up as a theme's (nothing that loads, runs or binds), and no @font-face from anywhere but data: (themeClean does that)
function pkjCss(v) { const s = pkjSrc(v, 40000); if (!s.trim()) return ''; return (typeof themeClean === 'function' ? themeClean(s) : s.replace(/@import[^;]*;?|url\(/gi, '')).replace(/\/\*[\s\S]*?\*\//g, '').trim().slice(0, 40000); }
// one panel: raw -> clean or null. secs = the keys of the pack's own sections (null when they are not known: a stored panel was checked when it went in); say(text) collects what was left out.
function pkjOne(raw, secs, say, n) {
  const L = pkjLimits(); if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const name = pkjTxt(raw.name, 40), want = String(raw.id == null ? '' : raw.id).toLowerCase(), id = /^[a-z0-9-]{1,24}$/.test(want) ? want : 'panel-' + (n + 1);
  if (!name) { say('A panel without a name was left out.'); return null; }
  const pl = raw.place && typeof raw.place === 'object' && !Array.isArray(raw.place) ? raw.place : {}, at = pl.at === 'bottom' ? 'bottom' : 'top', place = { at };
  if (pl.page != null && pl.page !== '') { if (pkjPages().includes(pl.page)) place.page = pl.page; else { say(`The panel “${name}” asks to be on the page “${pkjTxt(pl.page, 20)}”, which is not a page of OpenTick, so it was left out.`); return null; } }
  else if (pl.section != null && pl.section !== '') { const k = String(pl.section); if (!/^[\w-]{1,24}$/.test(k) || (secs && !secs.includes(k))) { say(`The panel “${name}” asks to be in the section “${pkjTxt(k, 24)}”, which this pack does not have, so it was left out.`); return null; } place.section = k; }
  else if (secs && secs.length) place.section = secs[0];
  else { say(`The panel “${name}” does not say where it goes (place: { section } or { page }), so it was left out.`); return null; }
  const out = { id, name, place };
  if (raw.embed != null) {
    const e = typeof pkeClean === 'function' ? pkeClean(raw.embed, t => say(`The panel “${name}”: ${t}`)) : null; if (!e) { say(`The panel “${name}” has an embed OpenTick cannot use, so it was left out.`); return null; }
    if (raw.js != null || raw.html != null) say(`The panel “${name}” has both an embed and code; only the embed is used.`);
    out.embed = e; return out;
  }
  const html = pkjSrc(raw.html, L.html), js = pkjSrc(raw.js, L.js), css = pkjCss(raw.css);
  if (typeof raw.html === 'string' && raw.html.length > L.html) say(`The html of the panel “${name}” is longer than ${L.html / 1000} KB, so the end was cut off.`);
  if (typeof raw.js === 'string' && raw.js.length > L.js) { say(`The code of the panel “${name}” is longer than ${L.js / 1000} KB, so the panel was left out.`); return null; }
  if (!html.trim() && !js.trim()) { say(`The panel “${name}” has neither an embed nor html or code, so it was left out.`); return null; }
  const h = Math.round(+raw.height); out.height = Number.isFinite(h) ? Math.max(L.minH, Math.min(L.maxH, h)) : L.defH;
  if (html.trim()) out.html = html; if (css) out.css = css; if (js.trim()) out.js = js; return out;
}
function pkjClean(list, secs, say) {
  const L = pkjLimits(), out = [], seen = {}; const arr = Array.isArray(list) ? list : [];
  if (arr.length > L.panels) say(`Only the first ${L.panels} panels were read.`);
  for (const [i, raw] of arr.slice(0, L.panels).entries()) { const p = pkjOne(raw, secs, say, i); if (!p) continue; while (seen[p.id]) p.id = p.id.slice(0, 20) + '-' + (Object.keys(seen).length + 1); seen[p.id] = 1; out.push(p); }
  return out;
}
// a stored record's panels (silent: they were checked when they went in, and another device may have written something else)
function pkjKeep(list) { const l = pkjClean(list, null, () => {}); return l.length ? l : undefined; }
// is it a panel with code (not an embed)?
// does a (parsed) pack carry the code of a panel? (for the sentences that say what a pack can and cannot do)
function pkjHasCode(pack) { return !!(pack && Array.isArray(pack.panels) && pack.panels.some(p => pkjIsCode(p))); }
function pkjIsCode(p) { return !!p && !p.embed; }
// the version of a panel's code: a short fingerprint of what would run (a new version of the code has to be allowed again)
function pkjHash(p) { const s = [p.html || '', p.css || '', p.js || ''].join('\u0001'); let a = 0x811c9dc5, b = 0x1b873593; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619) >>> 0; b = Math.imul(b + c, 2246822519) >>> 0; b = (b ^ (b >>> 13)) >>> 0; } return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0'); }
// what the person allowed on THIS device: { 'packid/panelid': fingerprint }. Never synced: allowing code on one device says nothing about another.
function pkjRunNorm(v) { const o = {}; if (v && typeof v === 'object' && !Array.isArray(v)) for (const k of Object.keys(v).slice(0, 80)) if (/^[a-z0-9-]{1,40}\/[a-z0-9-]{1,24}$/.test(k) && typeof v[k] === 'string' && /^[0-9a-f]{16}$/.test(v[k])) o[k] = v[k]; return o; }
function pkjAllowed(packId, p) { const m = (typeof S !== 'undefined' && S.settings && S.settings.pnRun) || {}; return !!p && m[packId + '/' + p.id] === pkjHash(p); }
function pkjAllow(packId, p, on) { S.settings.pnRun = pkjRunNorm(S.settings.pnRun); if (on) S.settings.pnRun[packId + '/' + p.id] = pkjHash(p); else delete S.settings.pnRun[packId + '/' + p.id]; save(); }

pk6Register({
  id: 'panels',
  read(raw, pack, warn) {
    if (raw.panels == null) return; if (!Array.isArray(raw.panels)) { warn.push('“panels” has to be a list, so it was left out.'); return; }
    const l = pkjClean(raw.panels, pack.sections.map(s => s.key), t => warn.push(t)); if (l.length) pack.panels = l;
  },
  need: pack => !!(pack.panels && pack.panels.length),
  has: pack => !!(pack.panels && pack.panels.length),
});
// a pack that names one of the sections of secmore.js (Focus, Drawings, Tags …) is format 6 (sm6Uses is in secmore.js)
pk6Register({ id: 'sections6', need: sm6Uses, has: () => false });
// "3 panels (1 runs its own code)" for the pack's page
// what an update does to the pack's panels (shown in the update screen): new, changed (a panel with code is asked about again when its code changes) and gone
function pkjPlan(pack) {
  const out = [], rec = typeof pksRec === 'function' ? pksRec(pack.id) : null, old = rec && Array.isArray(rec.panels) ? rec.panels : [], now = Array.isArray(pack.panels) ? pack.panels : [];
  for (const p of now) {
    const was = old.find(o => o.id === p.id);
    if (!was) out.push(`New panel “${p.name}”${pkjIsCode(p) ? ', with its own code (it stays off until you turn it on)' : ''}`);
    else if (pkjIsCode(p) && pkjHash(was) !== pkjHash(p)) out.push(`The code of the panel “${p.name}” changed: it is switched off until you look at it and turn it on again`);
  }
  for (const o of old) if (!now.some(p => p.id === o.id)) out.push(`The panel “${o.name}” is not in this version any more`);
  return out;
}
function pkjSummary(list) { const l = list || [], c = l.filter(pkjIsCode).length; return l.length ? `${l.length} panel${l.length === 1 ? '' : 's'}${c ? ` (${c} run${c === 1 ? 's' : ''} its own code)` : ''}` : ''; }

/* ---------- the call: what a panel may ask of the app, and nothing else ---------- */
const PKJ_CALLS = ['discover', 'fields', 'list', 'search', 'table', 'summary', 'details', 'stats', 'create', 'update', 'complete', 'reopen', 'remove', 'browse'];
const PKJ_WRITES = ['create', 'update', 'complete', 'reopen', 'remove'];
const PKJ_BUDGET = new Map(); // packId/panelId -> { sec: [times], min: [times] }
function pkjBudget(key, now) { let b = PKJ_BUDGET.get(key); if (!b) PKJ_BUDGET.set(key, b = { s: [], m: [] }); b.s = b.s.filter(t => now - t < 1000); b.m = b.m.filter(t => now - t < 60000); if (b.s.length >= 20 || b.m.length >= 240) return false; b.s.push(now); b.m.push(now); return true; }
const pkjClone = v => { try { return JSON.parse(JSON.stringify(v)); } catch (e) { return { ok: false, why: 'The answer could not be sent.' }; } };
// o = { active: the person has just pressed or typed something, confirm(message) -> Promise<boolean> }. Always answers { ok, … }; never throws.
async function pkjCall(packId, panelId, m, args, o = {}) {
  const no = why => ({ ok: false, why }), a = Array.isArray(args) ? args.slice(0, 4) : [];
  if (typeof m !== 'string' || !PKJ_CALLS.includes(m)) return no('There is no such call. A panel can use: ' + PKJ_CALLS.join(', ') + '.');
  if (typeof a[0] !== 'string' || a[0].length > 60) return no('The first thing a call needs is the name of a section, as text.');
  let size = 0; try { size = JSON.stringify(a).length; } catch (e) { return no('That could not be read.'); } if (size > 200000) return no('That is too much to send at once.');
  if (!pkjBudget(packId + '/' + panelId, o.now || Date.now())) return no('This panel is asking too often. Wait a moment.');
  if (typeof pksState === 'function' && pksState(packId) !== 'installed') return no('This pack is not on.');
  if (PKJ_WRITES.includes(m) && !o.active) return no('A panel can only change something right after you press or type in it (a click, a tap or a key).');
  if (m === 'remove' && (pkCan(packId, a[0], 'delete_own_records', { recordId: a[1] }).ok || pkCan(packId, a[0], 'delete_records', { recordId: a[1] }).ok)) {
    const ad = saAdapter(saConcrete(packId, a[0]) || a[0]), r = ad && ad.find(String(a[1])), what = r && ad.label ? String(ad.label(r) || '').slice(0, 60) : '';
    if (typeof o.confirm === 'function' && !(await o.confirm(`Delete “${what || 'this'}”? A pack panel asked for this. You can undo it from the pack’s activity list.`))) return no('You said no.');
  }
  let res; try { res = pkApi(packId)[m](...a); } catch (e) { return no('That did not work.'); }
  return pkjClone(res);
}

/* ---------- the page and the worker: these two functions are written out as text into the frame, so they use nothing of this file ---------- */
// (1) runs inside the Worker, before the pack's own code: takes the dangerous globals away, then offers `ot`
function pkjWorkerBoot() {
  'use strict';
  const g = self, post = g.postMessage.bind(g), pending = new Map(), subs = [], timers = [];
  for (const k of ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'importScripts', 'Worker', 'SharedWorker', 'indexedDB', 'caches', 'BroadcastChannel', 'RTCPeerConnection', 'WebTransport', 'Request', 'Response']) { try { Object.defineProperty(g, k, { value: undefined, writable: false, configurable: false }); } catch (e) { try { g[k] = undefined; } catch (e2) { /* stays */ } } }
  let seq = 0, theme = {}, ready = false;
  const call = (m, ...a) => new Promise(res => { const id = ++seq; pending.set(id, res); post({ t: 'call', id, m, a }); setTimeout(() => { if (pending.has(id)) { pending.delete(id); res({ ok: false, why: 'No answer.' }); } }, 15000); });
  const ot = {
    call, get theme() { return theme; },
    render(html) { post({ t: 'render', html: String(html == null ? '' : html).slice(0, 200000) }); }, toast(text) { post({ t: 'toast', text: String(text == null ? '' : text).slice(0, 120) }); },
    on(type, name, fn) { if (typeof name === 'function') { fn = name; name = ''; } if (typeof fn === 'function' && typeof type === 'string') subs.push({ type, name: String(name || ''), fn }); },
    every(ms, fn) { const h = setInterval(() => { try { fn(); } catch (e) { post({ t: 'error', msg: String(e && e.message || e) }); } }, Math.max(250, +ms || 1000)); timers.push(h); return h; },
  };
  for (const m of ['discover', 'fields', 'list', 'search', 'table', 'summary', 'details', 'stats', 'create', 'update', 'complete', 'reopen', 'remove', 'browse']) ot[m] = (...a) => call(m, ...a);
  g.ot = ot; g.opentick = ot;
  g.addEventListener('message', e => {
    const d = e.data || {};
    if (d.t === 'res' && pending.has(d.id)) { const r = pending.get(d.id); pending.delete(d.id); r(d.r); }
    else if (d.t === 'theme') { theme = d.vars || {}; for (const s of subs) if (s.type === 'theme') try { s.fn(theme); } catch (x) { post({ t: 'error', msg: String(x && x.message || x) }); } }
    else if (d.t === 'ui') { for (const s of subs) if (s.type === d.type && (!s.name || s.name === d.name)) { try { const r = s.fn({ name: d.name, value: d.value, checked: d.checked, data: d.data || {}, key: d.key }); if (r && typeof r.catch === 'function') r.catch(x => post({ t: 'error', msg: String(x && x.message || x) })); } catch (x) { post({ t: 'error', msg: String(x && x.message || x) }); } } }
    else if (d.t === 'go' && !ready) { ready = true; theme = d.vars || {}; setTimeout(() => { for (const s of subs) if (s.type === 'ready') try { s.fn(theme); } catch (x) { post({ t: 'error', msg: String(x && x.message || x) }); } }, 0); }
  });
  g.addEventListener('error', e => { post({ t: 'error', msg: String(e.message || 'Error') }); });
  g.addEventListener('unhandledrejection', e => { post({ t: 'error', msg: String(e.reason && e.reason.message || e.reason || 'Error') }); });
}
// (2) runs in the page of the iframe: builds the Worker, shows what it sends (rebuilt from an allow-list), and passes clicks back. CFG = { html, js, boot, vars, dark }
function pkjFrameBoot(CFG) {
  'use strict';
  const TAGS = 'a abbr b blockquote br button caption code col colgroup dd del details div dl dt em figcaption figure h1 h2 h3 h4 h5 h6 hr i img input ins kbd label legend li mark meter ol optgroup option p pre progress q s samp select small span strong sub summary sup table tbody td textarea tfoot th thead tr u ul'.split(' ');
  const SVGT = 'svg g path circle ellipse rect line polyline polygon text tspan defs lineargradient radialgradient stop title desc clippath'.split(' ');
  const ATTR = 'class id title role lang dir hidden tabindex alt colspan rowspan start type value checked selected disabled readonly min max step low high optimum placeholder rows cols maxlength minlength name for open label size multiple width height'.split(' ');
  const SVGA = 'viewbox preserveaspectratio d cx cy r rx ry x y x1 y1 x2 y2 dx dy points fill stroke stroke-width stroke-linecap stroke-linejoin stroke-dasharray stroke-dashoffset opacity fill-opacity stroke-opacity fill-rule clip-rule transform font-size font-weight font-family text-anchor dominant-baseline offset stop-color stop-opacity gradientunits gradienttransform fx fy clip-path width height class id role aria-hidden style'.split(' ');
  const INPUT = ['text', 'number', 'range', 'checkbox', 'radio', 'search', 'date', 'time', 'color', 'email', 'tel'];
  const root = document.getElementById('root'), post = m => parent.postMessage(Object.assign({ ot: 1 }, m), '*');
  let nodes = 0;
  const okStyle = v => /^[\w\s:;#.,%()!'"/+*-]*$/.test(v) && !/url|expression|javascript|behavior|binding|@|\\|image-set|attr\(/i.test(v) && v.length <= 800;
  const okPaint = v => /^(none|currentcolor|transparent|#[0-9a-f]{3,8}|(rgb|hsl)a?\([\d\s.,%/-]+\)|[a-z]{3,20}|url\(#[\w-]{1,40}\))$/i.test(String(v).trim());
  const okXf = v => /^(\s*(translate|rotate|scale|skewX|skewY|matrix)\([\d\s.,e+-]*\)\s*)*$/.test(v);
  const okImg = v => /^data:image\/(png|jpeg|gif|webp|svg\+xml);base64,[a-z0-9+/=]+$/i.test(v) && v.length < 400000;
  function copyAttrs(src, dst, svg) {
    for (const a of Array.from(src.attributes)) {
      const n = a.name.toLowerCase(), v = String(a.value);
      if (n.startsWith('data-')) { if (/^data-[\w-]{1,30}$/.test(n) && v.length <= 200) dst.setAttribute(n, v); continue; }
      if (n.startsWith('aria-')) { if (/^aria-[a-z]{3,20}$/.test(n) && v.length <= 200) dst.setAttribute(n, v); continue; }
      if (n === 'style') { if (okStyle(v)) dst.setAttribute('style', v); continue; }
      if (svg) {
        if (!SVGA.includes(n)) continue; if (n === 'fill' || n === 'stroke' || n === 'stop-color') { if (!okPaint(v)) continue; } else if (n === 'clip-path') { if (!/^url\(#[\w-]{1,40}\)$/.test(v.trim())) continue; } else if (n === 'transform' || n === 'gradienttransform') { if (!okXf(v)) continue; }
        else if (/^[\w\s.,#%()+-]*$/.test(v) === false && n !== 'd' && n !== 'font-family') continue; if (v.length > (n === 'd' ? 20000 : 5000)) continue; dst.setAttribute(a.name, v); continue;
      }
      if (!ATTR.includes(n)) continue;
      if (n === 'type') { if (dst.tagName === 'INPUT') { if (INPUT.includes(v.toLowerCase())) dst.setAttribute('type', v.toLowerCase()); } else if (dst.tagName === 'OL') dst.setAttribute('type', v); continue; }
      if (n === 'tabindex') { if (v === '0' || v === '-1') dst.setAttribute(n, v); continue; }
      if (n === 'for' || n === 'id' || n === 'name') { if (!/^[\w-]{1,40}$/.test(v)) continue; }
      dst.setAttribute(n, v.slice(0, 1000));
    }
  }
  function build(src, svg, depth) {
    if (src.nodeType === 3) return document.createTextNode(src.nodeValue.slice(0, 20000));
    if (src.nodeType !== 1 || depth > 24 || ++nodes > 3000) return null;
    const tag = src.localName.toLowerCase(), inSvg = svg || tag === 'svg';
    if (inSvg ? !SVGT.includes(tag) : !TAGS.includes(tag)) { // an unknown element is dropped with what is inside it, except plain wrappers whose text is kept
      if (['script', 'style', 'iframe', 'object', 'embed', 'link', 'meta', 'base', 'form', 'frame', 'frameset', 'noscript', 'template', 'math', 'audio', 'video', 'source', 'track', 'canvas', 'applet', 'head', 'title'].includes(tag)) return null;
      const f = document.createDocumentFragment(); for (const c of Array.from(src.childNodes)) { const k = build(c, svg, depth + 1); if (k) f.appendChild(k); } return f;
    }
    let el;
    if (inSvg) { const nm = src.localName; el = document.createElementNS('http://www.w3.org/2000/svg', nm); } else el = document.createElement(tag === 'a' ? 'span' : tag); // (a link is only a span: nothing here can navigate)
    if (tag === 'a') el.className = 'ot-a'; copyAttrs(src, el, inSvg);
    if (tag === 'img') { const s = src.getAttribute('src') || ''; if (!okImg(s)) return null; el.setAttribute('src', s); el.setAttribute('alt', (src.getAttribute('alt') || '').slice(0, 200)); }
    if (tag === 'button') el.setAttribute('type', 'button');
    if (tag === 'input' && el.type === 'checkbox' && src.hasAttribute('checked')) el.checked = true;
    if (tag === 'input' && src.hasAttribute('value')) el.value = src.getAttribute('value');
    for (const c of Array.from(src.childNodes)) { const k = build(c, inSvg, depth + 1); if (k) el.appendChild(k); }
    return el;
  }
  function show(html) {
    const ae = document.activeElement, key = ae && ae !== document.body ? (ae.getAttribute('data-ot') || '') + '|' + (ae.id || '') + '|' + (ae.name || '') : '', sel = ae && typeof ae.selectionStart === 'number' ? [ae.selectionStart, ae.selectionEnd] : null, sc = document.scrollingElement ? document.scrollingElement.scrollTop : 0;
    nodes = 0; const doc = new DOMParser().parseFromString('<!doctype html><body>' + String(html || '').slice(0, 200000), 'text/html'), f = document.createDocumentFragment();
    for (const c of Array.from(doc.body.childNodes)) { const k = build(c, false, 0); if (k) f.appendChild(k); }
    root.replaceChildren(f);
    if (key && key !== '||') { const [d, i, n] = key.split('|'); const cand = Array.from(root.querySelectorAll('input,select,textarea,button')).find(x => (d && x.getAttribute('data-ot') === d) || (i && x.id === i) || (n && x.name === n)); if (cand) { cand.focus({ preventScroll: true }); if (sel && typeof cand.setSelectionRange === 'function') try { cand.setSelectionRange(sel[0], sel[1]); } catch (e) { /* not a text box */ } } }
    if (document.scrollingElement) document.scrollingElement.scrollTop = sc;
  }
  let worker = null;
  const toWorker = m => { if (worker) worker.postMessage(m); };
  const data = el => { const o = {}; let n = 0; for (const a of Array.from(el.attributes)) if (/^data-[\w-]{1,30}$/.test(a.name) && a.name !== 'data-ot' && n++ < 12) o[a.name.slice(5)] = a.value.slice(0, 200); return o; };
  function ui(type, ev) {
    const t = ev.target && ev.target.closest ? ev.target.closest('[data-ot]') : null; if (!t) return;
    if (ev.isTrusted) post({ t: 'act' }); // a real press or key of the person (only this page can say so: the code of the pack runs elsewhere)
    toWorker({ t: 'ui', type, name: t.getAttribute('data-ot'), value: 'value' in t ? String(t.value).slice(0, 5000) : undefined, checked: 'checked' in t ? !!t.checked : undefined, data: data(t), key: ev.key });
  }
  addEventListener('click', e => ui('click', e)); addEventListener('input', e => ui('input', e)); addEventListener('change', e => ui('change', e));
  addEventListener('keydown', e => { if (e.key === 'Enter' && e.target && e.target.tagName !== 'TEXTAREA' && e.target.tagName !== 'BUTTON') ui('enter', e); else if (e.key === 'Escape') ui('escape', e); });
  addEventListener('submit', e => e.preventDefault(), true);
  addEventListener('message', e => {
    if (e.source !== parent) return; const d = e.data; if (!d || d.ot !== 1) return;
    if (d.t === 'res') toWorker({ t: 'res', id: d.id, r: d.r }); else if (d.t === 'theme') { setVars(d.vars, d.dark, d.scheme); toWorker({ t: 'theme', vars: d.vars }); }
  });
  function setVars(vars, dark, scheme) { const s = document.documentElement.style; for (const k of Object.keys(vars || {})) if (/^--[\w-]{1,30}$/.test(k) && /^[#\w\s().,%/-]{1,120}$/.test(String(vars[k])) && !/url|expression/i.test(String(vars[k]))) s.setProperty(k, String(vars[k])); document.documentElement.style.colorScheme = /^(normal|light|dark|light dark|dark light|only light|only dark)$/.test(scheme || '') ? scheme : 'normal'; }
  setVars(CFG.vars, CFG.dark, CFG.scheme); show(CFG.html);
  if (CFG.js) {
    try {
      worker = new Worker(URL.createObjectURL(new Blob(['(' + CFG.boot + ')();\n' + CFG.js], { type: 'text/javascript' })));
      worker.onmessage = e => {
        const d = e.data; if (!d || typeof d !== 'object') return;
        if (d.t === 'render') show(d.html); else if (d.t === 'call') post({ t: 'call', id: d.id, m: d.m, a: d.a }); else if (d.t === 'toast') post({ t: 'toast', text: d.text }); else if (d.t === 'error') post({ t: 'error', msg: String(d.msg).slice(0, 300) });
      };
      worker.onerror = e => { post({ t: 'error', msg: String(e.message || 'The code could not run.').slice(0, 300) }); if (e.preventDefault) e.preventDefault(); };
      toWorker({ t: 'go', vars: CFG.vars });
    } catch (e) { post({ t: 'error', msg: 'The code could not start: ' + String(e && e.message || e).slice(0, 200) }); }
  }
  let last = 0; const h = () => { const b = document.body, n = Math.ceil(Math.max(root.getBoundingClientRect().height + 2, 0)); if (n !== last) { last = n; post({ t: 'h', h: n }); } };
  if (typeof ResizeObserver === 'function') new ResizeObserver(h).observe(root); h(); post({ t: 'ready' });
}
const PKJ_BASE_CSS = ':root{--bg:#fff;--text:#222;--muted:#666;--line:#ccc;--hover:#eee;--acc:#4772fa;--on-acc:#fff;--card:#f6f6f6}*{box-sizing:border-box}html,body{margin:0;padding:0;background:transparent;color:var(--text);font:14px/1.45 var(--ot-font,system-ui,-apple-system,"Segoe UI",sans-serif)}#root{padding:2px;overflow-wrap:anywhere}'
  + 'h1,h2,h3,h4{margin:.4em 0 .25em;line-height:1.25}p{margin:.4em 0}small,.muted{color:var(--muted)}hr{border:0;border-top:1px solid var(--line)}a.ot-a,.ot-a{color:var(--acc)}code,pre,kbd{font:12px ui-monospace,Menlo,Consolas,monospace;background:var(--card);border-radius:4px;padding:1px 4px}pre{padding:8px;overflow:auto}'
  + 'button,input,select,textarea{font:inherit;color:inherit;background:var(--card);border:1px solid var(--line);border-radius:7px;padding:5px 10px;max-width:100%}button{cursor:pointer}button:hover{background:var(--hover)}button.pri,button[data-pri]{background:var(--acc);color:var(--on-acc);border-color:transparent}input[type=checkbox],input[type=radio]{padding:0;width:auto}input[type=range]{padding:0}'
  + 'button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible{outline:2px solid var(--acc);outline-offset:1px}table{border-collapse:collapse}td,th{border-bottom:1px solid var(--line);padding:4px 8px;text-align:left}progress,meter{accent-color:var(--acc)}img,svg{max-width:100%}@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}';
// the page of a panel with code: the policy comes first, so nothing after it can loosen it
function pkjSrcdoc(p, vars, dark, nonce, scheme) {
  const csp = `default-src 'none'; script-src 'nonce-${nonce}' blob:; worker-src blob:; child-src blob:; style-src 'unsafe-inline'; img-src data:; font-src data:; media-src 'none'; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'`;
  const cfg = JSON.stringify({ html: p.html || '', js: p.js || '', boot: '(' + pkjWorkerBoot.toString() + ')', vars: vars || {}, dark: !!dark, scheme: scheme || 'normal' }).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  const css = (p.css || '').replace(/</g, '\\3c '); // (a style sheet has no use for "<"; written as an escape it cannot start a tag, whatever the pack wrote)
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${PKJ_BASE_CSS}</style><style>${css}</style></head><body><div id="root"></div><script nonce="${nonce}">(${pkjFrameBoot.toString()})(${cfg});<\/script></body></html>`; // (written with a backslash: a closing script tag spelled out here would end the app's own script when it is inlined in index.html)
}

/* ---------- the host side: one frame for each panel with code that the person turned on ---------- */
const PKJ_LIVE = new Map(); // the frame's window -> { packId, panelId, name, frame, slot, max, stamps }
const pkjNonce = () => { const a = new Uint8Array(12); if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(a); else for (let i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256); return Array.from(a, b => b.toString(16).padStart(2, '0')).join(''); };
// the colours of the current theme, handed to the panel as CSS variables (so what it draws matches the app)
function pkjThemeVars() {
  const out = {}; if (typeof getComputedStyle !== 'function' || typeof document === 'undefined') return { vars: out, dark: false, scheme: 'normal' };
  const cs = getComputedStyle(document.documentElement); for (const [k] of typeof THEME_VARS !== 'undefined' ? THEME_VARS : []) { const v = cs.getPropertyValue(k).trim(); if (v && /^[#\w\s().,%/-]{1,120}$/.test(v) && !/url|expression/i.test(v)) out[k] = v; }
  const ff = cs.getPropertyValue('--ot-font').trim(); if (ff && /^[\w\s,"'-]{1,160}$/.test(ff)) out['--ot-font'] = ff;
  const m = /^#?([0-9a-f]{6})$/i.exec((out['--bg'] || '').replace(/\s/g, '')), n = m ? parseInt(m[1], 16) : 0xffffff, lum = ((n >> 16) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114) / 255;
  const scheme = (cs.colorScheme || '').trim(); // (an iframe is see-through only when its page uses the colour scheme of the page around it)
  return { vars: out, dark: lum < 0.5, scheme: /^(normal|light|dark|light dark|dark light|only light|only dark)$/.test(scheme) ? scheme : 'normal' };
}
function pkjSweep() { for (const [w, x] of PKJ_LIVE) if (!x.frame.isConnected) PKJ_LIVE.delete(w); }
function pkjNote(x, text) { let n = x.slot.parentNode.querySelector('.pn-err'); if (!text) { if (n) n.remove(); return; } if (!n) { n = document.createElement('p'); n.className = 'pn-err'; n.setAttribute('role', 'status'); x.slot.parentNode.appendChild(n); } n.textContent = text; }
function pkjStop(x, why) { try { x.frame.remove(); } catch (e) { /* gone */ } PKJ_LIVE.delete(x.win); pkjNote(x, why); }
function pkjStart(slot, r, p) {
  if (typeof document === 'undefined' || !pkjIsCode(p) || !pkjAllowed(r.packId, p)) return;
  const f = document.createElement('iframe'), th = pkjThemeVars();
  f.setAttribute('sandbox', 'allow-scripts'); f.setAttribute('referrerpolicy', 'no-referrer'); f.setAttribute('title', `${p.name}, a panel of ${r.name}`); f.setAttribute('aria-label', `${p.name}, a panel of ${r.name}`); // (the app turns a title into its own tooltip, so the name for screen readers is also given as a label)
  f.setAttribute('allow', ''); f.className = 'pn-if'; f.style.height = Math.min(p.height || 360, 120) + 'px';
  f.srcdoc = pkjSrcdoc(p, th.vars, th.dark, pkjNonce(), th.scheme); slot.appendChild(f);
  const win = f.contentWindow; if (win) PKJ_LIVE.set(win, { win, packId: r.packId, panelId: p.id, name: p.name, frame: f, slot, max: p.height || 360, stamps: [], acts: 0, actAt: 0 });
}
// tells every panel the theme changed (called when the theme is applied)
function pkjTheme() { if (!PKJ_LIVE.size) return; pkjSweep(); const th = pkjThemeVars(); for (const x of PKJ_LIVE.values()) try { x.win.postMessage({ ot: 1, t: 'theme', vars: th.vars, dark: th.dark, scheme: th.scheme }, '*'); } catch (e) { /* closed */ } }
async function pkjOnMessage(e) {
  const x = PKJ_LIVE.get(e.source); if (!x || e.origin !== 'null') return; const d = e.data; if (!d || typeof d !== 'object' || d.ot !== 1 || typeof d.t !== 'string') return;
  const now = Date.now(); x.stamps = x.stamps.filter(t => now - t < 1000); if (x.stamps.length > 300) { pkjStop(x, `“${x.name}” sent far too many messages and was stopped. Turn it on again to retry.`); pkjAllow(x.packId, { id: x.panelId }, false); return; } x.stamps.push(now);
  if (d.t === 'h') { const h = Math.max(40, Math.min(x.max, Math.ceil(+d.h) + 2 || 40)); x.frame.style.height = h + 'px'; }
  else if (d.t === 'act') { x.actAt = Date.now(); x.acts = 2; } // (up to two changes in the next second and a half, then it takes another press)
  else if (d.t === 'ready') pkjNote(x, '');
  else if (d.t === 'toast') toast(`${x.name}: ${String(d.text == null ? '' : d.text).slice(0, 120)}`);
  else if (d.t === 'error') pkjNote(x, 'This panel reported a problem: ' + String(d.msg == null ? '' : d.msg).slice(0, 200));
  else if (d.t === 'call' && Number.isInteger(d.id)) {
    const live = x.acts > 0 && Date.now() - x.actAt < 1500, write = PKJ_WRITES.includes(d.m); if (live && write) x.acts--;
    const r = await pkjCall(x.packId, x.panelId, d.m, d.a, { active: live, confirm: msg => askConfirm(msg, 'Delete') });
    if (PKJ_LIVE.get(e.source) === x) try { x.win.postMessage({ ot: 1, t: 'res', id: d.id, r }, '*'); } catch (err) { /* closed */ }
  }
}
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') window.addEventListener('message', pkjOnMessage);

// the rows of the preview before a pack is added
function pkjRows(pack) {
  return (pack.panels || []).map(p => { const code = pkjIsCode(p), where = p.place.page ? 'on the ' + p.place.page + ' page' : 'in the section “' + (((pack.sections || []).find(s => s.key === p.place.section) || {}).name || p.place.section) + '”';
    return `<div class="pk-i" style="--c:var(--acc)"><span>${ic(code ? 'code' : 'layers', 18)}</span><b>${esc(p.name)}</b><small>Panel ${esc(where)}${code ? ' · runs its own code (off until you turn it on, no internet)' : ' · ' + esc(({ 'focus.timer': 'shows the Focus timer', records: 'shows a list of records', value: 'shows one value', drawing: 'shows a drawing', text: 'some text' })[p.embed.type] || 'drawn by OpenTick')}</small></div>`; }).join('');
}
