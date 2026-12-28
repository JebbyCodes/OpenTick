/* Icon packs (0.10).  A pack can carry icon sets:   "icons": [{ "key": "soft", "name": "Soft lines", "style": "stroke", "weight": 1.5, "round": true, "viewBox": "0 0 24 24",
       "replace": { "bold": "<svg …>…</svg>", "plus": "M12 5v14M5 12h14" },     the app's own icons, redrawn: used while the person chooses this set (Settings → Appearance → Icons)
       "add": { "sprout": "<svg …>" } }]                                        new icons for the picker of tasks, lists, projects, notes and sections
   Only scalable vector drawings are accepted: SVG markup, or the bare path data of one (M12 2 L…).  A picture (PNG, JPEG, a data: address) is not an icon here.
   Nothing the pack wrote is ever inserted as it came: icoSvg reads each drawing and writes it again from an allow-list (the shapes path, circle, ellipse, rect, line, polyline,
   polygon and g; their geometry and plain colour / stroke attributes, every value checked against a strict pattern), so a script, a style sheet, a link, an event handler, a
   picture, a font, a filter or a reference to anything outside the drawing cannot get through. Whatever is left is drawn through ic(), in the colour of the text around it.
   Where things live: the sets are on the pack's own record (S.packs[].ico, so they sync and seal with it); the chosen set is the synced preference S.settings.iconSet
   ("<packId>/<setKey>", '' for OpenTick's own icons). Added icons are named "<pack>.<icon>" (the pack id cut to 16 characters) and are put into IC while their pack is installed;
   a task, list or note that kept one of them when its pack went away simply shows no icon (icoLost, views.js).
   Function declarations only where migrate() reaches them while core.js is loading (icoNorm, icoSvg and what they call, icoSetNorm). */

/* ---------- reading a drawing: the allow-list ---------- */
function icoAttr(name, v) { // one attribute value, cleaned; '' = drop it
  v = String(v == null ? '' : v).trim(); if (!v || v.length > 4000) return '';
  if (name === 'd') return /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,+\-\s]+$/.test(v) ? v.replace(/\s+/g, ' ') : '';
  if (name === 'points') return v.length <= 2000 && /^[0-9eE.,+\-\s]+$/.test(v) ? v.replace(/\s+/g, ' ') : '';
  if (name === 'transform') return v.length <= 200 && /^(?:\s*(?:translate|scale|rotate|skewX|skewY|matrix)\([-0-9.eE+,\s]*\))+\s*$/.test(v) ? v : '';
  if (name === 'fill' || name === 'stroke') return v === 'none' || v === 'currentColor' || /^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(v) ? v : '';
  if (name === 'stroke-linecap') return /^(?:butt|round|square)$/.test(v) ? v : '';
  if (name === 'stroke-linejoin') return /^(?:miter|round|bevel)$/.test(v) ? v : '';
  if (name === 'fill-rule' || name === 'clip-rule') return /^(?:nonzero|evenodd)$/.test(v) ? v : '';
  return v.length <= 24 && /^-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?%?$/.test(v) ? v : ''; // a plain number: geometry, widths, opacities
}
function icoVb(v) { // '0 0 24 24' (also with commas) -> a clean viewBox, or ''
  const m = /^\s*(-?\d+\.?\d*|-?\.\d+)[\s,]+(-?\d+\.?\d*|-?\.\d+)[\s,]+(\d+\.?\d*|\.\d+)[\s,]+(\d+\.?\d*|\.\d+)\s*$/.exec(String(v == null ? '' : v));
  if (!m) return ''; const n = m.slice(1).map(Number); if (!(n[2] > 0 && n[3] > 0 && n[2] <= 4096 && n[3] <= 4096) || n.some(x => Math.abs(x) > 4096)) return '';
  return n.map(x => Math.round(x * 100) / 100).join(' ');
}
// SVG text (or bare path data) -> { b: the clean inner markup, v: its viewBox or '', cut: true when something visible was left out } or null (nothing usable, or not a clean drawing)
function icoSvg(src) {
  let s = typeof src === 'string' ? src.trim() : ''; if (!s || s.length > 6000) return null;
  if (/^[Mm][\s\d.,+\-]/.test(s)) { const d = icoAttr('d', s); return d && d.length <= 3000 ? { b: `<path d="${d}"/>`, v: '', cut: false } : null; } // bare path data
  for (let before = ''; before !== s;) { before = s; s = s.replace(/<!--[\s\S]*?-->/g, ''); } // until none is left: taking one out must not join up another
  s = s.replace(/^<\?xml\s[^>]*\?>\s*/i, '').replace(/^<!DOCTYPE[^>[]*>\s*/i, '');
  if (/<!|<\?|\]\]>/.test(s)) return null; // CDATA, entities, processing instructions: not in an icon
  const tag = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:\s+[a-zA-Z_:][-\w:.]*(?:\s*=\s*(?:"[^"<>]*"|'[^'<>]*'))?)*)\s*(\/?)>/y, atr = /([a-zA-Z_:][-\w:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'))?/g;
  const prim = { path: ['d'], circle: ['r'], ellipse: ['rx', 'ry'], rect: ['width', 'height'], line: [], polyline: ['points'], polygon: ['points'], g: [] };
  const geo = { path: 'd', circle: 'cx cy r', ellipse: 'cx cy rx ry', rect: 'x y width height rx ry', line: 'x1 y1 x2 y2', polyline: 'points', polygon: 'points', g: '' };
  const pres = 'transform fill stroke stroke-width stroke-linecap stroke-linejoin stroke-miterlimit opacity fill-opacity stroke-opacity fill-rule clip-rule'.split(' ');
  const attrs = (src2, name) => { // [attributes kept, a visible one was dropped]
    const out = {}; let cut = false; atr.lastIndex = 0; let m;
    while ((m = atr.exec(src2))) {
      const k = m[1], raw = m[2] != null ? m[2] : m[3]; if (raw == null || Object.prototype.hasOwnProperty.call(out, k)) continue;
      if (!(geo[name] || '').split(' ').includes(k) && !pres.includes(k)) { if (/^(?:style|filter|mask|clip-path|href|xlink:href|marker-start|marker-mid|marker-end)$/.test(k)) cut = true; continue; }
      const v = icoAttr(k, raw); if (v) out[k] = v; else cut = true; // (a value that is not clean is dropped, and the person is told when it changed how the icon looks)
    }
    return [out, cut];
  };
  const ser = o => Object.keys(o).map(k => ` ${k}="${o[k]}"`).join('');
  let i = 0, n = 0, drawn = 0, skipAt = -1, cut = false, vb = '', rootPres = null, rootSeen = false, body = ''; const stack = [];
  while (i < s.length) {
    const lt = s.indexOf('<', i); if (lt < 0) break;
    tag.lastIndex = lt; const m = tag.exec(s); if (!m) return null; i = tag.lastIndex; // a '<' that does not start a clean tag: the whole drawing is refused
    const closing = m[1] === '/', name = m[2], self = m[4] === '/';
    if (closing) {
      const top = stack.pop(); if (!top || top.n !== name) return null;
      if (skipAt === stack.length) skipAt = -1; else if (skipAt < 0 && top.keep === 'g') body += '</g>';
      continue;
    }
    if (stack.length > 8) return null;
    const parent = stack[stack.length - 1];
    if (!rootSeen) {
      if (name !== 'svg') return null; rootSeen = true;
      const [a, c] = attrs(m[3], 'svg'); cut = cut || c; // (root attributes: only the presentation ones are read, below)
      let vbRaw = '', w = '', h = ''; atr.lastIndex = 0; let q; while ((q = atr.exec(m[3]))) { const v = q[2] != null ? q[2] : q[3]; if (q[1] === 'viewBox') vbRaw = v; else if (q[1] === 'width') w = v; else if (q[1] === 'height') h = v; }
      vb = icoVb(vbRaw) || (/^\d+\.?\d*(?:px)?$/.test(w || '') && /^\d+\.?\d*(?:px)?$/.test(h || '') ? icoVb(`0 0 ${parseFloat(w)} ${parseFloat(h)}`) : '');
      rootPres = Object.keys(a).length ? a : null; if (self) break; stack.push({ n: name, keep: 'svg' }); continue;
    }
    if (skipAt >= 0 || !parent || (parent.keep !== 'svg' && parent.keep !== 'g') || !Object.prototype.hasOwnProperty.call(prim, name)) { // an element that is not allowed (or sits inside one): it and everything in it is dropped
      if (skipAt < 0) { if (!(name === 'title' || name === 'desc' || name === 'metadata')) cut = true; if (!self) skipAt = stack.length; }
      if (!self) stack.push({ n: name, keep: '' }); continue;
    }
    if (++n > 200) return null;
    const [a, c] = attrs(m[3], name); cut = cut || c;
    if (name === 'g') { body += `<g${ser(a)}>`; if (self) body += '</g>'; else stack.push({ n: name, keep: 'g' }); continue; }
    if (prim[name].every(k => a[k] !== undefined) && (name !== 'line' || Object.keys(a).some(k => /^[xy][12]$/.test(k)))) { body += `<${name}${ser(a)}/>`; drawn++; } else cut = true;
    if (!self) stack.push({ n: name, keep: 'shape' }); // (anything inside a shape is dropped as well)
    if (!self) skipAt = stack.length - 1;
  }
  if (!rootSeen || stack.length > 1 || (stack.length === 1 && stack[0].keep !== 'svg') || !drawn) return null;
  if (rootPres) body = `<g${ser(rootPres)}>${body}</g>`;
  return body.length <= 3000 ? { b: body, v: vb, cut } : null;
}
// the stored form of a pack's icon sets: at most 3 sets of at most 300 drawings, 120,000 characters of drawing in all; every drawing is read again (a record can come from anywhere)
function icoNorm(list) {
  const out = [], keys = {}; let total = 0;
  for (const x of (Array.isArray(list) ? list : []).slice(0, 3)) {
    if (!x || typeof x !== 'object' || Array.isArray(x)) continue;
    let key = String(x.key == null ? '' : x.key).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24) || 'set' + (out.length + 1); while (keys[key]) key = key.slice(0, 22) + 'x' + out.length; keys[key] = 1;
    const vb = icoVb(x.vb), w = Number(x.weight), st = { key, name: String(x.name == null ? '' : x.name).replace(/[\u0000-\u001f<>"&]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40) || 'Icons', style: x.style === 'fill' ? 'fill' : 'stroke',
      weight: Number.isFinite(w) ? Math.min(3, Math.max(0.5, Math.round(w * 4) / 4)) : 2, round: x.round !== false, ...(vb ? { vb } : {}), replace: {}, add: {} };
    let count = 0;
    for (const part of ['replace', 'add']) {
      const src = x[part] && typeof x[part] === 'object' && !Array.isArray(x[part]) ? x[part] : {};
      for (const nm of Object.keys(src)) {
        if (count >= 300 || total >= 120000) break; const o = src[nm];
        if (!/^[a-z0-9][a-z0-9_-]{0,21}$/.test(nm) || !o || typeof o !== 'object' || typeof o.b !== 'string') continue;
        const pv = icoVb(o.v), c = icoSvg(`<svg>${o.b}</svg>`); if (!c) continue;
        total += c.b.length; count++; st[part][nm] = { b: c.b, ...(pv && pv !== (vb || '0 0 24 24') ? { v: pv } : {}) };
      }
    }
    if (count) out.push(st);
  }
  return out;
}
function icoSetNorm(v) { return typeof v === 'string' && /^[a-z0-9-]{1,40}\/[a-z0-9-]{1,24}$/.test(v) ? v : ''; }

/* ---------- reading a pack's "icons" ---------- */
function icoPackRead(raw, pack, warn) {
  const out = []; if (raw == null) return out;
  if (!Array.isArray(raw)) { warn.push('“icons” should be a list of icon sets, so it was ignored.'); return out; }
  if (raw.length > 3) warn.push('Only the first 3 icon sets were read.');
  for (const x of raw.slice(0, 3)) {
    if (!x || typeof x !== 'object' || Array.isArray(x)) continue; const nm = pkS(x.name, 40) || 'Icons', set = { key: x.key, name: nm, style: x.style, weight: x.weight, round: x.round, vb: icoVb(x.viewBox), replace: {}, add: {} };
    let bad = 0, cutN = 0, many = 0, unknown = [], big = 0;
    if (x.style != null && x.style !== 'stroke' && x.style !== 'fill') warn.push(`The style of “${nm}” should be "stroke" or "fill", so it uses stroke.`);
    for (const part of ['replace', 'add']) {
      if (x[part] == null) continue; if (typeof x[part] !== 'object' || Array.isArray(x[part])) { warn.push(`“${part}” of the icon set “${nm}” should be a list of names and drawings, so it was ignored.`); continue; }
      for (const key of Object.keys(x[part])) {
        if (Object.keys(set.replace).length + Object.keys(set.add).length >= 300) { many++; continue; }
        const k = String(key).toLowerCase(); if (!/^[a-z0-9][a-z0-9_-]{0,21}$/.test(k)) { bad++; continue; }
        const raw1 = x[part][key]; if (typeof raw1 === 'string' && raw1.length > 6000) { big++; continue; }
        const c = icoSvg(raw1); if (!c) { bad++; continue; } if (c.cut) cutN++;
        if (part === 'replace' && typeof IC === 'object' && !IC[k]) unknown.push(k);
        set[part][k] = { b: c.b, ...(c.v && c.v !== (set.vb || '0 0 24 24') ? { v: c.v } : {}) };
      }
    }
    if (many) warn.push(`The icon set “${nm}” can hold 300 icons; ${many} more were left out.`);
    if (bad || big) warn.push(`${bad + big} icon${bad + big === 1 ? '' : 's'} of “${nm}” could not be used. Only SVG shapes or path data are accepted (not pictures, scripts or styles), a name is letters, digits and dashes, and a drawing is at most 6,000 characters.`);
    if (cutN) warn.push(`${cutN} icon${cutN === 1 ? '' : 's'} of “${nm}” had parts removed (scripts, styles, links, gradients or colours written in another way), so ${cutN === 1 ? 'it' : 'they'} may look different from the original.`);
    if (unknown.length) warn.push(`“${nm}” redraws ${unknown.length === 1 ? 'an icon' : unknown.length + ' icons'} OpenTick does not use (${unknown.slice(0, 5).join(', ')}${unknown.length > 5 ? '…' : ''}). ${unknown.length === 1 ? 'It changes' : 'They change'} nothing; icons to offer in the picker go under "add".`);
    out.push(set);
  }
  const clean = icoNorm(out); if (out.length && !clean.length) warn.push('None of the icons in this pack could be used, so it adds no icons.');
  return clean;
}
const icoPackExt = pack => icoNorm(pack.icons);
const icoCount = st => Object.keys(st.replace || {}).length + Object.keys(st.add || {}).length;
const icoInstall = pack => ((pack.icons || []).length ? { extra: [`${pack.icons.length} icon set${pack.icons.length === 1 ? '' : 's'}`] } : {});

/* ---------- drawing ---------- */
// what ic() needs for one icon of a set: its inner markup, its viewBox and the attributes that give it its style
function icoDraw(st, o) {
  const a = st.style === 'fill' ? 'fill="currentColor" stroke="none"' : `fill="none" stroke="currentColor" stroke-width="${st.weight}" stroke-linecap="${st.round ? 'round' : 'butt'}" stroke-linejoin="${st.round ? 'round' : 'miter'}"`;
  return { b: o.b, v: o.v || st.vb || '0 0 24 24', a };
}
const icoHtml = (st, o, n) => { const d = icoDraw(st, o); return `<svg class="ic" width="${n}" height="${n}" viewBox="${d.v}" ${d.a}>${d.b}</svg>`; };
const icoRef = (packId, name) => String(packId).slice(0, 16) + '.' + name;
const ICO = { sig: '', added: [], cats: [] };
const icoRecs = () => (S.packs || []).filter(r => r.state === 'installed' && Array.isArray(r.ico) && r.ico.length);
// the sets that can be chosen: [{ value 'pack/key', name, pack, st }]
const icoSets = () => { const out = []; for (const r of icoRecs()) for (const st of r.ico) if (Object.keys(st.replace || {}).length) out.push({ value: r.packId + '/' + st.key, name: st.name, pack: r.name, st }); return out; };
function icoSync(force) { // puts the added icons into IC and the chosen set into ic(); cheap when nothing changed
  if (typeof S === 'undefined' || !S || typeof ICX === 'undefined' || typeof IC === 'undefined') return;
  const set = icoSetNorm(S.settings && S.settings.iconSet), recs = icoRecs(), sig = set + '|' + recs.map(r => r.packId + ':' + (r.version || '') + ':' + (r.u || 0) + ':' + r.ico.length).join(',');
  if (!force && sig === ICO.sig) return; ICO.sig = sig;
  for (const k of ICO.added) delete IC[k]; ICO.added = []; ICO.cats = [];
  const map = {};
  for (const r of recs) {
    const ks = [];
    for (const st of r.ico) for (const nm of Object.keys(st.add || {})) { const k = icoRef(r.packId, nm); if (IC[k] != null) continue; IC[k] = st.add[nm].b; ICO.added.push(k); ks.push(k); map[k] = icoDraw(st, st.add[nm]); }
    if (ks.length) ICO.cats.push(['Icons · ' + r.name, ks]);
  }
  const at = set.indexOf('/'), cur = set ? recs.find(r => r.packId === set.slice(0, at)) : null, cs = cur ? cur.ico.find(x => x.key === set.slice(at + 1)) : null;
  if (cs) for (const nm of Object.keys(cs.replace || {})) map[nm] = icoDraw(cs, cs.replace[nm]);
  ICX.map = Object.keys(map).length ? map : null;
}
const icoCats = () => { icoSync(); return ICO.cats; };
function icoPurge(packId) { if (S.settings && String(S.settings.iconSet || '').startsWith(packId + '/')) S.settings.iconSet = ''; }

/* ---------- the install screen, updates ---------- */
function icoRows(pack) {
  return (pack.icons || []).map(st => {
    const rep = Object.keys(st.replace || {}), add = Object.keys(st.add || {}), sample = [...rep.slice(0, 3).map(k => st.replace[k]), ...add.slice(0, 3).map(k => st.add[k])].slice(0, 4);
    return `<div class="pk-i" style="--c:var(--acc)"><span class="ico-sw">${sample.map(o => icoHtml(st, o, 16)).join('')}</span><b>${esc(st.name)}</b><small>Icon set${rep.length ? ` · redraws ${plural(rep.length, 'icon')}` : ''}${add.length ? ` · adds ${plural(add.length, 'icon')} to the picker` : ''}</small></div>`;
  }).join('');
}
function icoPlan(pack) {
  const old = (typeof pksRec === 'function' && (pksRec(pack.id) || {}).ico) || [], out = [];
  for (const st of pack.icons || []) {
    const o = old.find(x => x.key === st.key);
    if (!o) { out.push(`New icon set: “${st.name}”`); continue; }
    const a = icoCount(st), b = icoCount(o); if (a !== b || JSON.stringify(st) !== JSON.stringify(o)) out.push(`The icon set “${st.name}” changed${a !== b ? ` (${b} → ${a} icons)` : ''}`);
  }
  for (const o of old) if (!(pack.icons || []).some(x => x.key === o.key)) out.push(`The icon set “${o.name}” is not in this version any more`);
  return out;
}

/* ---------- Settings → Appearance → Icons ---------- */
const ICO_SAMPLE = ['check-circle', 'star', 'calendar', 'folder', 'tag', 'bell', 'plus', 'bold'];
function icoSettingsHtml() {
  icoSync(); const sets = icoSets(), cur = icoSetNorm(S.settings.iconSet), have = sets.some(x => x.value === cur);
  const list = [['', 'OpenTick’s own icons'], ...sets.map(x => [x.value, `${x.name} · ${x.pack}`])];
  return `<div id="icosec"><h4 class="mh">Icons</h4>`
    + (sets.length || cur ? `<label class="a11y-r"><span><b>Icon set</b><small>Redraws the icons everywhere: toolbars, lists, menus.</small></span><select data-pf="iconSet" aria-label="Icon set">${opts(have || !cur ? list : [...list, [cur, 'Not installed on this device']], cur)}</select></label>` : '')
    + (sets.length ? `<div class="ico-prev" aria-hidden="true">${ICO_SAMPLE.map(k => ic(k, 22)).join('')}</div>` : '')
    + `<p class="hint">${sets.length ? 'An icon pack can also add icons to the picker for tasks, lists and notes: they are there as soon as the pack is.' : 'Icon packs from the library (or a file of your own) redraw the icons everywhere and add new ones to the picker for tasks, lists and notes.'}${cur && !have ? ' The set you chose is not installed on this device, so OpenTick’s own icons are used here.' : ''}</p>`
    + `<div class="ct-acts"><button type="button" class="btn sm" data-m="pklibi">${ic('search', 14)} Browse packs…</button></div></div>`;
}
function icoRefresh() { const el = typeof $ === 'function' ? $('#icosec') : null; if (el && el.parentNode) { const t = document.createElement('div'); t.innerHTML = icoSettingsHtml(); el.replaceWith(t.firstElementChild); } }
function icoChanged() { icoSync(true); if (typeof render === 'function') render(); icoRefresh(); }
