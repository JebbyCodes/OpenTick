/* Quick buttons (0.10): round buttons that float over every page and do one thing with one tap.
     what they do   add a task (a small box that understands "call mum tomorrow 5pm #home !high", with a list, date, priority and tags preset), start a note, add an entry to one of your
                    sections, start or pause the focus timer, open a section, or run any command from the command palette by its name (so a button can do anything OpenTick can do)
     where          STICKY: stays at a corner of the screen at the distance chosen in Settings → Quick buttons.  FREE: drag it anywhere, any time (Alt + the arrow keys moves it when it
                    has focus); where you left it is remembered on this device only (S.settings.qbPos, which is not synced: screens differ).
     keys           every button is also an action in Settings → Keyboard ("Quick button: …"), so each can have its own key; a hidden button still answers to its key
     off            one switch turns them all off (and their keys), another hides a single button; "Add task" is the one button a new install starts with, and it can be removed
     packs          a pack may declare "buttons" (at most 6; add a task, a note, an entry in ITS OWN sections, the timer, or open a section; never "run a command"). They need one permission,
                    buttons.add_buttons, and live on the pack's record (S.packs[].btn), so they leave with the pack. The person can hide or move each one (S.settings.qb.po).
   S.settings.qb = { on, list: [button], po: { '<packId>:<key>': { on, mode, anchor, ox, oy } } } is synced whole (PREF_SYNC); a button is
     { id, name, icon (one of ours, or an emoji), color ('#rrggbb' or '' = the theme's accent), act, arg, mode: 'sticky' | 'free', anchor: br|bl|tr|tl|bc|tc, ox, oy (px), size: sm|md|lg, on }
   It is only data, and everything arriving from another device or a pack goes through qbClean.
   Function declarations only where migrate() reaches them while core.js is loading (qbNorm and what it calls): they use literals, never the constants below. */

/* ---------- cleaning ---------- */
function qbStr(v, n) { return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n); }
function qbActs(pack) { return pack ? ['task', 'note', 'entry', 'timer', 'go'] : ['task', 'note', 'entry', 'timer', 'go', 'cmd']; }
function qbActName(act) { return ({ task: 'Add task', note: 'New note', entry: 'New entry', timer: 'Focus timer', go: 'Open a section', cmd: 'Run a command' })[act] || 'Button'; }
function qbIcon(v) { const x = String(v == null ? '' : v).trim(); if (/^[a-z][a-z0-9-]{0,23}$/.test(x)) return x; return x && x.length <= 8 && /[^\u0000-\u007f]/.test(x) && !/[<>&"'`]/.test(x) ? x : ''; }
function qbArg(act, a) {
  a = a && typeof a === 'object' && !Array.isArray(a) ? a : {}; const o = {};
  if (act === 'task') {
    if (typeof a.list === 'string' && /^[\w-]{1,40}$/.test(a.list)) o.list = a.list;
    if (a.due === 'today' || a.due === 'tomorrow') o.due = a.due;
    const p = Math.round(Number(a.priority)); if (p >= 1 && p <= 3) o.priority = p;
    const tags = (Array.isArray(a.tags) ? a.tags : []).map(x => String(x == null ? '' : x).toLowerCase().replace(/^#/, '').replace(/[^\p{L}\p{N}_-]/gu, '').slice(0, 30)).filter(Boolean);
    if (tags.length) o.tags = [...new Set(tags)].slice(0, 5);
  } else if (act === 'entry' || act === 'go') { if (typeof a.sec === 'string' && /^[\w-]{1,60}$/.test(a.sec)) o.sec = a.sec; }
  else if (act === 'cmd') { const l = qbStr(a.label, 90); if (l) o.label = l; }
  return o;
}
// one button, or null when it is not usable. pack = true: it comes from a pack (no "run a command", no "on": the person's switch lives in qb.po)
function qbClean(b, pack) {
  if (!b || typeof b !== 'object' || Array.isArray(b) || !qbActs(pack).includes(b.act)) return null;
  const arg = qbArg(b.act, b.arg); if (((b.act === 'entry' || b.act === 'go') && !arg.sec) || (b.act === 'cmd' && !arg.label)) return null;
  const num = (v, d, lo, hi) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
  const o = {
    id: String(b.id == null ? '' : b.id).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24), name: qbStr(b.name, 40) || qbActName(b.act), icon: qbIcon(b.icon),
    color: typeof b.color === 'string' && /^#[0-9a-f]{6}$/i.test(b.color) ? b.color.toLowerCase() : '', act: b.act, arg,
    mode: b.mode === 'free' ? 'free' : 'sticky', anchor: ['br', 'bl', 'tr', 'tl', 'bc', 'tc'].includes(b.anchor) ? b.anchor : 'br', ox: num(b.ox, 18, 0, 600), oy: num(b.oy, 18, 0, 600), size: ['sm', 'md', 'lg'].includes(b.size) ? b.size : 'md',
  };
  if (!pack) o.on = b.on !== false;
  return o;
}
function qbDefault() { return { on: true, list: [{ id: 'add', name: 'Add task', icon: 'plus', color: '', act: 'task', arg: {}, mode: 'sticky', anchor: 'br', ox: 18, oy: 18, size: 'md', on: true }], po: {} }; }
// the person's choices about the buttons of packs: { '<packId>:<key>': { on: false, mode, anchor, ox, oy } }
function qbPoNorm(po) {
  const out = {}; if (!po || typeof po !== 'object' || Array.isArray(po)) return out;
  for (const k of Object.keys(po).slice(0, 60)) {
    const x = po[k]; if (!/^[a-z0-9-]{1,40}:[a-z0-9-]{1,24}$/.test(k) || !x || typeof x !== 'object' || Array.isArray(x)) continue; const o = {};
    if (x.on === false) o.on = false;
    if (x.mode === 'free' || x.mode === 'sticky') o.mode = x.mode;
    if (['br', 'bl', 'tr', 'tl', 'bc', 'tc'].includes(x.anchor)) o.anchor = x.anchor;
    for (const n of ['ox', 'oy']) { const v = Math.round(Number(x[n])); if (Number.isFinite(v)) o[n] = Math.min(600, Math.max(0, v)); }
    if (Object.keys(o).length) out[k] = o;
  }
  return out;
}
// the whole setting. Anything that is not an object gives the factory one (the "Add task" button); an object with an empty list means "none" and stays so.
function qbNorm(q) {
  if (!q || typeof q !== 'object' || Array.isArray(q)) return qbDefault();
  const list = [], used = {};
  for (const b of (Array.isArray(q.list) ? q.list : qbDefault().list).slice(0, 12)) {
    const c = qbClean(b, false); if (!c) continue;
    let id = c.id || 'b' + (list.length + 1); while (used[id]) id = id.slice(0, 20) + '-' + (list.length + 1); used[id] = 1; c.id = id; list.push(c);
  }
  return { on: q.on !== false, list, po: qbPoNorm(q.po) };
}
// where free buttons were left on THIS device, as fractions of the room they can move in (so a resized window keeps them on screen)
function qbPosNorm(p) {
  const out = {}; if (!p || typeof p !== 'object' || Array.isArray(p)) return out;
  for (const k of Object.keys(p).slice(0, 60)) {
    const v = p[k]; if (!/^(?:[a-z0-9-]{1,24}|[a-z0-9-]{1,40}:[a-z0-9-]{1,24})$/.test(k) || !v || typeof v !== 'object') continue;
    const x = Number(v.x), y = Number(v.y); if (Number.isFinite(x) && Number.isFinite(y)) out[k] = { x: Math.round(Math.min(1, Math.max(0, x)) * 10000) / 10000, y: Math.round(Math.min(1, Math.max(0, y)) * 10000) / 10000 };
  }
  return out;
}

/* ---------- the buttons of a pack (packs.js and packstate.js call these) ---------- */
function qbPackRead(raw, pack, warn) {
  const out = []; if (raw == null) return out;
  if (!Array.isArray(raw)) { warn.push('“buttons” should be a list, so it was ignored.'); return out; }
  if (raw.length > 6) warn.push('Only the first 6 buttons were read.');
  const secKeys = (pack.sections || []).map(s => s.key), used = {};
  for (const x of raw.slice(0, 6)) {
    if (!x || typeof x !== 'object') continue; const nm = pkS(x.name, 30) || 'A button';
    if (x.act === 'cmd') { warn.push(`The button “${nm}” asked to run a command by name. Only you can set that up, so it was left out.`); continue; }
    const c = qbClean({ ...x, id: x.key }, true);
    if (!c) { warn.push(`The button “${nm}” was not usable (it needs an action: ${qbActs(true).join(', ')}; “entry” and “go” also name a section), so it was left out.`); continue; }
    if (!c.id) c.id = 'b' + (out.length + 1); if (used[c.id]) { warn.push(`Two buttons were called “${c.id}”; the second was left out.`); continue; } used[c.id] = 1;
    if (c.act === 'entry' && !secKeys.includes(c.arg.sec)) { warn.push(`The button “${nm}” adds to a section this pack does not have (“${c.arg.sec}”), so it was left out.`); continue; }
    out.push(c);
  }
  if (out.length) { // the install screen asks for the one permission it needs, whether or not the pack wrote that request itself
    const p = pack.permissions || { sections: [] };
    let sec = p.sections.find(s => s.id === 'buttons'); if (!sec) { sec = { id: 'buttons', reason: '', capabilities: [] }; p.sections.push(sec); }
    if (!sec.capabilities.some(c => c.id === 'add_buttons')) sec.capabilities.push({ id: 'add_buttons', scope: {}, required: false, reason: 'To show the quick buttons this pack adds.' });
    pack.permissions = p;
  }
  return out;
}
function qbPackNorm(list) {
  const out = [], used = {};
  for (const x of (Array.isArray(list) ? list : []).slice(0, 6)) { const c = qbClean(x, true); if (!c || !c.id || used[c.id]) continue; used[c.id] = 1; out.push(c); }
  return out;
}
const qbPackExt = pack => qbPackNorm(pack.buttons);
const qbInstall = pack => ((pack.buttons || []).length ? { extra: [`${pack.buttons.length} quick button${pack.buttons.length === 1 ? '' : 's'}`] } : {});
function qbRows(pack) {
  return (pack.buttons || []).map(b => `<div class="pk-i" style="--c:var(--acc)"><span>${qbIconHtml(b, 18)}</span><b>${esc(b.name)}</b><small>A ${b.mode === 'free' ? 'free' : 'fixed'} quick button: ${esc(qbActName(b.act).toLowerCase())}</small></div>`).join('');
}
function qbPlan(pack) {
  const old = (typeof pksRec === 'function' && (pksRec(pack.id) || {}).btn) || [], now = pack.buttons || [], out = [];
  for (const b of now) if (!old.some(o => o.id === b.id)) out.push(`New quick button: “${b.name}”`);
  for (const o of old) if (!now.some(b => b.id === o.id)) out.push(`The quick button “${o.name}” is not in this version any more`);
  return out;
}
// "Remove and delete its data" also forgets what the person chose about its buttons
function qbPurge(packId) {
  const q = qbNorm(S.settings.qb), p = qbPosNorm(S.settings.qbPos); let hit = false;
  for (const k of Object.keys(q.po)) if (k.startsWith(packId + ':')) { delete q.po[k]; hit = true; }
  for (const k of Object.keys(p)) if (k.startsWith(packId + ':')) { delete p[k]; hit = true; }
  if (hit) { S.settings.qb = q; S.settings.qbPos = p; }
}
if (typeof pkRegisterTarget === 'function' && typeof pkaCap === 'function') pkRegisterTarget({ id: 'buttons', name: 'Quick buttons', caps: {
  add_buttons: pkaCap('modify', 'Add quick buttons', () => 'Show its own round buttons on your screen. A button only does what its label says (add a task, start a note or an entry in one of the pack’s own sections, start the focus timer, open a section) and only when you press it. You can hide or move each one in Settings → Quick buttons.'),
} });

/* ---------- what is on show ---------- */
const QB_PX = { sm: 40, md: 52, lg: 64 }, QB_ANCHORS = [['br', 'Bottom right'], ['bl', 'Bottom left'], ['bc', 'Bottom centre'], ['tr', 'Top right'], ['tl', 'Top left'], ['tc', 'Top centre']];
const QB_ICON = { task: 'plus', note: 'notes', entry: 'plus', timer: 'timer', go: 'layers', cmd: 'terminal' };
const QB = { sig: '', drag: 0 };
// every button that could be drawn: the person's own, then those of each installed pack (withDenied: also those whose permission is not given, for the settings list)
function qbItems(withDenied) {
  const q = qbNorm(S.settings && S.settings.qb), out = q.list.map(b => ({ b, key: b.id, owner: null }));
  for (const r of S.packs || []) {
    if (!Array.isArray(r.btn) || !r.btn.length || r.state !== 'installed') continue;
    const ok = typeof pkCan === 'function' && pkCan(r.packId, 'buttons', 'add_buttons').ok; if (!ok && !withDenied) continue;
    for (const b of r.btn) { const key = r.packId + ':' + b.id, o = q.po[key] || {}; out.push({ b: { ...b, ...o, on: o.on !== false }, key, owner: { packId: r.packId, name: r.name }, denied: !ok }); }
  }
  return out;
}
function qbSection(it, id) {
  const s = it.owner ? (S.csections || []).find(x => x.packId === it.owner.packId && x.pk === id) : (S.csections || []).find(x => x.id === id);
  return s && !(typeof pksHidden === 'function' && pksHidden(s)) ? s : null;
}
const qbBuiltin = id => (typeof secsAll === 'function' ? secsAll() : []).find(x => x[0] === id) || null;
const qbInk = hex => { if (!/^#[0-9a-f]{6}$/i.test(hex)) return ''; const n = parseInt(hex.slice(1), 16); return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 150 ? '#111111' : '#ffffff'; };
const qbIconHtml = (b, n) => (b.icon && typeof IC === 'object' && IC[b.icon] ? ic(b.icon, n) : b.icon && /[^\u0000-\u007f]/.test(b.icon) ? `<span class="emo" style="font-size:${Math.round(n * 0.9)}px">${esc(b.icon)}</span>` : ic(QB_ICON[b.act] || 'plus', n));
function qbWhat(i) {
  const b = i.b, a = b.arg || {};
  if (b.act === 'task') {
    const bits = []; if (a.list) { const l = (S.lists || []).find(x => x.id === a.list); if (l) bits.push(typeof listLabel === 'function' ? listLabel(l.id) : l.name); }
    if (a.due) bits.push(a.due === 'today' ? 'due today' : 'due tomorrow'); if (a.priority) bits.push(['', 'low', 'medium', 'high'][a.priority] + ' priority'); if (a.tags) bits.push(a.tags.map(t => '#' + t).join(' '));
    return 'Add a task' + (bits.length ? ' · ' + bits.join(', ') : '');
  }
  if (b.act === 'note') return 'Start a new note';
  if (b.act === 'timer') return 'Start or pause the focus timer';
  if (b.act === 'entry') { const s = qbSection(i, a.sec); return s ? 'New entry in ' + s.name : 'New entry (that section is not here)'; }
  if (b.act === 'go') { const s = qbSection(i, a.sec), n = s ? s.name : (qbBuiltin(a.sec) || [])[1]; return n ? 'Open ' + n : 'Open (that section is not here)'; }
  return 'Run “' + (a.label || '') + '”';
}
const qbWhere = b => `${b.mode === 'free' ? 'free, drag it' : 'sticky'} · ${(QB_ANCHORS.find(x => x[0] === b.anchor) || QB_ANCHORS[0])[1].toLowerCase()}`;
function qbPlace(b, p, sz) {
  if (p) return `left:calc((100% - ${sz}px) * ${p.x});top:calc((100% - ${sz}px) * ${p.y})`;
  const a = b.anchor;
  if (a === 'bc' || a === 'tc') return `left:calc(50% - ${sz / 2}px);${a === 'bc' ? 'bottom' : 'top'}:${b.oy}px`;
  return `${a[1] === 'l' ? 'left' : 'right'}:${b.ox}px;${a[0] === 'b' ? 'bottom' : 'top'}:${b.oy}px`;
}
function qbHtml(i, pos) {
  const b = i.b, sz = QB_PX[b.size] || 52, p = b.mode === 'free' ? pos : null, ink = qbInk(b.color), k = typeof skHintKey === 'function' ? skHintKey('qb.' + i.key) : '', title = b.name + (k && typeof skText === 'function' ? ' (' + skText(k) + ')' : '');
  return `<button type="button" class="qbn" data-qb="${esc(i.key)}" data-qm="${b.mode}" data-a="${b.anchor}" data-s="${b.size}"${p ? ' data-fp="1"' : ''} style="${qbPlace(b, p, sz)}${b.color ? `;--qbc:${b.color}${ink ? ';--qbt:' + ink : ''}` : ''}" aria-label="${esc(b.name)}" title="${esc(title)}">${qbIconHtml(b, Math.round(sz * 0.46))}</button>`;
}
// draws the buttons (render() calls this after every page; it does nothing when nothing changed)
function qbPaint() {
  const host = typeof $ === 'function' ? $('#qb') : null; if (!host) return;
  const q = qbNorm(S.settings && S.settings.qb), pos = qbPosNorm(S.settings && S.settings.qbPos), items = q.on ? qbItems().filter(i => i.b.on) : [];
  const html = items.map(i => qbHtml(i, pos[i.key])).join(''), sig = U.page + '|' + html; if (sig === QB.sig) return; QB.sig = sig;
  host.innerHTML = html; if (host.setAttribute) host.setAttribute('data-pg', U.page);
}
function qbSet(q) { // the one way the setting changes
  const n = qbNorm(q), keep = new Set([...n.list.map(b => b.id)]), pos = qbPosNorm(S.settings.qbPos);
  for (const k of Object.keys(pos)) if (!k.includes(':') && !keep.has(k)) delete pos[k];
  S.settings.qb = n; S.settings.qbPos = pos; save(); QB.sig = ''; qbPaint();
}
function qbSetPos(key, x, y) { const p = qbPosNorm(S.settings.qbPos); p[key] = { x, y }; S.settings.qbPos = qbPosNorm(p); save(); }

/* ---------- doing it ---------- */
function qbCtx(a) {
  const base = typeof addCtx === 'function' ? addCtx() : {}, o = { ...base };
  if (a.list && (S.lists || []).some(l => l.id === a.list)) { o.listId = a.list; delete o.due; delete o.tags; }
  if (a.due) o.due = a.due === 'today' ? todayStr() : ymd(addDays(new Date(), 1));
  if (a.priority) o.priority = a.priority;
  if (a.tags) o.tags = [...new Set([...(o.tags || []), ...a.tags])];
  return o;
}
function qbChips(ctx) {
  const c = [];
  if (ctx.listId && ctx.listId !== 'inbox') c.push(ic('list', 12) + ' ' + esc(typeof listLabel === 'function' ? listLabel(ctx.listId) : ctx.listId));
  if (ctx.due) c.push(ic('calendar', 12) + ' ' + esc(ctx.due === todayStr() ? 'Today' : ctx.due === ymd(addDays(new Date(), 1)) ? 'Tomorrow' : ctx.due));
  if (ctx.priority) c.push(ic('flag', 12) + ' ' + ['', 'Low', 'Medium', 'High'][ctx.priority]);
  for (const t of ctx.tags || []) c.push('#' + esc(t));
  return c.map(x => `<span class="qbp-c">${x}</span>`).join('');
}
function qbTask(it) {
  const ctx = qbCtx(it.b.arg || {});
  openModal(`<h3>${esc(it.b.name)}</h3><input id="qb-t" class="qbp-in" type="text" placeholder="What needs doing?  e.g. Call mum tomorrow 5pm #family !high" autocomplete="off" aria-label="Task"><div class="qbp-ch">${qbChips(ctx)}</div><p class="hint">Enter adds it. Shift + Enter adds it and keeps this box open for the next one.</p><div class="mact"><button data-m="no">Close</button><button class="pri" data-m="ok">Add</button></div>`, m => {
    const inp = $('#qb-t', m); if (inp && inp.focus) inp.focus();
    const add = keep => {
      const v = inp.value.trim(); if (!v) return; const t = quickAdd(v, ctx); renderSide(); renderMain(); toast('Added “' + t.title + '”');
      if (keep) { inp.value = ''; inp.focus(); } else closeModal();
    };
    m.onkeydown = e => { if (e.key === 'Enter' && e.target.id === 'qb-t') { e.preventDefault(); add(e.shiftKey); } };
    m.onclick = e => { const b = e.target.closest('[data-m]'); if (b) { if (b.dataset.m === 'ok') add(false); else closeModal(); } else if (e.target.classList.contains('mback')) closeModal(); };
  }, 'qbp');
}
// a command of the command palette, found by its name (not a task, note or person the palette also finds)
function qbCommand(label) { return (typeof paletteItems === 'function' ? paletteItems(label, true) : []).find(i => i.label === label && !['Task', 'Note', 'Contact', 'Template'].includes(i.hint)) || null; }
function qbRun(it) {
  const b = it.b, a = b.arg || {}, no = m => toast(m);
  if (b.act === 'task') return qbTask(it);
  if (b.act === 'note') { U.page = 'notes'; U.sel = null; render(); ACT.noteadd(); return; }
  if (b.act === 'timer') { pToggle(); if (U.page === 'focus') renderMain(); toast(P.run ? 'Focus timer started' : 'Focus timer paused'); return; }
  if (b.act === 'entry') { const s = qbSection(it, a.sec); if (!s) return no('That section is not here any more.'); skGoSec(s.id); xsEditEntry(S.csections.find(x => x.id === s.id) || s, null); return; }
  if (b.act === 'go') { const s = qbSection(it, a.sec); if (s) return skGoSec(s.id); if (!qbBuiltin(a.sec)) return no('That section is not here any more.'); return skGoSec(a.sec); }
  if (b.act === 'cmd') { const c = qbCommand(a.label); if (!c) return no('There is no command called “' + a.label + '”.'); if ($('#modal.on')) closeModal(); c.run(); }
}
// the actions Settings → Keyboard lists ("Quick button: …"), one per button
function qbDyn() {
  const q = qbNorm(S.settings && S.settings.qb); if (!q.on) return [];
  return qbItems().map(i => ({ id: 'qb.' + i.key, keys: [], label: 'Quick button: ' + i.b.name + (i.owner ? ' (' + i.owner.name + ')' : ''), cat: 'Quick buttons', group: 'Create', desc: qbWhat(i), run: () => { const n = qbItems().find(x => x.key === i.key); if (n) qbRun(n); } }));
}

/* ---------- dragging a free button ---------- */
let QBD = null;
function qbDown(e) {
  const b = e.target && e.target.closest ? e.target.closest('.qbn[data-qm=free]') : null; if (!b || (e.button || 0) > 0) return;
  const r = b.getBoundingClientRect(); QBD = { el: b, key: b.dataset.qb, sx: e.clientX, sy: e.clientY, l: r.left, t: r.top, w: r.width, h: r.height, moved: false, id: e.pointerId, x: 0, y: 0 };
  try { if (b.setPointerCapture) b.setPointerCapture(e.pointerId); } catch (err) { /* not supported: moving still works */ }
}
function qbMove(e) {
  const d = QBD; if (!d || e.pointerId !== d.id) return; const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
  if (!d.moved) { if (Math.hypot(dx, dy) < 6) return; d.moved = true; d.el.classList.add('drag'); }
  e.preventDefault && e.preventDefault();
  const W = Math.max(0, window.innerWidth - d.w), H = Math.max(0, window.innerHeight - d.h), x = Math.min(W, Math.max(0, d.l + dx)), y = Math.min(H, Math.max(0, d.t + dy));
  d.x = W ? x / W : 0; d.y = H ? y / H : 0; const st = d.el.style; st.left = x + 'px'; st.top = y + 'px'; st.right = 'auto'; st.bottom = 'auto'; st.margin = '0';
}
function qbUp(e) {
  const d = QBD; if (!d || (e && e.pointerId !== d.id)) return; QBD = null;
  try { if (d.el.releasePointerCapture) d.el.releasePointerCapture(d.id); } catch (err) { /* already released */ }
  if (!d.moved) return; QB.drag = Date.now(); d.el.classList.remove('drag'); qbSetPos(d.key, d.x, d.y); QB.sig = ''; qbPaint(); // (the click that ends a drag is ignored)
}
function qbNudge(e) { // Alt + arrows on a focused free button: the keyboard's way of moving it
  const b = e.target && e.target.closest ? e.target.closest('.qbn[data-qm=free]') : null; if (!b || !e.altKey || !/^Arrow(Left|Right|Up|Down)$/.test(e.key)) return false;
  e.preventDefault(); const r = b.getBoundingClientRect(), st = e.shiftKey ? 48 : 12, W = Math.max(0, window.innerWidth - r.width), H = Math.max(0, window.innerHeight - r.height);
  const x = Math.min(W, Math.max(0, r.left + (e.key === 'ArrowLeft' ? -st : e.key === 'ArrowRight' ? st : 0))), y = Math.min(H, Math.max(0, r.top + (e.key === 'ArrowUp' ? -st : e.key === 'ArrowDown' ? st : 0)));
  const key = b.dataset.qb; qbSetPos(key, W ? x / W : 0, H ? y / H : 0); QB.sig = ''; qbPaint(); const n = $$('#qb .qbn').find(z => z.dataset.qb === key); if (n && n.focus) n.focus(); return true;
}
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  document.addEventListener('pointerdown', qbDown); document.addEventListener('pointermove', qbMove); document.addEventListener('pointerup', qbUp); document.addEventListener('pointercancel', qbUp);
  document.addEventListener('click', e => {
    const b = e.target && e.target.closest ? e.target.closest('.qbn[data-qb]') : null; if (!b) return;
    if (Date.now() - QB.drag < 400) { e.preventDefault(); return; }
    const it = qbItems().find(i => i.key === b.dataset.qb); if (it) qbRun(it);
  });
  document.addEventListener('keydown', qbNudge);
  document.addEventListener('change', e => {
    const el = e.target; if (!el || !el.dataset) return;
    if (el.dataset.qbglobal !== undefined) { const q = qbNorm(S.settings.qb); q.on = !!el.checked; qbSet(q); qbRefresh(); return; }
    if (el.dataset.qbon) qbShow(el.dataset.qbon, !!el.checked);
  });
}
function qbShow(key, on) {
  const q = qbNorm(S.settings.qb), b = q.list.find(x => x.id === key);
  if (b) b.on = on; else if (/^[a-z0-9-]+:[a-z0-9-]+$/.test(key)) { const o = { ...(q.po[key] || {}) }; if (on) delete o.on; else o.on = false; if (Object.keys(o).length) q.po[key] = o; else delete q.po[key]; } else return;
  qbSet(q); qbRefresh();
}

/* ---------- Settings → Quick buttons ---------- */
function qbSettingsHtml() {
  const q = qbNorm(S.settings.qb), items = qbItems(true), mine = items.filter(i => !i.owner), theirs = items.filter(i => i.owner);
  const row = i => {
    const b = i.b, k = typeof skHintKey === 'function' ? skHintKey('qb.' + i.key) : '', c = b.color ? ` style="--qbc:${b.color};--qbt:${qbInk(b.color) || '#fff'}"` : '';
    return `<div class="ct-row qb-r${i.denied ? ' qb-off' : ''}"><label class="qb-sw"><input type="checkbox" data-qbon="${esc(i.key)}"${b.on ? ' checked' : ''} aria-label="Show “${esc(b.name)}” on the screen"></label><span class="qb-i"${c}>${qbIconHtml(b, 16)}</span>`
      + `<span class="qb-t"><b>${esc(b.name)}</b><small>${esc(qbWhat(i))} · ${esc(qbWhere(b))}${k && typeof skText === 'function' ? ' · key ' + esc(skText(k)) : ''}${i.owner ? ' · from ' + esc(i.owner.name) : ''}${i.denied ? ' · needs your permission (Sections &amp; packs)' : ''}</small></span>`
      + `<button type="button" class="ib" data-m="qbedit" data-id="${esc(i.key)}" aria-label="Edit “${esc(b.name)}”" title="Edit">${ic('pencil', 14)}</button>${i.owner ? '' : `<button type="button" class="ib" data-m="qbdel" data-id="${esc(i.key)}" aria-label="Remove “${esc(b.name)}”" title="Remove">${ic('trash', 14)}</button>`}</div>`;
  };
  return `<div id="qbsec"><h4 class="mh">Quick buttons</h4><p class="hint">Round buttons that float over every page and do one thing with one tap: add a task, start a note, add to one of your sections, start the timer, or run any command. A <b>sticky</b> button stays at the corner you choose here; a <b>free</b> button can be dragged anywhere at any time (when it has focus, Alt + the arrow keys moves it). Each one can have its own key in Keyboard.</p>`
    + `<label class="a11y-r tg"><span><b>Show quick buttons</b><small>Turning this off hides every button and switches off their keys. Your buttons are kept.</small></span><input type="checkbox" data-qbglobal${q.on ? ' checked' : ''}></label>`
    + (mine.length ? `<div class="ct-list">${mine.map(row).join('')}</div>` : '<p class="hint">You have no buttons of your own.</p>')
    + `<div class="ct-acts"><button type="button" class="btn sm" data-m="qbadd"${mine.length >= 12 ? ' disabled' : ''}>${ic('plus', 14)} Add a button…</button><button type="button" class="btn sm" data-m="qbreset">Back to the default</button><button type="button" class="btn sm" data-m="qbkeys">${ic('code', 14)} Choose keys…</button></div>`
    + (theirs.length ? `<h4 class="mh">From packs</h4><p class="hint">Buttons that packs you installed add. Hide or move any of them; a pack can only show a button while you allow it.</p><div class="ct-list">${theirs.map(row).join('')}</div>` : '') + `</div>`;
}
const qbRefresh = () => { const el = typeof $ === 'function' ? $('#qbsec') : null; if (el && el.parentNode) { const t = document.createElement('div'); t.innerHTML = qbSettingsHtml(); if (t.firstElementChild) el.replaceWith(t.firstElementChild); } };
function qbArgsHtml(act, a, own) {
  if (act === 'task') {
    return `<div class="two"><label>List<select id="qbe-list">${opts([['', 'The list you are in'], ...(S.lists || []).map(l => [l.id, typeof listLabel === 'function' ? listLabel(l.id) : l.name])], a.list || '')}</select></label>`
      + `<label>Due<select id="qbe-due">${opts([['', 'As the page says'], ['today', 'Today'], ['tomorrow', 'Tomorrow']], a.due || '')}</select></label></div>`
      + `<div class="two"><label>Priority<select id="qbe-prio">${opts([[0, 'None'], [1, 'Low'], [2, 'Medium'], [3, 'High']], a.priority || 0)}</select></label><label>Tags<input id="qbe-tags" value="${esc((a.tags || []).map(t => '#' + t).join(' '))}" placeholder="#home #errand" autocomplete="off"></label></div>`;
  }
  if (act === 'entry' || act === 'go') {
    const mine = (S.csections || []).filter(s => !(typeof pksHidden === 'function' && pksHidden(s))).map(s => [s.id, s.name]);
    const all = act === 'go' ? [...(typeof secsAll === 'function' ? secsAll() : []).filter(x => !mine.some(m => m[0] === x[0])).map(x => [x[0], x[1]]), ...mine] : mine;
    return all.length ? `<label>${act === 'entry' ? 'Section' : 'Open'}<select id="qbe-sec">${opts([['', 'Choose…'], ...all], a.sec || '')}</select></label>` : '<p class="hint">You have no sections yet. Make one first (Sections &amp; packs, or “New section” in the command palette).</p>';
  }
  if (act === 'cmd') {
    const cmds = (typeof paletteItems === 'function' ? paletteItems('', true) : []).filter(i => !['Task', 'Note', 'Contact', 'Template'].includes(i.hint)).map(i => i.label);
    return `<label>Command<input id="qbe-label" list="qbe-cmds" value="${esc(a.label || '')}" placeholder="Start typing a command…" autocomplete="off" spellcheck="false"></label><datalist id="qbe-cmds">${cmds.map(c => `<option value="${esc(c)}">`).join('')}</datalist><p class="hint">Any entry of the command palette (Ctrl + Shift + P): its name exactly as it is listed there.</p>`;
  }
  return `<p class="hint">${act === 'note' ? 'Starts a new note and puts the cursor in its title.' : 'Starts or pauses the focus timer.'}</p>`;
}
function qbEditOpen(key, draft) {
  const items = qbItems(true), it = key ? items.find(i => i.key === key) : null; if (key && !it) { openSettings('buttons'); return; }
  const owner = it && it.owner, mine = items.filter(i => !i.owner);
  const d = draft || (it ? { ...it.b, arg: { ...(it.b.arg || {}) } } : { id: '', name: 'Add task', icon: '', color: '', act: 'task', arg: {}, mode: 'sticky', anchor: 'br', ox: 18, oy: Math.min(600, 18 + 62 * mine.filter(i => i.b.anchor === 'br' && i.b.mode === 'sticky').length), size: 'md', on: true });
  const pos = qbPosNorm(S.settings.qbPos)[key || ''], back = () => { closeModal(); openSettings('buttons'); };
  const place = `<div class="two"><label>Behaviour<select id="qbe-mode">${opts([['sticky', 'Sticky: stays where you set it'], ['free', 'Free: drag it anywhere']], d.mode)}</select></label><label>Corner<select id="qbe-anchor">${opts(QB_ANCHORS, d.anchor)}</select></label></div>`
    + `<div class="two"><label>From the side (px)<input id="qbe-ox" type="number" min="0" max="600" value="${d.ox}"></label><label>From the edge (px)<input id="qbe-oy" type="number" min="0" max="600" value="${d.oy}"></label></div>`
    + `<p class="hint">A free button starts here and can be dragged from then on${pos ? '; it has been moved on this device.' : '.'}</p>${pos ? `<div class="mrow tight"><button type="button" class="btn sm" data-m="qbhome">Put it back here</button></div>` : ''}`;
  const own = owner ? `<p class="hint">${ic('package', 13)} This button comes from the pack “${esc(owner.name)}”. You can hide it or move it; the pack decides what it does.</p><b>${esc(d.name)}</b> <small>${esc(qbWhat({ b: d, owner }))}</small>`
    : `<label>Name<input id="qbe-name" maxlength="40" value="${esc(d.name)}" autocomplete="off"></label>`
    + `<div class="two"><div class="lbl">Icon<div class="mrow tight"><button type="button" class="btn sm" data-m="qbicon" aria-label="Choose an icon"><span class="qb-i">${qbIconHtml(d, 16)}</span> Choose…</button></div></div>`
    + `<div class="lbl">Colour<div class="mrow tight"><input type="color" id="qbe-col" value="${d.color || '#3b82f6'}" aria-label="Colour"><label class="chkl"><input type="checkbox" id="qbe-colauto"${d.color ? '' : ' checked'}> Match the theme</label></div></div></div>`
    + `<label>What it does<select id="qbe-act">${opts(qbActs(false).map(a => [a, ({ task: 'Add a task', note: 'Start a new note', entry: 'Add an entry to a section', timer: 'Start or pause the focus timer', go: 'Open a section', cmd: 'Run a command (anything in the command palette)' })[a]]), d.act)}</select></label><div id="qbe-args">${qbArgsHtml(d.act, d.arg || {})}</div>`
    + `<label>Size<select id="qbe-size">${opts([['sm', 'Small'], ['md', 'Medium'], ['lg', 'Large']], d.size)}</select></label>`;
  const read = () => {
    const g = id => { const e = $('#' + id); return e ? e.value : ''; }, o = { ...d, arg: { ...(d.arg || {}) } };
    o.mode = g('qbe-mode') === 'free' ? 'free' : 'sticky'; o.anchor = g('qbe-anchor') || d.anchor; o.ox = +g('qbe-ox'); o.oy = +g('qbe-oy'); const on = $('#qbe-on'); o.on = on ? !!on.checked : d.on;
    if (owner) return o;
    o.name = g('qbe-name'); o.act = g('qbe-act') || d.act; o.size = g('qbe-size') || d.size; const au = $('#qbe-colauto'); o.color = au && !au.checked ? g('qbe-col') : '';
    if (o.act === 'task') { o.arg = { list: g('qbe-list'), due: g('qbe-due'), priority: +g('qbe-prio'), tags: g('qbe-tags').split(/[\s,]+/).filter(Boolean) }; }
    else if (o.act === 'entry' || o.act === 'go') o.arg = { sec: g('qbe-sec') };
    else if (o.act === 'cmd') o.arg = { label: g('qbe-label').trim() }; else o.arg = {};
    return o;
  };
  openModal(`<h3>${it ? 'Edit button' : 'New button'}</h3><div class="form one">${own}<h4 class="mh">Position</h4>${place}<label class="chkl"><input type="checkbox" id="qbe-on"${d.on !== false ? ' checked' : ''}> Show it on the screen</label><p class="hint">Its key is chosen in Settings → Keyboard (“Quick button: …”). A hidden button still answers to its key.</p></div><div class="mact">${owner && ((S.settings.qb && S.settings.qb.po && S.settings.qb.po[key]) || pos) ? '<button data-m="qbpackreset">Use the pack’s choice</button>' : ''}<button data-m="no">Cancel</button><button class="pri" data-m="ok">Save</button></div>`, m => {
    m.onchange = e => { if (e.target.id === 'qbe-act') { const cur = read(); cur.arg = {}; const a = $('#qbe-args', m); if (a) a.innerHTML = qbArgsHtml(cur.act, cur.arg); } };
    m.onclick = e => {
      const b = e.target.closest('[data-m]'); if (!b) { if (e.target.classList.contains('mback')) back(); return; } const a = b.dataset.m;
      if (a === 'no') return back();
      if (a === 'qbicon') { const cur = read(); pickIcon(cur.icon || '', cur.color || 'var(--acc)', 'Choose an icon').then(v => { if (v !== null) cur.icon = v; qbEditOpen(key, cur); }); return; }
      if (a === 'qbhome') { const p = qbPosNorm(S.settings.qbPos); delete p[key]; S.settings.qbPos = p; save(); QB.sig = ''; qbPaint(); return qbEditOpen(key, read()); }
      if (a === 'qbpackreset') { const q = qbNorm(S.settings.qb); delete q.po[key]; const p = qbPosNorm(S.settings.qbPos); delete p[key]; S.settings.qbPos = p; qbSet(q); return back(); }
      if (a === 'ok') {
        const o = read(), q = qbNorm(S.settings.qb);
        if (owner) { const po = { ...(q.po[key] || {}) }; po.mode = o.mode; po.anchor = o.anchor; po.ox = o.ox; po.oy = o.oy; if (o.on) delete po.on; else po.on = false; q.po[key] = po; qbSet(q); return back(); }
        if ((o.act === 'entry' || o.act === 'go') && !o.arg.sec) return toast(o.act === 'entry' ? 'Choose the section it should add to.' : 'Choose the section it should open.');
        if (o.act === 'cmd' && !o.arg.label) return toast('Type the name of a command.');
        if (o.act === 'cmd' && !qbCommand(o.arg.label)) return toast('There is no command called “' + o.arg.label + '”. Pick one from the list.');
        const c = qbClean(o, false); if (!c) return toast('That button is not complete.');
        const i = q.list.findIndex(x => x.id === d.id); if (!d.id) c.id = 'b' + Date.now().toString(36).slice(-8); else c.id = d.id;
        if (i < 0) { if (q.list.length >= 12) return toast('Twelve buttons is the limit. Remove one first.'); q.list.push(c); } else q.list[i] = c;
        qbSet(q); return back();
      }
    };
  }, 'qbe');
}
// the Settings window's own clicks (main.js calls this before its own list)
function qbSettingsAct(a, b) {
  if (a === 'qbadd') { closeModal(); qbEditOpen(null); return true; }
  if (a === 'qbedit') { closeModal(); qbEditOpen(b.dataset.id); return true; }
  if (a === 'qbdel') {
    const q = qbNorm(S.settings.qb), i = q.list.findIndex(x => x.id === b.dataset.id); if (i < 0) return true; const gone = q.list[i], was = JSON.parse(JSON.stringify(q));
    q.list.splice(i, 1); qbSet(q); qbRefresh();
    toast(`Removed “${gone.name}”`, { label: 'Undo', fn: () => { qbSet(was); qbRefresh(); } }); return true;
  }
  if (a === 'qbreset') { const was = JSON.parse(JSON.stringify(qbNorm(S.settings.qb))); qbSet(qbDefault()); qbRefresh(); toast('Back to the default button', { label: 'Undo', fn: () => { qbSet(was); qbRefresh(); } }); return true; }
  if (a === 'qbkeys') { if (typeof prefTab === 'function') { prefTab('keys'); const sq = $('#sk-find'); if (sq) { sq.value = 'Quick button'; const el = $('#sk-ed'); if (el && typeof skEditorHtml === 'function') el.innerHTML = skEditorHtml('Quick button'); } } return true; }
  return false;
}
