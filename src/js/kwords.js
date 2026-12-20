/* OpenTick kwords: the words a task is typed from ("Pay rent tomorrow 9am !high #bills ~Personal every month") get colours as you type, and you can make
   keywords of your own ("urgent" sets high priority and today's date; "hw:" makes a homework task).

   parseQuick (core.js) reports where each word was found (o.spans) and runs the custom keywords (kwTake below) before the built-in ones.
   Everything here is a function declaration or a `var`, because core.js (which calls kwNorm while it loads) is read before this file. */

function kwKinds() {
  return [['date', 'Date', 'The day it is due'], ['time', 'Time', 'The time of day'], ['dur', 'Length', 'How long it takes ("for 30m")'], ['prio', 'Priority', '!high, !med, !low'],
    ['tag', 'Tag', '#tag'], ['list', 'List', '~List'], ['class', 'Class', '@maths'], ['repeat', 'Repeat', 'every week, daily'], ['contact', 'Person', '+anna'], ['kind', 'Type', '/exam, /homework'], ['custom', 'Your keyword', 'Keywords you made']];
}
/* ---------- the saved setting: S.settings.kw = { on, legend, colors: { kind: '#rrggbb' }, words: [ { id, name, on, trig: { k, t }, set: {...} } ] } ---------- */
function kwNorm(v) {
  const o = v && typeof v === 'object' ? v : {}, colors = {};
  for (const [k] of kwKinds()) { const c = o.colors && o.colors[k]; if (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)) colors[k] = c.toLowerCase(); }
  const seen = new Set(), words = [];
  for (const w of Array.isArray(o.words) ? o.words : []) { const n = kwWordNorm(w); if (n && !seen.has(n.id) && words.length < 60) { seen.add(n.id); words.push(n); } }
  return { on: o.on !== false, legend: o.legend !== false, colors, words };
}
function kwWordNorm(w) {
  if (!w || typeof w !== 'object' || !w.trig || typeof w.trig !== 'object') return null;
  const k = ['word', 'hash', 'bang', 'slash', 'colon', 'regex'].includes(w.trig.k) ? w.trig.k : null, t = typeof w.trig.t === 'string' ? w.trig.t.trim().slice(0, 200) : '';
  if (!k || !t) return null;
  if (k === 'regex' ? !kwSafeRegex(t) : !/^[\p{L}\p{N}_-]{1,40}$/u.test(t)) return null;
  const s = w.set && typeof w.set === 'object' ? w.set : {}, set = {}, str = (x, n) => (typeof x === 'string' ? x.trim().slice(0, n) : '');
  if (Number.isInteger(+s.prio) && s.prio !== '' && s.prio != null && +s.prio >= 0 && +s.prio <= 3) set.prio = +s.prio;
  if (str(s.due, 40) && kwDue(str(s.due, 40), new Date(2026, 0, 5))) set.due = str(s.due, 40).toLowerCase();
  if (/^([01]\d|2[0-3]):[0-5]\d$/.test(str(s.time, 5))) set.time = s.time;
  if (Number.isInteger(+s.dur) && +s.dur >= 1 && +s.dur <= 1440) set.dur = +s.dur;
  const tags = (Array.isArray(s.tags) ? s.tags : []).map(x => str(x, 40).toLowerCase().replace(/^#/, '').replace(/[^\w-]+/g, '')).filter(Boolean).slice(0, 10); if (tags.length) set.tags = [...new Set(tags)];
  if (str(s.list, 80)) set.list = str(s.list, 80);
  if (str(s.cls, 80)) set.cls = str(s.cls, 80);
  if (['daily', 'weekdays', 'weekly', 'monthly', 'yearly'].includes(s.repeat)) set.repeat = s.repeat;
  if (s.kind === 'homework' || s.kind === 'exam') set.kind = s.kind;
  if (str(s.notes, 500)) set.notes = str(s.notes, 500);
  const contacts = (Array.isArray(s.contacts) ? s.contacts : []).map(x => str(x, 60)).filter(Boolean).slice(0, 5); if (contacts.length) set.contacts = contacts;
  if (s.cf && typeof s.cf === 'object') { const cf = {}; let n = 0; for (const [id, val] of Object.entries(s.cf)) { if (n >= 20 || !/^[\w-]{1,40}$/.test(id)) continue; if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') { cf[id] = typeof val === 'string' ? val.slice(0, 200) : val; n++; } } if (n) set.cf = cf; }
  return { id: /^[\w-]{1,24}$/.test(w.id) ? String(w.id) : 'kw-' + Math.random().toString(36).slice(2, 8), name: str(w.name, 60) || t, on: w.on !== false, trig: { k, t }, set };
}
/* A pattern you write yourself must not be able to hang the app: a short one, no back-references or look-behind, and no repeated group that holds a repeat or a choice
   (the shapes that can take exponential time), then it is timed on nasty input before it is accepted. Returns the pattern or null. */
function kwSafeRegex(src) {
  src = String(src || ''); if (!src || src.length > 120) return null;
  if (/\\[1-9k]|\(\?<[=!]|\(\?<\w/.test(src)) return null;
  const c = src.replace(/\\./g, '__').replace(/\[(?:[^\]\\]|\\.)*\]/g, 'X'), st = [];
  for (let i = 0; i < c.length; i++) {
    if (c[i] === '(') st.push(i);
    else if (c[i] === ')') { const a = st.pop(); if (a == null) return null; if (/^[*+{]/.test(c.slice(i + 1, i + 2)) && /[*+{|]/.test(c.slice(a + 1, i))) return null; }
  }
  if (st.length) return null;
  let re; try { re = new RegExp('(?:' + src + ')', 'iu'); } catch (e) { return null; }
  const t0 = Date.now();
  for (const probe of ['a'.repeat(60) + '!', ' '.repeat(80), '-'.repeat(60) + 'x', ('ab ').repeat(40)]) re.test(probe);
  return Date.now() - t0 > 30 ? null : src;
}
/* "today", "tomorrow", "+3d", "+2w", "+1m", "next monday", "friday", "next week", "end of week", "end of month", "2026-12-31" -> a date, or null */
function kwDue(s, base) {
  s = String(s || '').trim().toLowerCase(); let m;
  if (/^\d{4}-\d\d-\d\d$/.test(s)) return s;
  if (s === 'today') return ymd(base); if (s === 'tomorrow') return ymd(addDays(base, 1));
  if ((m = /^\+(\d{1,3})\s*(d|w|m)$/.exec(s))) { const n = +m[1]; if (m[2] === 'm') { const b = new Date(base); b.setMonth(b.getMonth() + n); return ymd(b); } return ymd(addDays(base, m[2] === 'w' ? 7 * n : n)); }
  if (s === 'next week') return ymd(addDays(base, ((8 - base.getDay()) % 7) || 7));
  if (s === 'end of week') return ymd(addDays(base, (7 - base.getDay()) % 7));
  if (s === 'end of month') return ymd(new Date(base.getFullYear(), base.getMonth() + 1, 0));
  if ((m = /^(?:next\s+|on\s+)?(sun|mon|tue|wed|thu|fri|sat)[a-z]*$/.exec(s))) { let n = ({ sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 }[m[1]] - base.getDay() + 7) % 7; if (n === 0) n = 7; return ymd(addDays(base, n)); }
  return null;
}
var KW_RE = {}; // compiled triggers (kept out of the saved setting)
function kwTrigRe(trig) {
  const key = trig.k + '\u0001' + trig.t; if (KW_RE[key]) return KW_RE[key];
  const e = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), t = trig.t;
  const src = { word: '\\s(' + e(t) + ')(?=\\s)', hash: '\\s#(' + e(t) + ')(?=\\s)', bang: '\\s!(' + e(t) + ')(?=\\s)', slash: '\\s\\/(' + e(t) + ')(?=\\s)', colon: '\\s(' + e(t) + '):(?=\\s)', regex: '\\s(?:' + t + ')(?=\\s)' }[trig.k];
  try { return (KW_RE[key] = new RegExp(src, 'giu')); } catch (x) { return (KW_RE[key] = null); }
}
function kwApply(o, set, base, ctx, lists) {
  if (set.prio != null) o.priority = set.prio;
  if (set.due) { const d = kwDue(set.due, base); if (d) o.due = d; }
  if (set.time) o.time = set.time;
  if (set.dur) o.dur = set.dur;
  for (const t of set.tags || []) if (!o.tags.includes(t)) o.tags.push(t);
  if (set.list && lists) { const k = set.list.toLowerCase().replace(/\s+/g, ''), l = lists.find(x => x.name.toLowerCase().replace(/\s+/g, '') === k); if (l) o.listId = l.id; }
  if (set.cls && ctx && ctx.subjects) { const c = classByToken(ctx.subjects, set.cls); if (c) o.subjectId = c.id; }
  if (set.repeat) o.repeat = { ...REPS[set.repeat] };
  if (set.kind) o.kind = set.kind;
  if (set.notes) o.notes = (o.notes ? o.notes + '\n' : '') + set.notes;
  for (const n of set.contacts || []) { const c = typeof ctByToken === 'function' && ctx ? ctByToken(ctx.contacts, n) : null; if (c && !o.contactIds.includes(c.id)) o.contactIds.push(c.id); }
  if (set.cf) o.cf = { ...(o.cf || {}), ...set.cf };
}
// called by parseQuick before its own rules, so a custom word wins over a built-in one it overlaps ("#urgent" is a keyword, not just a tag)
function kwTake(take, o, base, ctx, lists, words) {
  const k = words ? { on: true, words } : (typeof S !== 'undefined' && S && S.settings && S.settings.kw); if (!k || k.on === false || !k.words || !k.words.length) return;
  for (const w of k.words) {
    if (!w.on) continue; const re = kwTrigRe(w.trig); if (!re) continue;
    take(re, m => { if (/\s/.test(m[0].slice(1))) return false; kwApply(o, w.set, base, ctx, lists); }, 'custom');
  }
}
// what a custom keyword can add beyond the parsed fields: a note line and custom-field values (a plain task has no other place for them)
function kwExtras(t, p) {
  if (!p || !p.cf) return t;
  if (typeof cfSet === 'function') for (const [id, v] of Object.entries(p.cf)) cfSet(t, id, v);
  else t.cf = { ...(t.cf || {}), ...p.cf };
  return t;
}
// what a sentence will become, for the live tester and the tooltip: the parsed pieces as short labels
function kwReading(text, words) {
  const ctx = { subjects: typeof scOf === 'function' ? scOf('subject') : [], contacts: S.contacts }, o = parseQuick(String(text), S.lists, new Date(), ctx, words), out = [];
  if (o.due) out.push(['date', 'Due ' + fmtDate(o.due)]); if (o.time) out.push(['time', 'at ' + fmtTime(o.time)]); if (o.dur) out.push(['dur', fmtDur(o.dur)]);
  if (o.priority) out.push(['prio', ['', 'Low', 'Medium', 'High'][o.priority] + ' priority']); for (const t of o.tags) out.push(['tag', '#' + t]);
  if (o.listId) { const l = S.lists.find(x => x.id === o.listId); if (l) out.push(['list', 'List ' + l.name]); }
  if (o.repeat) out.push(['repeat', repeatLabel(o.repeat)]); if (o.kind) out.push(['kind', o.kind === 'exam' ? 'Exam' : 'Homework']);
  if (o.subjectId) { const c = (ctx.subjects || []).find(x => x.id === o.subjectId); if (c) out.push(['class', c.name]); }
  if (o.contactIds.length) out.push(['contact', o.contactIds.length + ' person']); if (o.notes) out.push(['custom', 'Note: ' + o.notes.slice(0, 40)]);
  if (o.cf) out.push(['custom', Object.keys(o.cf).length + ' custom field(s)']);
  return { title: o.title, chips: out, o };
}

/* ---------- colours ---------- */
var KW_HUES = { date: '#2f7de1', time: '#12a58c', dur: '#b9770e', prio: '#e0443c', tag: '#8b55e0', list: '#d2691e', class: '#d6338a', repeat: '#3c9a2b', remind: '#c9561a', contact: '#1296c4', custom: '#d81b73' };
function kwRgbOf(css) { // any CSS colour (also var(--x) and color-mix) -> [r, g, b], through the browser's own resolution
  try {
    const e = document.createElement('span'); e.style.cssText = 'position:absolute;visibility:hidden;color:' + css; document.body.appendChild(e); const c = getComputedStyle(e).color; e.remove();
    let m = /^rgba?\(([^)]+)\)/.exec(c); if (m) { const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2]]; }
    m = /^color\(srgb ([^)]+)\)/.exec(c); if (m) { const p = m[1].split(/[ \/]+/).filter(Boolean).map(Number); return [p[0] * 255, p[1] * 255, p[2] * 255]; }
  } catch (e) { /* no page yet */ }
  return null;
}
function kwLum(c) { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); }
function kwContrast(a, b) { const x = kwLum(a), y = kwLum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
function kwMix(a, b, t) { return [0, 1, 2].map(i => a[i] + (b[i] - a[i]) * t); }
function kwHex(c) { return '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join(''); }
/* The default colour of each kind, worked out for the theme in use: the hue is moved towards white (dark themes) or black (light ones) just far enough to read
   at about 5:1 over the box it sits in (and the sidebar and hover colours), tint included. A theme can still set --kw-<kind> itself; a person's own pick (--kw-<kind>-u) wins over both. */
function kwAdapt() {
  try {
    const root = document.documentElement; if (!root || !root.style) return;
    const bgs = ['var(--bg)', 'var(--card)', 'var(--side)', 'var(--hover)'].map(kwRgbOf).filter(Boolean); if (!bgs.length) return;
    // glass panes are translucent and lit: what is under a word can be lighter (on a dark glass) or darker than the plain surface colours, so the words must also read on those
    if (/^glass/.test(root.getAttribute('data-theme') || '')) { const tx = kwRgbOf('var(--text)'); if (tx) for (const b of bgs.slice()) bgs.push(kwMix(b, tx, 0.3)); }
    const target = kwLum(bgs[0]) < 0.4 ? [255, 255, 255] : [0, 0, 0];
    for (const k of Object.keys(KW_HUES)) {
      const base = kwRgbOf(KW_HUES[k]); let out = base;
      for (let t = 0; t <= 1.0001; t += 0.04) { out = kwMix(base, target, t); if (bgs.every(b => kwContrast(out, kwMix(b, out, 0.14)) >= 5.2)) break; }
      root.style.setProperty('--kw-' + k + '-d', kwHex(out));
    }
  } catch (e) { /* the CSS defaults apply */ }
}
function kwPaint() { // the person's own colours go on the page (a separate variable, so a theme's own --kw-* is never lost), and the defaults follow the theme
  const r = document.documentElement; if (!r || !r.style) return; const c = (S.settings.kw && S.settings.kw.colors) || {};
  kwAdapt();
  for (const [k] of kwKinds()) { if (c[k]) r.style.setProperty('--kw-' + k + '-u', c[k]); else r.style.removeProperty('--kw-' + k + '-u'); }
}
/* the sentence as HTML with each recognised word wrapped in its kind's colour */
function kwMirrorHtml(text, spans) {
  let out = '', at = 0;
  for (const sp of (spans || []).slice().sort((a, b) => a.s - b.s)) { if (sp.s < at || sp.e > text.length) continue; out += esc(text.slice(at, sp.s)) + `<span class="kw kw-${sp.kind}">${esc(text.slice(sp.s, sp.e))}</span>`; at = sp.e; }
  return out + esc(text.slice(at)) + (text.endsWith('\n') ? ' ' : '');
}
function kwSpansOf(text) {
  try { return parseQuick(text, S.lists, new Date(), { subjects: typeof scOf === 'function' ? scOf('subject') : [], contacts: S.contacts }).spans.slice().sort((a, b) => a.s - b.s); } catch (e) { return []; }
}
// a multi-line box ("Add from text"): each line is read on its own, after any list marker or checkbox
function kwSpansLines(text) {
  const out = []; let off = 0;
  for (const line of text.split('\n')) {
    const lead = (/^\s*(?:[-*+]\s+)?(?:\[[ xX-]\]\s*)?/.exec(line) || [''])[0].length;
    for (const sp of kwSpansOf(line.slice(lead))) out.push({ s: off + lead + sp.s, e: off + lead + sp.e, kind: sp.kind });
    off += line.length + 1;
  }
  return out;
}

/* ---------- the highlight layer: a mirror of the text, drawn above the real input (which keeps all of its behaviour and its accessibility) ---------- */
var KW_SEL = '#add,.kadd,.tradd,.caladd,.qadd,#sl-tadd,#tt-sheet-add,#qb-t,#wg-add,.kw-in,.kw-ta';
var KW_ATT = new Set(), KW_RAF = 0, KW_TICK = 0, KW_TIP = null;
function kwOn() { try { return !!(S.settings.kw && S.settings.kw.on !== false) && typeof document !== 'undefined' && !(window.matchMedia && matchMedia('(forced-colors: active)').matches); } catch (e) { return false; } }
function kwLayer() {
  let l = document.getElementById('kw-layer');
  if (!l) { l = document.createElement('div'); l.id = 'kw-layer'; l.setAttribute('aria-hidden', 'true'); document.body.appendChild(l); }
  return l;
}
function kwStyleCopy(el) {
  const cs = getComputedStyle(el), m = el._kw.mir, ta = el.tagName === 'TEXTAREA';
  for (const p of ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing', 'wordSpacing', 'textTransform', 'textIndent', 'lineHeight', 'direction', 'textAlign', 'tabSize',
    'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderRadius']) m.style[p] = cs[p];
  m.style.boxSizing = 'border-box'; const ws = ta ? cs.whiteSpace : 'pre'; m.style.whiteSpace = ws; m.style.overflowWrap = ta ? cs.overflowWrap : 'normal'; m.style.wordBreak = ta ? cs.wordBreak : 'normal'; m.style.alignItems = ta ? 'flex-start' : 'center';
  el._kw.inner.style.maxWidth = ta && ws !== 'pre' && ws !== 'nowrap' ? '100%' : 'none'; // a box that wraps its lines wraps the copy at the same width; one that scrolls sideways does not
  el._kw.bx = (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.borderRightWidth) || 0); // (a box with a scroll bar wraps its text narrower than its outer width)
  if (!el._kw.color && cs.color !== 'rgba(0, 0, 0, 0)') el._kw.color = cs.color;
  m.style.color = el._kw.color || 'var(--text)'; el.style.caretColor = el._kw.color || '';
  el._kw.clip = []; for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) { const o = getComputedStyle(p); if (/(auto|scroll|hidden|clip)/.test(o.overflowX + o.overflowY)) el._kw.clip.push(p); }
}
function kwAttach(el) {
  if (el._kw || !kwOn() || !el.isConnected) return;
  const mir = document.createElement('div'), inner = document.createElement('span'); mir.className = 'kw-m'; mir.appendChild(inner); kwLayer().appendChild(mir);
  el._kw = { mir, inner, v: null, box: '', color: '', clip: [] }; el.classList.add('kw-on'); KW_ATT.add(el);
  try { kwStyleCopy(el); } catch (e) { kwDetach(el); return; }
  el.addEventListener('focus', () => { try { kwStyleCopy(el); } catch (e) { /* keep what it had */ } }); // a focus ring or a theme change may have moved the padding
  kwTick();
}
function kwDetach(el) {
  if (!el._kw) return; el._kw.mir.remove(); el.classList.remove('kw-on'); el.style.caretColor = ''; KW_ATT.delete(el); delete el._kw;
}
function kwTipHide() { if (KW_TIP) KW_TIP.hidden = true; }
function kwFrame() {
  KW_RAF = 0; KW_TICK++;
  for (const el of [...KW_ATT]) {
    if (!el.isConnected || !kwOn()) { kwDetach(el); continue; }
    const k = el._kw, r = el.getBoundingClientRect(), ta = el.tagName === 'TEXTAREA';
    let vis = r.width > 4 && r.height > 4 && getComputedStyle(el).visibility !== 'hidden';
    if (vis && KW_TICK % 6 === 0) { const cx = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), cy = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2)), top = document.elementFromPoint(cx, cy); k.covered = !(top === el || (top && (el.contains(top) || top.contains(el) && !top.matches('body,html,main,#main')))); }
    if (vis && k.covered) vis = false;
    let clip = '';
    if (vis) { // the part of the box that is not scrolled out of a panel it sits in
      let L = r.left, T = r.top, R = r.right, B = r.bottom;
      for (const p of k.clip) { const q = p.getBoundingClientRect(); L = Math.max(L, q.left); T = Math.max(T, q.top); R = Math.min(R, q.right); B = Math.min(B, q.bottom); }
      if (R - L < 2 || B - T < 2) vis = false; else clip = `inset(${T - r.top}px ${r.right - R}px ${r.bottom - B}px ${L - r.left}px)`;
    }
    const box = vis ? `${r.left}|${r.top}|${r.width}|${r.height}|${ta ? el.clientWidth : 0}|${clip}` : 'x';
    if (box !== k.box) { k.box = box; const s = k.mir.style; if (!vis) s.display = 'none'; else { s.display = 'flex'; s.left = r.left + 'px'; s.top = r.top + 'px'; s.width = (ta ? el.clientWidth + k.bx : r.width) + 'px'; s.height = r.height + 'px'; s.clipPath = clip || 'none'; } }
    const v = el.value; if (v !== k.v || k.sx !== el.scrollLeft || k.sy !== el.scrollTop) {
      if (v !== k.v) { k.v = v; k.inner.innerHTML = kwMirrorHtml(v, ta ? (el.classList.contains('kw-ta') ? kwSpansLines(v) : kwSpansOf(v)) : kwSpansOf(v)); }
      k.sx = el.scrollLeft; k.sy = el.scrollTop; k.inner.style.transform = `translate(${-k.sx}px, ${-k.sy}px)`;
      if (document.activeElement === el) kwTipShow(el, v);
    }
  }
  if (KW_ATT.size) KW_RAF = requestAnimationFrame(kwFrame);
}
function kwTick() { if (!KW_RAF && KW_ATT.size && typeof requestAnimationFrame === 'function') KW_RAF = requestAnimationFrame(kwFrame); }
// a small "this is how it was read" strip under the box while it has the focus
function kwTipShow(el, v) {
  if (!(S.settings.kw && S.settings.kw.legend !== false) || !v.trim() || el.tagName === 'TEXTAREA') return kwTipHide();
  const rd = kwReading(v), chips = rd.chips.slice(0, 8); if (!chips.length) return kwTipHide();
  if (!KW_TIP) { KW_TIP = document.createElement('div'); KW_TIP.className = 'kw-tip'; kwLayer().appendChild(KW_TIP); }
  KW_TIP.innerHTML = chips.map(([k, t]) => `<span class="kw kw-${k}">${esc(t)}</span>`).join('');
  const r = el.getBoundingClientRect(), below = r.bottom + 46 < innerHeight; KW_TIP.hidden = false;
  KW_TIP.style.left = Math.max(6, Math.min(r.left, innerWidth - 240)) + 'px'; KW_TIP.style.top = below ? r.bottom + 6 + 'px' : 'auto'; KW_TIP.style.bottom = below ? 'auto' : innerHeight - r.top + 6 + 'px'; KW_TIP.style.maxWidth = Math.max(180, r.width) + 'px';
}
if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('focusin', e => { const el = e.target; if (el && el.matches && el.matches(KW_SEL) && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) kwAttach(el); });
  document.addEventListener('focusout', e => { if (e.target && e.target._kw) kwTipHide(); });
}

/* ---------- Settings → Tasks & input → Keywords ---------- */
function kwPresets() {
  return [
    { id: 'p-urgent', name: 'urgent', on: true, trig: { k: 'word', t: 'urgent' }, set: { prio: 3, due: 'today' } },
    { id: 'p-wait', name: 'wait', on: true, trig: { k: 'word', t: 'wait' }, set: { tags: ['waiting'] } },
    { id: 'p-hw', name: 'hw:', on: true, trig: { k: 'colon', t: 'hw' }, set: { kind: 'homework', due: 'tomorrow' } },
    { id: 'p-eow', name: 'eow', on: true, trig: { k: 'word', t: 'eow' }, set: { due: 'end of week' } },
    { id: 'p-quick', name: 'quick', on: true, trig: { k: 'word', t: 'quick' }, set: { dur: 15 } },
  ];
}
function kwTrigText(t) { return { word: t.t, hash: '#' + t.t, bang: '!' + t.t, slash: '/' + t.t, colon: t.t + ':', regex: '/' + t.t + '/' }[t.k]; }
function kwSetText(s) {
  const p = [];
  if (s.prio != null) p.push(['No priority', 'Low priority', 'Medium priority', 'High priority'][s.prio]); if (s.due) p.push('due ' + s.due); if (s.time) p.push('at ' + s.time); if (s.dur) p.push(s.dur + ' min');
  if (s.tags) p.push(s.tags.map(x => '#' + x).join(' ')); if (s.list) p.push('list ' + s.list); if (s.cls) p.push('class ' + s.cls); if (s.repeat) p.push('repeats ' + s.repeat); if (s.kind) p.push(s.kind);
  if (s.notes) p.push('note'); if (s.contacts) p.push('with ' + s.contacts.join(', ')); if (s.cf) p.push(Object.keys(s.cf).length + ' field value(s)');
  return p.join(' · ') || 'does nothing yet';
}
function kwSettingsHtml() {
  const k = S.settings.kw || kwNorm(), eg = 'Call mum tomorrow 5pm !high #family for 20m';
  return `<p class="hint">Words you type when you add a task (a date, a time, <b>!high</b>, <b>#tag</b>, <b>~List</b>…) are coloured as you type, so you can see how they were read. The colours follow your theme; change them here, or let a theme set them.</p>
<div class="mrow tight"><label class="chkl"><input type="checkbox" data-kwf="on"${k.on !== false ? ' checked' : ''}> Colour the keywords while typing</label><label class="chkl"><input type="checkbox" data-kwf="legend"${k.legend !== false ? ' checked' : ''}> Show how a task was read under the box</label></div>
<div class="kw-cols">${kwKinds().map(([id, name, hint]) => `<div class="kw-col"><span class="kw kw-${id}" title="${esc(hint)}">${esc(name)}</span><input type="color" data-kwc="${id}" value="${esc(k.colors[id] || kwCurrent(id))}" aria-label="Colour for ${esc(name)}"><button type="button" class="btn sm ghost" data-kwreset="${id}"${k.colors[id] ? '' : ' disabled'}>Reset</button></div>`).join('')}</div>
<h4 class="mh">Your own keywords</h4><p class="hint">A keyword is a word you type that fills in fields for you. Type <b>urgent</b> and it sets high priority and today. Works in every place you add a task, including Quick add.</p>
<div class="kw-words" id="kw-list">${k.words.length ? k.words.map(w => `<div class="kw-row${w.on ? '' : ' off'}" data-kwid="${esc(w.id)}"><label class="chkl"><input type="checkbox" data-kwon="${esc(w.id)}"${w.on ? ' checked' : ''} aria-label="Use ${esc(w.name)}"></label><span class="kw kw-custom">${esc(kwTrigText(w.trig))}</span><span class="kw-set">${esc(kwSetText(w.set))}</span><span class="kw-act"><button type="button" class="btn sm ghost" data-kwedit="${esc(w.id)}">Edit</button><button type="button" class="btn sm ghost" data-kwdel="${esc(w.id)}" aria-label="Delete ${esc(w.name)}">${ic('trash', 14)}</button></span></div>`).join('') : '<p class="hint">No keywords yet. Add one, or start from an example.</p>'}</div>
<div class="mrow"><button type="button" class="btn sm" data-kwadd>${ic('plus', 14)} New keyword</button><button type="button" class="btn sm ghost" data-kwex>Add the examples</button><button type="button" class="btn sm ghost" data-kwexp>Export</button><button type="button" class="btn sm ghost" data-kwimp>Import</button></div>
<div id="kw-edit"></div>
<h4 class="mh">Try it</h4><label class="kw-try"><input type="text" id="kw-test" class="kw-in" value="${esc(eg)}" autocomplete="off" aria-label="Type a sentence to see how it is read"></label><div id="kw-read" class="kw-read" aria-live="polite"></div>`;
}
function kwCurrent(kind) { // the colour in use right now (a theme's, or the default) as #rrggbb for the colour box
  const c = kwRgbOf(`var(--kw-${kind}-u, var(--kw-${kind}))`); return c ? kwHex(c) : '#888888';
}
function kwSave(mut) { const k = kwNorm(S.settings.kw); mut(k); S.settings.kw = kwNorm(k); save(); kwPaint(); }
function kwEditHtml(w) {
  const t = w.trig, s = w.set, lists = S.lists.map(l => l.name);
  return `<div class="kw-ed" data-kwe="${esc(w.id)}"><div class="form">
<label>Name<input data-kwe-name value="${esc(w.name)}" maxlength="60" placeholder="e.g. urgent"></label>
<label>You type<span class="kw-trig"><select data-kwe-k aria-label="Kind of trigger">${[['word', 'a word'], ['hash', '#word'], ['bang', '!word'], ['slash', '/word'], ['colon', 'word:'], ['regex', 'a pattern (advanced)']].map(([v, n]) => `<option value="${v}"${t.k === v ? ' selected' : ''}>${n}</option>`).join('')}</select><input data-kwe-t value="${esc(t.t)}" maxlength="${t.k === 'regex' ? 120 : 40}" placeholder="urgent" aria-label="The word"></span></label>
<label>Priority<select data-kwe-prio><option value="">Leave as is</option>${['None', 'Low', 'Medium', 'High'].map((n, i) => `<option value="${i}"${s.prio === i ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
<label>Due date<input data-kwe-due value="${esc(s.due || '')}" placeholder="today, tomorrow, +3d, next monday, end of month" list="kw-dues"></label>
<label>Time<input data-kwe-time type="time" value="${esc(s.time || '')}"></label>
<label>Length (minutes)<input data-kwe-dur type="number" min="1" max="1440" value="${s.dur || ''}"></label>
<label>Tags<input data-kwe-tags value="${esc((s.tags || []).join(' '))}" placeholder="waiting work"></label>
<label>List<input data-kwe-list value="${esc(s.list || '')}" placeholder="a list's name" list="kw-lists"></label>
<label>Repeats<select data-kwe-repeat><option value="">No</option>${['daily', 'weekdays', 'weekly', 'monthly', 'yearly'].map(v => `<option value="${v}"${s.repeat === v ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
<label>Type<select data-kwe-kind><option value="">Ordinary task</option><option value="homework"${s.kind === 'homework' ? ' selected' : ''}>Homework</option><option value="exam"${s.kind === 'exam' ? ' selected' : ''}>Exam</option></select></label>
<label>Class<input data-kwe-cls value="${esc(s.cls || '')}" placeholder="a class's name"></label>
<label>Add to the notes<input data-kwe-notes value="${esc(s.notes || '')}" maxlength="500"></label>
${typeof cfDefs === 'function' ? kwFieldsHtml(s) : ''}
</div><datalist id="kw-dues"><option value="today"><option value="tomorrow"><option value="+3d"><option value="+1w"><option value="next monday"><option value="end of week"><option value="end of month"></datalist><datalist id="kw-lists">${lists.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
<div class="mrow"><button type="button" class="btn sm primary" data-kwe-save>Save keyword</button><button type="button" class="btn sm ghost" data-kwe-cancel>Cancel</button><span class="hint" id="kw-msg" role="status"></span></div></div>`;
}
function kwFieldsHtml(s) { // sets a custom field (cfields.js) to a fixed value
  const defs = cfDefs('task') || []; if (!defs.length) return '';
  return `<div class="lbl">Set a custom field${defs.map(d => `<label class="kw-cf">${esc(d.name)}<input data-kwe-cf="${esc(d.id)}" value="${esc(s.cf && s.cf[d.id] != null ? s.cf[d.id] : '')}" maxlength="200"></label>`).join('')}</div>`;
}
function kwEditRead(box) {
  const g = a => box.querySelector(a), id = box.dataset.kwe, sel = a => (g(a) || {}).value || '';
  const set = {}, pr = sel('[data-kwe-prio]'); if (pr !== '') set.prio = +pr;
  if (sel('[data-kwe-due]').trim()) set.due = sel('[data-kwe-due]').trim(); if (sel('[data-kwe-time]')) set.time = sel('[data-kwe-time]'); if (sel('[data-kwe-dur]')) set.dur = +sel('[data-kwe-dur]');
  const tags = sel('[data-kwe-tags]').split(/[\s,]+/).filter(Boolean); if (tags.length) set.tags = tags;
  if (sel('[data-kwe-list]').trim()) set.list = sel('[data-kwe-list]').trim(); if (sel('[data-kwe-repeat]')) set.repeat = sel('[data-kwe-repeat]'); if (sel('[data-kwe-kind]')) set.kind = sel('[data-kwe-kind]');
  if (sel('[data-kwe-cls]').trim()) set.cls = sel('[data-kwe-cls]').trim(); if (sel('[data-kwe-notes]').trim()) set.notes = sel('[data-kwe-notes]').trim();
  const cf = {}; box.querySelectorAll('[data-kwe-cf]').forEach(i => { if (i.value !== '') cf[i.dataset.kweCf] = i.value; }); if (Object.keys(cf).length) set.cf = cf;
  return { id, name: sel('[data-kwe-name]').trim() || sel('[data-kwe-t]').trim(), on: true, trig: { k: sel('[data-kwe-k]'), t: sel('[data-kwe-t]').trim().replace(/^[#!\/]/, '') }, set };
}
function kwReadout(m) { const i = $('#kw-test', m), box = $('#kw-read', m); if (!i || !box) return; const r = kwReading(i.value); box.innerHTML = (r.chips.length ? r.chips.map(([k, t]) => `<span class="kw kw-${k}">${esc(t)}</span>`).join('') : '<span class="hint">Nothing special found.</span>') + `<div class="kw-title">Title: <b>${esc(r.title)}</b></div>`; }
function kwPanel() {
  setPanel({
    tab: 'input', id: 'kw', order: 40, title: 'Keywords & colours', html: kwSettingsHtml,
    ready(m) { kwReadout(m); const t = $('#kw-test', m); if (t) kwAttach(t); },
    onClick(e, m) {
      const t = e.target, b = sel => t.closest(sel), refresh = () => { setPanelRefresh('kw'); const mm = $('#modal') || m; kwReadout(mm); };
      if (b('[data-kwreset]')) { const id = b('[data-kwreset]').dataset.kwreset; kwSave(k => { delete k.colors[id]; }); refresh(); return true; }
      if (b('[data-kwdel]')) { const id = b('[data-kwdel]').dataset.kwdel, was = kwNorm(S.settings.kw).words.find(w => w.id === id); kwSave(k => { k.words = k.words.filter(w => w.id !== id); }); refresh(); if (was) toast('Deleted the keyword “' + was.name + '”', { label: 'Undo', fn: () => { kwSave(k => { k.words.push(was); }); setPanelRefresh('kw'); } }); return true; }
      if (b('[data-kwedit]')) { const w = S.settings.kw.words.find(x => x.id === b('[data-kwedit]').dataset.kwedit); if (w) { $('#kw-edit', m).innerHTML = kwEditHtml(w); $('[data-kwe-name]', m).focus(); } return true; }
      if (b('[data-kwadd]')) { $('#kw-edit', m).innerHTML = kwEditHtml({ id: 'kw-' + Math.random().toString(36).slice(2, 8), name: '', trig: { k: 'word', t: '' }, set: {} }); $('[data-kwe-name]', m).focus(); return true; }
      if (b('[data-kwe-cancel]')) { $('#kw-edit', m).innerHTML = ''; return true; }
      if (b('[data-kwe-save]')) {
        const w = kwEditRead($('[data-kwe]', m)), n = kwWordNorm(w), msg = $('#kw-msg', m);
        if (!n) { msg.textContent = w.trig.k === 'regex' ? 'That pattern is not allowed (too long, or it could take far too long to run). Try a simpler one.' : 'The word can only have letters, numbers, - and _ (up to 40).'; return true; }
        if (!Object.keys(n.set).length) { msg.textContent = 'Choose at least one thing for it to set.'; return true; }
        kwSave(k => { const i = k.words.findIndex(x => x.id === n.id); if (i >= 0) k.words[i] = n; else if (k.words.length < 60) k.words.push(n); }); refresh(); return true;
      }
      if (b('[data-kwex]')) { kwSave(k => { for (const p of kwPresets()) if (!k.words.some(w => w.id === p.id) && k.words.length < 60) k.words.push(p); }); refresh(); return true; }
      if (b('[data-kwexp]')) { const j = JSON.stringify({ opentickKeywords: 1, words: kwNorm(S.settings.kw).words }, null, 1); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([j], { type: 'application/json' })); a.download = 'opentick-keywords.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); return true; }
      if (b('[data-kwimp]')) { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json'; i.onchange = async () => { try { const f = i.files[0]; if (!f || f.size > 200000) throw new Error('size'); const j = JSON.parse(await f.text()), ws = (Array.isArray(j) ? j : j.words || []).map(kwWordNorm).filter(Boolean); if (!ws.length) throw new Error('none'); kwSave(k => { for (const w of ws) { const x = k.words.findIndex(y => y.id === w.id); if (x >= 0) k.words[x] = w; else if (k.words.length < 60) k.words.push(w); } }); refresh(); toast('Imported ' + ws.length + ' keyword' + (ws.length > 1 ? 's' : '')); } catch (x) { toast('That file does not hold keywords.'); } }; i.click(); return true; }
      return false;
    },
    onChange(e, m) {
      const t = e.target, d = t.dataset || {};
      if (d.kwc) { kwSave(k => { k.colors[d.kwc] = t.value; }); setPanelRefresh('kw'); return true; }
      if (d.kwf) { kwSave(k => { k[d.kwf] = t.checked; }); if (d.kwf === 'on' && !t.checked) KW_ATT.forEach(kwDetach); return true; }
      if (d.kwon) { kwSave(k => { const w = k.words.find(x => x.id === d.kwon); if (w) w.on = t.checked; }); kwReadout(m); return true; }
      return false;
    },
  });
}
SET_REG.push(kwPanel);
if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('input', e => { if (e.target && e.target.id === 'kw-test') kwReadout($('#modal') || document); });
