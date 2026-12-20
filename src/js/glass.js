/* OpenTick glass (0.11): the numbers behind the Glass theme (glass.css) and the part of it that moves.
   Settings -> Appearance -> Glass: how much the glass blurs what is behind it, how tinted it is, how vivid the colour behind comes through, how bright its edge is,
   whether a highlight follows the pointer, and "Solid panes" for anyone who would rather have none of it. They are the variables --g-blur / --g-tint / --g-sat / --g-edge / --g-shine
   on the page root, and only matter while a glass theme is on. S.settings.glass = { blur, tint, sat, edge, shine, solid } (a synced preference). A pack's theme sets the same
   numbers through glassFrom() (packlook.js). glassNorm is a function declaration: migrate() calls it while core.js is still loading. */
function glassNorm(g) {
  const n = (v, lo, hi, d) => { v = Math.round(Number(v)); return isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; }; g = g && typeof g === 'object' ? g : {};
  return { blur: n(g.blur, 0, 60, 28), tint: n(g.tint, 20, 96, 62), sat: n(g.sat, 100, 260, 180), edge: n(g.edge, 0, 100, 55), shine: g.shine === false || g.shine === 0 ? 0 : n(g.shine, 0, 60, 22), solid: g.solid === true };
}
const glassIs = () => /^glass/.test(document.documentElement.dataset.theme || '') && !document.documentElement.dataset.custom;
// a pack theme's glass numbers (or a theme the person imported), over the person's own: the same limits
function glassFrom(base, over) { return glassNorm({ ...glassNorm(base), ...(over && typeof over === 'object' ? over : {}) }); }
function glassApply() {
  const root = document.documentElement; if (!root || !root.style) return; const on = /^glass/.test((root.dataset && root.dataset.theme) || '');
  const g = glassNorm(S.settings && S.settings.glass), over = typeof glassPack === 'function' ? glassPack() : null, f0 = over ? glassFrom(g, over) : g, f = f0.solid ? { ...f0, blur: 0, tint: 96, sat: 100, shine: 0 } : f0; // (solid panes: the same numbers the stylesheet's own rule gives, since these set on the root win over it)
  if (!on) { for (const v of ['--g-blur', '--g-tint', '--g-sat', '--g-edge', '--g-shine']) root.style.removeProperty(v); if (root.removeAttribute) root.removeAttribute('data-glass-solid'); glassWatch(false); return; }
  root.style.setProperty('--g-blur', f.blur + 'px'); root.style.setProperty('--g-tint', f.tint + '%'); root.style.setProperty('--g-sat', f.sat + '%'); root.style.setProperty('--g-edge', String(f.edge / 100)); root.style.setProperty('--g-shine', String(f.shine / 100));
  if (f.solid) root.setAttribute('data-glass-solid', ''); else if (root.removeAttribute) root.removeAttribute('data-glass-solid');
  glassWatch(f.shine > 0 && !f.solid && typeof motionOK === 'function' && motionOK());
}
/* the highlight that follows the pointer: one listener on the page, one element at a time (the pane under the pointer), moved at most once a frame */
var GLASS_W = null, GLASS_RAF = 0, GLASS_EL = null, GLASS_XY = null;
const GLASS_SEL = '#side, #detail, #main, #tabbar, .mbox, .ctx, #toast, .gl';
function glassMove(e) {
  GLASS_XY = e; if (GLASS_RAF) return;
  GLASS_RAF = requestAnimationFrame(() => {
    GLASS_RAF = 0; const ev = GLASS_XY; if (!ev) return; const el = ev.target && ev.target.closest ? ev.target.closest(GLASS_SEL) : null;
    if (GLASS_EL && GLASS_EL !== el) { GLASS_EL.style.removeProperty('--gx'); GLASS_EL.style.removeProperty('--gy'); }
    GLASS_EL = el; if (!el) return; const r = el.getBoundingClientRect(); if (!r.width || !r.height) return;
    el.style.setProperty('--gx', Math.round((ev.clientX - r.left) / r.width * 100) + '%'); el.style.setProperty('--gy', Math.round((ev.clientY - r.top) / r.height * 100) + '%');
  });
}
function glassWatch(on) {
  if (typeof document === 'undefined' || !document.addEventListener) return; if (on && !GLASS_W) { GLASS_W = glassMove; document.addEventListener('pointermove', GLASS_W, { passive: true }); }
  else if (!on && GLASS_W) { document.removeEventListener('pointermove', GLASS_W); GLASS_W = null; if (GLASS_EL) { GLASS_EL.style.removeProperty('--gx'); GLASS_EL.style.removeProperty('--gy'); GLASS_EL = null; } }
}
function glassSave(patch) { S.settings.glass = glassNorm({ ...glassNorm(S.settings.glass), ...patch }); save(); glassApply(); }
const GLASS_ROWS = [['blur', 'Blur', 0, 60, 'px', 'How much the glass blurs what is behind it'], ['tint', 'Tint', 20, 96, '%', 'How much of the glass colour covers what is behind (more is easier to read)'], ['sat', 'Colour', 100, 260, '%', 'How vivid the colours behind come through'], ['edge', 'Edge', 0, 100, '%', 'How bright the rim of the glass is'], ['shine', 'Shine', 0, 60, '%', 'The highlight that follows your pointer (0 turns it off)']];
function glassSettingsHtml() {
  const g = glassNorm(S.settings.glass), on = /^glass/.test(S.settings.theme || '');
  return `<div class="gl-set">${on ? '' : `<p class="hint">These apply while a Glass theme is on. <button type="button" class="btn sm" data-glasson="glass">Use Glass</button> <button type="button" class="btn sm" data-glasson="glass-dark">Use Glass Dark</button></p>`}
${GLASS_ROWS.map(([k, n, lo, hi, u, d]) => `<div class="row"><label for="gl-${k}">${n}</label><input type="range" id="gl-${k}" data-glk="${k}" min="${lo}" max="${hi}" value="${g[k]}" aria-describedby="gl-${k}-d"><output for="gl-${k}">${g[k]}${u}</output></div><div class="hint" id="gl-${k}-d" style="margin:-4px 0 4px">${d}</div>`).join('')}
<label class="chkl"><input type="checkbox" data-glsolid${g.solid ? ' checked' : ''}> Solid panes (no transparency at all)</label>
<div class="gl-prev" aria-hidden="true"><i>Glass</i></div><div class="mrow"><button type="button" class="btn sm" data-glreset>Back to the defaults</button></div></div>`;
}
SET_REG.push(() => setPanel({
  tab: 'appearance', id: 'glass', order: 35, title: 'Glass', html: glassSettingsHtml,
  onClick(e, m) {
    const on = e.target.closest('[data-glasson]'); if (on) { prefSet('theme', on.dataset.glasson); applyTheme(); setPanelRefresh('glass'); return true; }
    if (e.target.closest('[data-glreset]')) { S.settings.glass = glassNorm(null); save(); glassApply(); setPanelRefresh('glass'); return true; } return false;
  },
  onChange(e) {
    const t = e.target; if (!t.dataset) return false;
    if ('glk' in t.dataset) { glassSave({ [t.dataset.glk]: t.value }); const o = t.parentNode.querySelector('output'); if (o) o.textContent = t.value + (GLASS_ROWS.find(r => r[0] === t.dataset.glk) || [])[4]; return true; }
    if ('glsolid' in t.dataset) { glassSave({ solid: t.checked }); return true; } return false;
  },
}));
