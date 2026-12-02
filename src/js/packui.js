/* A pack's own look and layout (format 3, 0.10). A pack says WHAT it wants in a few lines of data and OpenTick does ALL of the drawing, in the colours of whatever
   theme is chosen, so a pack can have a face of its own without being able to break the screen, hide the controls or load anything.

   A section may carry   ui: { look, header, summary, card, board, views, empty }:
     look     { accent '#hex', radius none|sm|md|lg|pill, density compact|cozy|roomy, surface flat|soft|outline|glass, font ui|serif|mono|rounded, size sm|md|lg }
              (the accent is mixed into the theme's own colours, never drawn as text on its own, so contrast stays right in every theme)
     header   { tagline, banner none|tint|gradient|stripe }
     summary  [{ label, calc count|sum|avg|min|max|percent, field, where { field, equals | filled | notFilled } }]   up to 6 tiles above the entries
     card     { title '{title}', subtitle '{author}', badge field, meter field, stars field, meta [fields], accent { field, colors { choice: '#hex' } }, footer '…{field}…' }
              how an entry looks in Cards and on the Board: a small template of field keys, never HTML
     board    { field }   a Board view: one column per choice of that field; move a card with its arrows or by dragging
     views    ['list','cards','table','board']   which views are offered      empty   the words shown while the section has no entries
   In a pack file fields are named by KEY; installed, by id. One builder (pkuBuild) reads all three forms, so a hostile value from another device is cleaned the same way
   as one in a pack file. Everything here is a function declaration or used only at run time. */
// (function declarations only, never const: migrate() reads stored sections while core.js is still loading, and a const here would not exist yet)
function pkuEnums() { return { look: { radius: ['none', 'sm', 'md', 'lg', 'pill'], density: ['compact', 'cozy', 'roomy'], surface: ['flat', 'soft', 'outline', 'glass'], font: ['ui', 'serif', 'mono', 'rounded'], size: ['sm', 'md', 'lg'] }, banner: ['none', 'tint', 'gradient', 'stripe'], calc: ['count', 'sum', 'avg', 'min', 'max', 'percent'], views: ['list', 'cards', 'table', 'board'] }; }
function pkuTxt(v, n) { return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n); }
function pkuColor(v) { return /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(String(v || '').trim()) ? String(v).trim() : ''; }

// raw -> a clean ui or null. ok(ref, types?) returns the field reference to keep ('' = not a field here); note(text) collects what was left out.
function pkuBuild(raw, ok, note) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const E = pkuEnums(), o = {}, miss = t => { if (note) note(t); }, obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {}), arr = v => (Array.isArray(v) ? v : []);
  const tpl = (v, n) => pkuTxt(v, n).replace(/\{([\w-]{1,24})\}/g, (m, k) => (k === 'title' ? m : ok(k) ? `{${ok(k)}}` : '')).replace(/\s+/g, ' ').trim();
  const L = obj(raw.look), look = {}, ac = pkuColor(L.accent);
  if (ac) look.accent = ac; else if (L.accent) miss('look.accent must be a #hex colour');
  for (const k of Object.keys(E.look)) { const v = String(L[k] == null ? '' : L[k]); if (E.look[k].includes(v)) look[k] = v; else if (v) miss(`look.${k} “${pkuTxt(v, 16)}” is not one of ${E.look[k].join(', ')}`); }
  if (Object.keys(look).length) o.look = look;
  const H = obj(raw.header), header = {}; if (pkuTxt(H.tagline, 140)) header.tagline = pkuTxt(H.tagline, 140); if (E.banner.includes(H.banner) && H.banner !== 'none') header.banner = H.banner; else if (H.banner && H.banner !== 'none') miss(`header.banner “${pkuTxt(H.banner, 16)}” is not one of ${E.banner.join(', ')}`);
  if (Object.keys(header).length) o.header = header;
  const C = obj(raw.card), card = {}, one = (k, types) => { const r = C[k] ? ok(String(C[k]), types) : ''; if (r) card[k] = r; else if (C[k]) miss(`card.${k} “${pkuTxt(C[k], 24)}” is not a field of this kind`); };
  if (tpl(C.title, 120) && tpl(C.title, 120) !== '{title}') card.title = tpl(C.title, 120); if (tpl(C.subtitle, 120)) card.subtitle = tpl(C.subtitle, 120); if (tpl(C.footer, 160)) card.footer = tpl(C.footer, 160);
  one('badge'); one('meter', ['number', 'calculated']); one('stars', ['rating']);
  const meta = [...new Set(arr(C.meta).map(k => ok(String(k))).filter(Boolean))].slice(0, 4); if (meta.length) card.meta = meta;
  const A = obj(C.accent), af = A.field ? ok(String(A.field), ['select']) : '', cols = {};
  if (af) { for (const [k, v] of Object.entries(obj(A.colors)).slice(0, 30)) { const c = pkuColor(v), kk = pkuTxt(k, 40); if (c && kk && kk !== '__proto__') cols[kk] = c; } if (Object.keys(cols).length) card.accent = { field: af, colors: cols }; } else if (A.field) miss(`card.accent.field “${pkuTxt(A.field, 24)}” is not a choice field`);
  if (Object.keys(card).length) o.card = card;
  const B = obj(raw.board), bf = B.field ? ok(String(B.field), ['select']) : ''; if (bf) o.board = { field: bf }; else if (B.field) miss(`board.field “${pkuTxt(B.field, 24)}” is not a choice field, so there is no board`);
  const sum = [];
  for (const t of arr(raw.summary).slice(0, 6)) {
    const T = obj(t), label = pkuTxt(T.label, 30), calc = E.calc.includes(T.calc) ? T.calc : '', f = T.field ? ok(String(T.field), ['number', 'calculated', 'rating']) : '', W = obj(T.where), wf = W.field ? ok(String(W.field)) : '';
    const where = wf ? (W.filled === true ? { field: wf, filled: true } : W.notFilled === true ? { field: wf, notFilled: true } : W.equals != null && pkuTxt(W.equals, 40) ? { field: wf, equals: pkuTxt(W.equals, 40) } : null) : null;
    if (!label || !calc || (calc !== 'count' && calc !== 'percent' && !f) || (calc === 'percent' && !where)) { miss('A summary tile needs a label, a calc, and the field (or condition) that calc works on.'); continue; }
    sum.push({ label, calc, ...(f && calc !== 'count' && calc !== 'percent' ? { field: f } : {}), ...(where ? { where } : {}) });
  }
  if (sum.length) o.summary = sum;
  const views = [...new Set(arr(raw.views).filter(v => E.views.includes(v)))].filter(v => v !== 'board' || o.board); if (views.length) o.views = views;
  if (pkuTxt(raw.empty, 160)) o.empty = pkuTxt(raw.empty, 160);
  return Object.keys(o).length ? o : null;
}
// in a pack file (keys; checked against the section's own keys)
function pkuClean(raw, fields, name, warn) {
  if (raw == null) return null; const by = Object.fromEntries(fields.map(f => [f.key, f]));
  const ui = pkuBuild(raw, (k, types) => (by[k] && (!types || types.includes(by[k].type)) ? k : ''), t => warn.push(`The look of “${name}”: ${t}; left out.`));
  if (!ui && raw && typeof raw === 'object') warn.push(`The look of “${name}” has nothing OpenTick could use, so it was left out.`);
  return ui;
}
// installing: the pack's keys become the section's field ids (the ui was already checked)
function pkuInstall(ui, ids) { return pkuBuild(ui, k => ids[k] || ''); }
// reading a stored section (or one from another device): ids must be real fields of this section, of the right kind
function pkuUiNorm(ui, fields) {
  const by = Object.fromEntries((fields || []).map(f => [f.id, f]));
  return pkuBuild(ui, (k, types) => (by[k] && (!types || types.includes(by[k].type)) ? k : ''));
}

// ---------- drawing ----------
const pkuUi = s => (s && s.ui) || null;
function pkuLookAttr(s) {
  const u = pkuUi(s); if (!u) return ''; const l = u.look || {}, a = [];
  for (const [k, d] of [['radius', 'r'], ['density', 'd'], ['surface', 's'], ['font', 'f'], ['size', 'w']]) if (l[k]) a.push(`data-lk-${d}="${l[k]}"`);
  if (u.header && u.header.banner) a.push(`data-lk-b="${u.header.banner}"`);
  return a.length || l.accent ? ` data-lk ${a.join(' ')}${l.accent ? ` style="--lk:${esc(l.accent)}"` : ''}` : '';
}
function pkuHeader(s) {
  const h = (pkuUi(s) || {}).header; if (!h) return '';
  return `<div class="lk-head">${iconAny(s.icon, 30, 'layers')}<span><b>${esc(s.name)}</b>${h.tagline ? `<small>${esc(h.tagline)}</small>` : ''}</span></div>`;
}
const pkuNum = v => { const n = typeof v === 'number' ? v : xfdNum(v); return Number.isFinite(n) ? n : null; };
function pkuSummary(s) {
  const u = pkuUi(s); if (!u || !u.summary) return '';
  const es = xsEntries(s), sts = new Map(es.map(e => [e, xfdStateOf(s, e)])), val = (e, f) => xfdShown(s, e, f, sts.get(e));
  const filled = v => v != null && v !== '' && v !== false && !(Array.isArray(v) && !v.length);
  const hit = (e, w) => { if (!w) return true; const f = xsField(s, w.field); if (!f) return true; const v = val(e, f); if (w.filled) return filled(v); if (w.notFilled) return !filled(v); return f.type === 'check' ? String(!!v) === w.equals || (!!v && w.equals === 'yes') : (Array.isArray(v) ? v : [v]).map(String).includes(w.equals); };
  const tiles = u.summary.map(t => {
    const f = t.field ? xsField(s, t.field) : null, pool = es.filter(e => hit(e, t.where)); let out = '';
    if (t.calc === 'count') out = String(pool.length);
    else if (t.calc === 'percent') out = es.length ? Math.round(100 * pool.length / es.length) + '%' : '–';
    else if (f) {
      const n = pool.map(e => pkuNum(val(e, f))).filter(x => x != null);
      if (!n.length) out = '–'; else { const x = t.calc === 'sum' ? n.reduce((a, b) => a + b, 0) : t.calc === 'avg' ? n.reduce((a, b) => a + b, 0) / n.length : t.calc === 'min' ? Math.min(...n) : Math.max(...n); out = f.type === 'rating' ? String(Math.round(x * 10) / 10) : xfdText(f, t.calc === 'avg' ? Math.round(x * 100) / 100 : x) || String(x); }
    }
    return `<div class="lk-tile"><b>${esc(out)}</b><small>${esc(t.label)}</small></div>`;
  }).join('');
  return `<div class="lk-sum" role="group" aria-label="Summary of ${esc(s.name)}">${tiles}</div>`;
}
// a template's text for one entry: {title} and {field} become what the entry has, as plain text (escaped when it is drawn)
function pkuTpl(s, e, t, st) {
  return esc(String(t || '').replace(/\{([\w-]{1,24})\}/g, (m, k) => {
    if (k === 'title') return e.title || ''; const f = xsField(s, k); if (!f) return ''; const v = xfdShown(s, e, f, st); if (v == null || v === '' || v === false || (Array.isArray(v) && !v.length)) return '';
    return f.type === 'number' || f.type === 'calculated' || f.type === 'date' ? xfdText(f, v) : f.type === 'rating' ? xsStars(Math.max(0, Math.min(5, +v || 0))) : xsPlain(f, v);
  }).replace(/\s+/g, ' ').trim());
}
const pkuCols = (s, f) => { const used = new Set(xsEntries(s).map(e => e.vals[f.id]).filter(Boolean)); return [...f.opts, ...[...used].filter(x => !f.opts.includes(x)), '']; };
function pkuCard(s, e, tick, flag, board) {
  const u = s.ui.card || {}, st = xfdStateOf(s, e), fld = id => xsField(s, id), shown = id => { const f = fld(id); return f ? xsCell(s, e, f, st) : ''; };
  const sub = u.subtitle ? pkuTpl(s, e, u.subtitle, st) : '', title = u.title ? pkuTpl(s, e, u.title, st) : esc(e.title || 'Untitled'), foot = u.footer ? pkuTpl(s, e, u.footer, st) : '';
  let ac = ''; if (u.accent) { const f = fld(u.accent.field), v = f ? xfdShown(s, e, f, st) : ''; if (Object.prototype.hasOwnProperty.call(u.accent.colors, v)) ac = `;--lk-ac:${esc(u.accent.colors[v])}`; }
  let meter = ''; if (u.meter && fld(u.meter)) { const f = fld(u.meter), n = pkuNum(xfdShown(s, e, f, st)); if (n != null) { const bar = xfdBar(f, n), p = Math.round(bar === null ? Math.max(0, Math.min(100, n)) : bar); meter = `<span class="xs-pb lk-meter" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p}" aria-label="${esc(f.name)}"><i style="width:${p}%"></i></span>`; } }
  const bf = s.ui.board && s.ui.board.field, badge = u.badge ? shown(u.badge) : '', stars = u.stars ? shown(u.stars) : '', metaIds = s.ui.card ? u.meta || [] : s.fields.filter(f => f.id !== bf).slice(0, 3).map(f => f.id), meta = metaIds.map(id => [fld(id), shown(id)]).filter(x => x[0] && x[1]); // (no card template: the first few fields, as an ordinary card shows them)
  let mv = ''; if (board) { const f = fld(s.ui.board.field), cols = pkuCols(s, f).filter((c, i, a) => c || e.vals[f.id] == null || e.vals[f.id] === ''), i = cols.indexOf(e.vals[f.id] || ''); mv = `<span class="lk-mv"><button type="button" class="ib" data-act="xsmove" data-id="${esc(e.id)}" data-to="${esc(cols[i - 1] == null ? '' : cols[i - 1])}" aria-label="Move to ${esc(cols[i - 1] || 'no ' + f.name.toLowerCase())}"${i <= 0 ? ' disabled' : ''}>${ic('left', 14)}</button><button type="button" class="ib" data-act="xsmove" data-id="${esc(e.id)}" data-to="${esc(cols[i + 1] == null ? '' : cols[i + 1])}" aria-label="Move to ${esc(cols[i + 1] || 'the end')}"${i < 0 || i >= cols.length - 1 ? ' disabled' : ''}>${ic('right', 14)}</button></span>`; }
  return `<article class="xs-card lk-card${e.done ? ' fin' : ''}" style="--c:${esc(s.color)}${ac}" data-eid="${esc(e.id)}"${board ? ' draggable="true"' : ''}><div class="xs-ch">${tick}<button type="button" class="xs-t" data-act="xsedit" data-id="${esc(e.id)}"><b>${title}</b>${sub ? `<small class="lk-sub">${sub}</small>` : ''}</button>${flag}${typeof xsPeople === 'function' ? xsPeople(e) : ''}</div>`
    + `${badge ? `<div class="lk-badge">${badge}</div>` : ''}${stars ? `<div class="lk-stars">${stars}</div>` : ''}${meter}${meta.length ? `<dl class="xs-dl">${meta.map(([f, h]) => `<div><dt>${esc(f.name)}</dt><dd>${h}</dd></div>`).join('')}</dl>` : ''}${foot ? `<p class="lk-foot">${foot}</p>` : ''}${mv}</article>`;
}
function pkuBoard(s, l) {
  const f = xsField(s, s.ui.board.field); if (!f) return '';
  const cols = pkuCols(s, f), by = new Map(cols.map(c => [c, []])); for (const e of l) { const v = e.vals[f.id] || ''; (by.get(by.has(v) ? v : '') || by.get('')).push(e); }
  const lab = c => c || 'No ' + f.name.toLowerCase();
  return `<div class="lk-board" role="group" aria-label="${esc(s.name)} by ${esc(f.name)}">${cols.filter(c => c || by.get('').length).map(c => `<section class="lk-col" data-col="${esc(c)}" aria-label="${esc(lab(c))}"><h3 class="lk-ch">${esc(lab(c))}<span class="fcnt">${by.get(c).length}</span></h3><div class="lk-cards">${by.get(c).map(e => xsEntryHtml(s, e, true)).join('') || '<p class="lk-none">Drop here</p>'}</div></section>`).join('')}</div>`;
}
// which views this section offers (the three that every section has, the Board when it has one, narrowed by what the pack asked for)
function pkuViews(s) {
  const u = pkuUi(s), all = [['list', 'List', 'list'], ['cards', 'Cards', 'grid'], ['table', 'Table', 'table'], ['board', 'Board', 'columns']].filter(v => v[0] !== 'board' || (u && u.board && xsField(s, u.board.field)));
  return u && u.views ? all.filter(v => u.views.includes(v[0])) : all;
}
const pkuView = s => (pkuViews(s).some(v => v[0] === s.view) ? s.view : (pkuViews(s)[0] || ['list'])[0]);
Object.assign(XS_ACT, { // the board's arrows
  xsmove: el => { const e = xsEntryById(el.dataset.id), s = e && xsById(e.sid), f = s && s.ui && s.ui.board && xsField(s, s.ui.board.field); if (!f) return; pkuMove(s, e, f, el.dataset.to); },
});
function pkuMove(s, e, f, to) { if (to && !f.opts.includes(to) && !xsEntries(s).some(x => x.vals[f.id] === to)) return; if (to) e.vals[f.id] = to; else delete e.vals[f.id]; save(); sfx('tick'); renderMain(); }
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') { // dragging a card to another column (the arrows do the same for keyboards and phones)
  document.addEventListener('dragstart', ev => { const c = ev.target && ev.target.closest && ev.target.closest('.lk-card[draggable]'); if (c && ev.dataTransfer) { ev.dataTransfer.setData('text/plain', c.dataset.eid); ev.dataTransfer.effectAllowed = 'move'; } });
  const clr = () => document.querySelectorAll('.lk-col.over').forEach(c => c.classList.remove('over'));
  document.addEventListener('dragover', ev => { const col = ev.target && ev.target.closest && ev.target.closest('.lk-col'); if (col) { ev.preventDefault(); if (!col.classList.contains('over')) { clr(); col.classList.add('over'); } } });
  document.addEventListener('dragend', clr);
  document.addEventListener('drop', ev => { clr(); const col = ev.target && ev.target.closest && ev.target.closest('.lk-col'); if (!col || !ev.dataTransfer) return; ev.preventDefault(); const e = xsEntryById(ev.dataTransfer.getData('text/plain')), s = e && xsById(e.sid), f = s && s.ui && s.ui.board && xsField(s, s.ui.board.field); if (f && s.id === U.page) pkuMove(s, e, f, col.dataset.col); });
}
