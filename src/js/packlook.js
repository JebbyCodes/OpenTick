/* OpenTick packlook: pack format 6: what a pack theme can change besides its colours.
   A theme in a pack (or in a theme file written as JSON) may carry any of these next to name / base / vars / css / options:
     font     { ui, text, code, lh, faces: [ { name, data, weight, style } ] }     typefaces (the ones OpenTick lists, or a font file embedded as data) and line spacing
     sounds   { done: [ { freq, at, len, wave, gain, bell } … ], chime: …, … }     the little cues, written as notes (nothing is downloaded and nothing runs)
     layout   { rows, radius, sidebar, sidebarWidth, detailWidth }                 row spacing, corner roundness, which side the sidebar is on, the two panel widths
     glass    { blur, tint, sat, edge, shine, wall: [ '#hex', … ] }                the Glass theme's numbers and the colours behind the panes
     kw       { date: '#hex', time: '#hex', … }                                    the colours of the words OpenTick recognises when a task is typed
     draw     { palette: [ '#hex', … ], paper, paperColor, width }                 the colours and paper that new drawings start with
   Everything is data that is checked against fixed lists and limits when the pack is read (plookClean), kept on the theme (S.settings.customThemes[].look, so it syncs),
   and put on the page by plookCss / plookApply while that theme is selected. The person can switch each part off for themself (Settings → Appearance → "This theme also
   changes"), and what the person chose themself (a font, a resized panel) always wins over what a theme suggests.
   Function declarations only where migrate() reaches them while core.js is loading (plookClean and what it calls); they use literals, not the constants of later files. */
function plookHex(v) {
  const s = String(v == null ? '' : v).trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(s)) return s; if (/^#[0-9a-f]{3}$/.test(s)) return '#' + s.slice(1).replace(/./g, '$&$&'); return '';
}
function plookNum(v, lo, hi) { const n = typeof v === 'string' && v.trim() === '' ? NaN : +v; return Number.isFinite(n) && n >= lo && n <= hi ? n : null; }
// what a theme may change; raw is the theme as the file wrote it. warn: an array (a sentence is added for each thing left out) or nothing. Returns the clean parts, or null when there are none.
function plookClean(raw, warn, who) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const w = m => { if (Array.isArray(warn)) warn.push(`The theme “${who || 'theme'}”: ${m}`); }, out = {}, rows = v => { const a = Array.isArray(v) ? v : []; return a; };
  // ----- font -----
  const f = raw.font;
  if (f && typeof f === 'object' && !Array.isArray(f)) {
    const ids = ['system', 'humanist', 'geometric', 'rounded', 'serif', 'slab', 'mono', 'readable'], faces = [], fmt = { woff2: 'woff2', woff: 'woff', ttf: 'truetype', otf: 'opentype', sfnt: 'truetype' };
    for (const x of rows(f.faces).slice(0, 2)) {
      const nm = String(x && x.name != null ? x.name : '').replace(/[^A-Za-z0-9 _-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40), d = x && typeof x.data === 'string' ? x.data.trim() : '', m = /^data:font\/(woff2|woff|ttf|otf|sfnt);base64,[A-Za-z0-9+/=]+$/.exec(d.length <= 250000 ? d : '');
      if (!nm || !m) { w('a font file was left out (it needs a name, and has to be woff2, woff, ttf or otf embedded as data, up to about 180 KB).'); continue; }
      const wt = plookNum(x.weight, 100, 900); faces.push({ name: nm, data: d, format: fmt[m[1]], weight: wt ? Math.round(wt / 100) * 100 : 400, style: x.style === 'italic' ? 'italic' : 'normal' });
    }
    const pick = v => { const s = String(v == null ? '' : v); if (!s || s === 'default') return ''; if (ids.includes(s) || faces.some(q => q.name === s)) return s; w(`the font “${s.slice(0, 30)}” is not one OpenTick lists or one this theme embeds, so it was left out.`); return ''; };
    const lh0 = plookNum(f.lh, 85, 150), o = { ui: pick(f.ui), text: pick(f.text), code: pick(f.code), lh: lh0 ? Math.round(lh0 / 5) * 5 : 100, faces };
    if (o.ui || o.text || o.code || o.lh !== 100) out.font = o;
  } else if (f != null) w('“font” has to be an object.');
  // ----- sounds -----
  const s = raw.sounds;
  if (s && typeof s === 'object' && !Array.isArray(s)) {
    const names = ['done', 'undo', 'tick', 'add', 'sched', 'trash', 'start', 'chime', 'streak', 'error'], waves = ['sine', 'triangle', 'square', 'sawtooth'], o = {};
    for (const k of Object.keys(s).slice(0, 20)) {
      if (!names.includes(k)) { w(`“${String(k).slice(0, 20)}” is not a sound OpenTick plays (${names.join(', ')}), so it was left out.`); continue; }
      const notes = [];
      for (const n of rows(s[k]).slice(0, 8)) {
        const a = Array.isArray(n) ? n : n && typeof n === 'object' ? [n.freq != null ? n.freq : n.f, n.at, n.len, n.wave, n.gain, n.bell] : [], fr = plookNum(a[0], 40, 5000), at = plookNum(a[1] == null ? 0 : a[1], 0, 2), len = plookNum(a[2], 0.03, 1.5);
        if (fr == null || at == null || len == null || at + len > 2.5) continue;
        const g = a[4] == null ? 1 : plookNum(a[4], 0.05, 1); notes.push([Math.round(fr * 100) / 100, Math.round(at * 1000) / 1000, Math.round(len * 1000) / 1000, waves.includes(a[3]) ? a[3] : 'sine', g == null ? 1 : g, a[5] ? 1 : 0]);
      }
      if (notes.length) o[k] = notes; else w(`the sound “${k}” had no usable notes (each needs a frequency of 40 to 5000 Hz and a length of 0.03 to 1.5 s), so it was left out.`);
    }
    if (Object.keys(o).length) out.sounds = o;
  } else if (s != null) w('“sounds” has to be an object.');
  // ----- layout -----
  const l = raw.layout;
  if (l && typeof l === 'object' && !Array.isArray(l)) {
    const o = {}, one = (k, list) => { if (l[k] == null) return; if (list.includes(l[k])) o[k] = l[k]; else w(`“layout.${k}” has to be one of ${list.join(', ')}.`); }, rng = (k, lo, hi) => { if (l[k] == null) return; const n = plookNum(l[k], lo, hi); if (n == null) w(`“layout.${k}” has to be a number from ${lo} to ${hi}.`); else o[k] = Math.round(n); };
    one('rows', ['tight', 'normal', 'airy']); one('sidebar', ['left', 'right']); rng('radius', 0, 24); rng('sidebarWidth', 200, 420); rng('detailWidth', 300, 560);
    for (const k of Object.keys(l)) if (!['rows', 'sidebar', 'radius', 'sidebarWidth', 'detailWidth'].includes(k)) w(`“layout.${String(k).slice(0, 20)}” is not something a theme can change, so it was left out.`);
    if (Object.keys(o).length) out.layout = o;
  } else if (l != null) w('“layout” has to be an object.');
  // ----- glass -----
  const g = raw.glass;
  if (g && typeof g === 'object' && !Array.isArray(g)) {
    const n = typeof glassNorm === 'function' ? glassNorm(g) : g, o = {};
    for (const k of ['blur', 'tint', 'sat', 'edge', 'shine']) if (g[k] != null && g[k] !== '' && Number.isFinite(+n[k])) o[k] = +n[k];
    const wall = rows(g.wall).map(plookHex).filter(Boolean).slice(0, 4); if (wall.length >= 2) o.wall = wall; else if (g.wall != null) w('“glass.wall” needs two to four colours like #a8c8ff.');
    if (Object.keys(o).length) out.glass = o;
  } else if (g != null) w('“glass” has to be an object.');
  // ----- keyword colours -----
  const kw = raw.kw;
  if (kw && typeof kw === 'object' && !Array.isArray(kw)) {
    const kinds = ['date', 'time', 'dur', 'prio', 'tag', 'list', 'class', 'repeat', 'remind', 'contact', 'kind', 'custom'], o = {};
    for (const k of Object.keys(kw).slice(0, 20)) { const h = plookHex(kw[k]); if (!kinds.includes(k)) w(`“kw.${String(k).slice(0, 20)}” is not a kind of word OpenTick colours (${kinds.join(', ')}), so it was left out.`); else if (!h) w(`“kw.${k}” has to be a colour like #12a58c.`); else o[k] = h; }
    if (Object.keys(o).length) out.kw = o;
  } else if (kw != null) w('“kw” has to be an object.');
  // ----- drawing -----
  const d = raw.draw;
  if (d && typeof d === 'object' && !Array.isArray(d)) {
    const o = {}, pal = []; for (const c of rows(d.palette).slice(0, 24)) { const h = plookHex(c); if (h && !pal.includes(h)) pal.push(h); }
    if (pal.length) o.palette = pal.slice(0, 16); else if (d.palette != null) w('“draw.palette” needs colours like #1b1b1b.');
    if (d.paper != null) { if (['plain', 'grid', 'dots', 'lines'].includes(d.paper)) o.paper = d.paper; else w('“draw.paper” has to be plain, grid, dots or lines.'); }
    const pc = plookHex(d.paperColor); if (d.paperColor != null) { if (pc) o.paperColor = pc; else w('“draw.paperColor” has to be a colour like #fffdf5.'); }
    if (d.width != null) { const n = plookNum(d.width, 1, 24); if (n == null) w('“draw.width” has to be a number from 1 to 24.'); else o.width = Math.round(n); }
    if (Object.keys(o).length) out.draw = o;
  } else if (d != null) w('“draw” has to be an object.');
  return Object.keys(out).length ? out : null;
}

/* ---------- reading what is in use ---------- */
const PLOOK_NAMES = { font: 'a font', sounds: 'sounds', layout: 'the layout', glass: 'the glass look', kw: 'keyword colours', draw: 'drawing colours' };
function plookParts(look) { return Object.keys(PLOOK_NAMES).filter(k => look && look[k]); }
// the person's own switches (Settings → Appearance): a part is on unless the person turned it off
function plookTp() { const t = S.settings && S.settings.look && S.settings.look.tp; return t && typeof t === 'object' ? t : {}; }
function plookActive(part) {
  const c = typeof customTheme === 'function' ? customTheme(S.settings && S.settings.theme) : null, L = c && c.look;
  return L && L[part] && plookTp()[part] !== false ? L[part] : null;
}
function plookSound(name) { const s = plookActive('sounds'); return s && s[name] ? { n: s[name] } : null; }
function glassPack() { return plookActive('glass'); }
function plookDraw() { return plookActive('draw'); }
function plookWall(cols) {
  const at = ['12% 8%', '92% 12%', '72% 100%', '0% 90%'], size = ['60% 55%', '55% 60%', '65% 60%', '50% 50%'];
  const rgb = cols.map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))), avg = [0, 1, 2].map(i => Math.round(rgb.reduce((a, c) => a + c[i], 0) / rgb.length)), base = '#' + avg.map(v => v.toString(16).padStart(2, '0')).join('');
  return cols.map((h, i) => `radial-gradient(${size[i]} at ${at[i]},${h} 0%,transparent 70%)`).join(',') + ',' + base;
}
// the style rules for the selected theme's extras (scoped to that theme, like the rest of its CSS)
function plookCss(c) {
  const L = c && c.look; if (!L || !c.id) return ''; const tp = plookTp(), root = `html:root[data-custom="${c.id}"]`; let out = '', d = '';
  if (L.font && tp.font !== false) {
    const F = L.font, stack = (v, fb) => (!v ? '' : F.faces.some(q => q.name === v) ? `"${v}",${fb}` : lookFamily(v) || '');
    for (const q of F.faces) out += `@font-face{font-family:"${q.name}";src:url(${q.data}) format("${q.format}");font-weight:${q.weight};font-style:${q.style};font-display:swap}\n`;
    const ui = stack(F.ui, lookFamily('system')); if (ui) d += `--ot-font:${ui};`;
    const tx = stack(F.text, ui || lookFamily('system')); if (tx) d += `--ot-text-font:${tx};`;
    const cd = stack(F.code, lookFamily('mono')); if (cd) d += `--ot-code-font:${cd};`;
    if (F.lh !== 100) d += `--ot-lh:${F.lh / 100};`;
  }
  if (L.kw && tp.kw !== false) for (const [k, v] of Object.entries(L.kw)) d += `--kw-${k}:${v};`;
  if (L.glass && L.glass.wall && tp.glass !== false) d += `--g-wall:${plookWall(L.glass.wall)};`;
  if (L.draw && L.draw.paperColor && tp.draw !== false) d += `--dr-paper:${L.draw.paperColor};`;
  return out + (d ? `${root}{${d}}` : '');
}
// attributes and variables the layout rules (css/packlook.css) read; what the person set themself (a resized panel) is left alone
function plookApply() {
  if (typeof document === 'undefined' || !document.documentElement || !document.documentElement.style) return;
  const root = document.documentElement, st = root.style, lay = plookActive('layout'), u = (S.settings && S.settings.ui) || {};
  const attr = (k, v) => { if (v) root.setAttribute(k, v); else if (root.removeAttribute) root.removeAttribute(k); }, vr = (k, v) => { if (v) st.setProperty(k, v); else if (st.removeProperty) st.removeProperty(k); };
  attr('data-pl-rows', lay && lay.rows && lay.rows !== 'normal' ? lay.rows : ''); attr('data-pl-side', lay && lay.sidebar === 'right' ? 'right' : '');
  attr('data-pl-r', lay && lay.radius != null ? '1' : ''); vr('--pl-r', lay && lay.radius != null ? lay.radius + 'px' : '');
  vr('--pl-sw', lay && lay.sidebarWidth && u.sideW === 300 ? lay.sidebarWidth + 'px' : ''); vr('--pl-dw', lay && lay.detailWidth && u.detailW === 380 ? lay.detailWidth + 'px' : '');
  attr('data-pl-sw', lay && lay.sidebarWidth && u.sideW === 300 ? '1' : ''); attr('data-pl-dw', lay && lay.detailWidth && u.detailW === 380 ? '1' : '');
}

/* ---------- Settings → Appearance: the person's switches ---------- */
function plookSettingsHtml() {
  const c = typeof customTheme === 'function' ? customTheme(S.settings && S.settings.theme) : null, parts = plookParts(c && c.look); if (!parts.length) return '';
  const tp = plookTp();
  return `<div class="plk"><p class="hint">“${esc(c.name)}” also brings ${(n => n.length > 1 ? n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1] : n[0])(parts.map(k => PLOOK_NAMES[k]))}. Turn off anything you would rather keep as you have set it.</p>`
    + parts.map(k => `<label class="chkl"><input type="checkbox" data-plk="${k}"${tp[k] === false ? '' : ' checked'}> Use this theme’s ${PLOOK_NAMES[k].replace(/^(a|the) /, '')}</label>`).join('')
    + (c.look.sounds ? `<div class="mrow tight"><button type="button" class="btn sm" data-plkplay>Hear its sounds</button></div>` : '') + '</div>';
}
SET_REG.push(() => setPanel({
  tab: 'appearance', id: 'plook', order: 13, title: '', html: plookSettingsHtml,
  onClick(e) { if (e.target.closest('[data-plkplay]')) { const c = customTheme(S.settings.theme), k = Object.keys((c && c.look && c.look.sounds) || {}); k.forEach((n, i) => setTimeout(() => sfx(n, true), i * 700)); return true; } return false; },
  onChange(e) {
    const t = e.target; if (!t.dataset || !('plk' in t.dataset)) return false;
    const L = lookNorm(S.settings.look); L.tp = { ...L.tp }; if (t.checked) delete L.tp[t.dataset.plk]; else L.tp[t.dataset.plk] = false;
    S.settings.look = L; save(); applyTheme(); return true;
  },
}));

pk6Register({
  id: 'look',
  // (the parts are read with each theme: packs.js)
  need: pack => (pack.themes || []).some(t => t.look),
  has: () => false,
});
