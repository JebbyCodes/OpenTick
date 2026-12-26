/* OpenTick secedit: rename a section and change its icon and colour; how the phone's tab bar sizes itself. */

// the phone's tab bar is as tall as its tallest (wrapped) label; the page keeps that much room at the bottom through --tabh (secedit.css)
// --tabh: how tall the bar is when it is shown (the page keeps that much room); --tabv: how much of the bottom edge it covers right now (0 while it is hidden). The dock with the time and Sync, the + button,
// the toast and the batch bar all sit above --tabv, so a taller bar (wrapped labels, a big font, the home-indicator strip) never covers them
function tabHeightSync() {
  const el = $('#tabbar'); if (!el) return; const h = el.offsetHeight, st = document.documentElement && document.documentElement.style; if (!st) return;
  const rail = h > 0 && h > el.offsetWidth; // (on a short landscape phone screen the bar is a rail at the left: it takes width, not height)
  if (h > 0 && !rail) st.setProperty('--tabh', h + 'px'); st.setProperty('--tabv', (h > 0 && !rail ? h : 0) + 'px'); st.setProperty('--railw', (rail ? el.offsetWidth : 0) + 'px');
}
window.addEventListener('resize', () => { try { tabHeightSync(); } catch (e) { /* the bar is not on screen */ } });
window.addEventListener('orientationchange', () => { try { setTimeout(tabHeightSync, 120); } catch (e) { /* ignore */ } });
// the bar changes height without the window changing: labels wrap once the fonts are in, the section list changes, a note opens and hides it
if (typeof ResizeObserver === 'function' && typeof document !== 'undefined') { const el = document.getElementById && document.getElementById('tabbar'); if (el) { try { new ResizeObserver(() => { try { tabHeightSync(); } catch (e) { /* ignore */ } }).observe(el, { box: 'border-box' }); } catch (e) { /* no observer */ } } }

/* ---------- a section's own name, icon and colour ----------
   S.settings.secLook = { <section id>: { name, icon, color } }, each part optional (left out = the built-in one). It is a synced preference, so the
   sidebar looks the same on every device. Sections that a pack adds can be restyled the same way. The ids, the views inside and the order are untouched. */
function secLookNorm(v) {
  const out = {}; if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  for (const id of Object.keys(v).slice(0, 40)) {
    if (!/^[\w.:-]{1,48}$/.test(id) || !v[id] || typeof v[id] !== 'object') continue;
    const o = {}, x = v[id], name = typeof x.name === 'string' ? x.name.replace(/\s+/g, ' ').trim().slice(0, 40) : '', icon = typeof x.icon === 'string' ? x.icon.trim().slice(0, 40) : '', color = typeof x.color === 'string' && /^#[0-9a-f]{6}$/i.test(x.color) ? x.color.toLowerCase() : '';
    if (name) o.name = name; if (icon) o.icon = icon; if (color) o.color = color;
    if (Object.keys(o).length) out[id] = o;
  }
  return out;
}
function secLooked(s) { // a section entry [id, name, icon, views …] with the person's choices put over it
  const l = S.settings && S.settings.secLook && S.settings.secLook[s[0]]; if (!l) return s;
  const c = s.slice(); if (l.name) c[1] = l.name; if (l.icon) c[2] = l.icon; if (l.color) c.color = l.color; c.orig = s[1]; return c;
}
const secTitle = t => { const l = S.settings && S.settings.secLook; if (!l || typeof t !== 'string') return t; const s = SECTIONS.find(x => x[1] === t); return s && l[s[0]] && l[s[0]].name ? esc(l[s[0]].name) : t; }; // a page's heading carries its section's name
function secLookSet(id, patch) {
  const cur = { ...((S.settings.secLook || {})[id] || {}), ...patch }; const n = secLookNorm({ [id]: cur });
  const all = { ...(S.settings.secLook || {}) }; delete all[id]; if (n[id]) all[id] = n[id];
  S.settings.secLook = all; save(); // (History records it with the other settings: histx.js)
  renderSide(); renderTabbar(); if (typeof render === 'function') render();
}
// the editor under a section's row in Settings → Appearance
function secLookHtml(s) {
  const id = s[0], l = (S.settings.secLook || {})[id] || {}, orig = s.orig || s[1], cur = l.color || '';
  const ico = (x, z) => (typeof iconAny === 'function' ? iconAny(x, z) : ic(x, z));
  return `<div class="vrow vsub sl-ed" data-sl="${esc(id)}"><div class="sl-f"><label>Name<input type="text" data-sl-name value="${esc(l.name || '')}" placeholder="${esc(orig)}" maxlength="40" autocomplete="off" aria-label="Name of ${esc(orig)}"></label>`
    + `<div class="sl-r"><span>Icon</span><button type="button" class="btn sm" data-sl-icon>${ico(s[2], 16)} Choose…</button></div>`
    + `<div class="sl-r"><span>Colour</span><span class="sl-sw"><button type="button" class="sl-c${cur ? '' : ' on'}" data-sl-color="" title="Same as the theme" aria-label="Same as the theme"><i></i></button>${COLORS.map(([c, n]) => `<button type="button" class="sl-c${cur === c ? ' on' : ''}" data-sl-color="${c}" style="--c:${c}" title="${n}" aria-label="${n}"></button>`).join('')}<input type="color" data-sl-own value="${cur || '#4772fa'}" aria-label="Pick your own colour"></span></div>`
    + `<div class="sl-r"><button type="button" class="btn sm" data-sl-reset${(S.settings.secLook || {})[id] ? '' : ' disabled'}>Back to the original</button></div></div></div>`;
}
function secLookPanel() { // (registered by main.js once the list of Settings panels exists: this file is read before it)
  setPanel({
  tab: 'appearance', id: 'seclook', order: 9990, title: '', html: '',
  onClick(e, m) {
    const sb = e.target.closest('[data-seclook]'), refresh = () => { const b = $('#sbv', m); if (b) b.innerHTML = uiSidebarSettings(); };
    if (sb) { U.secEdit = U.secEdit === sb.dataset.seclook ? null : sb.dataset.seclook; refresh(); return true; }
    const ed = e.target.closest('[data-sl]'); if (!ed) return false; const id = ed.dataset.sl;
    if (e.target.closest('[data-sl-icon]')) { const s = secsAll().find(x => x[0] === id); pickIcon(s ? s[2] : '', 'var(--acc)', 'Icon for ' + (s ? (s.orig || s[1]) : 'the section')).then(v => { if (v !== null) secLookSet(id, { icon: v }); }); return true; }
    const c = e.target.closest('[data-sl-color]'); if (c) { secLookSet(id, { color: c.dataset.slColor }); refresh(); return true; }
    if (e.target.closest('[data-sl-reset]')) { const all = { ...(S.settings.secLook || {}) }; delete all[id]; S.settings.secLook = all; save(); renderSide(); renderTabbar(); render(); refresh(); return true; }
    return false;
  },
  onChange(e, m) {
    const ed = e.target.closest && e.target.closest('[data-sl]'); if (!ed) return false; const id = ed.dataset.sl;
    if (e.target.matches('[data-sl-name]')) { secLookSet(id, { name: e.target.value }); return true; }
    if (e.target.matches('[data-sl-own]')) { secLookSet(id, { color: e.target.value }); const b = $('#sbv', m); if (b) b.innerHTML = uiSidebarSettings(); return true; }
    return false;
  },
});
}
SET_REG.push(secLookPanel);
