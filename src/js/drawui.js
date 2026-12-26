/* OpenTick drawui: the drawing editor (a full window over the app; draw.js is the data and the geometry, drawio.js the pictures and files).
   Pen, marker, highlighter, eraser (whole stroke or just the part touched), lines, arrows, shapes, polygons, text, select / move / resize, undo, zoom and pan.
   Made for pens: the pressure of a smart pen shapes the line, the eraser end of a Wacom / Lenovo pen erases, the barrel button does what Settings says, and a resting
   palm is ignored (touch can pan and zoom instead). Strokes are collected from the pointer's coalesced events (every sample the pen made, not one per frame), the strokes
   already made sit on one canvas that is redrawn only when something changes, and the stroke being made is drawn alone on a second canvas, so a long drawing stays smooth.
   Nothing is lost on the way: each stroke is saved as it is finished (S.drawings, synced like a note), and Undo goes back through up to 200 steps. */
let DW = null;
const DW_TOOLS = [['select', 'Select and move (V)'], ['pen', 'Pen (P)'], ['marker', 'Marker (M)'], ['hi', 'Highlighter (H)'], ['eraser', 'Eraser (E)'], ['line', 'Line (L)'], ['arrow', 'Arrow (A)'], ['rect', 'Rectangle (R)'], ['rrect', 'Rounded rectangle'],
  ['ellipse', 'Ellipse (O)'], ['tri', 'Triangle'], ['star', 'Star'], ['poly', 'Polygon (G): click the corners, Enter to finish'], ['text', 'Text (T)'], ['hand', 'Move the page (hold Space)']];
const DW_KEYS = { v: 'select', p: 'pen', m: 'marker', h: 'hi', e: 'eraser', l: 'line', a: 'arrow', r: 'rect', o: 'ellipse', g: 'poly', t: 'text' };
const DW_SHAPES = ['line', 'arrow', 'rect', 'rrect', 'ellipse', 'tri', 'star'];
const DW_PAGES = [['Wide (1200 × 800)', 1200, 800], ['Square (1000 × 1000)', 1000, 1000], ['A4 portrait (1000 × 1414)', 1000, 1414], ['A4 landscape (1414 × 1000)', 1414, 1000], ['Phone screen (800 × 1400)', 800, 1400], ['Slide (1600 × 900)', 1600, 900]];
const DW_LOOKS = [['light', 'Light (paper as saved)'], ['dark', 'Dark (a light paper shown dark)'], ['follow', 'Follow the app (light or dark)']];
const DW_PAPERS = [['#ffffff', 'White'], ['#fffbe6', 'Cream'], ['#eef1f6', 'Grey'], ['#1c1c1e', 'Dark'], ['#000000', 'Black'], ['', 'Transparent']];

const dwClamp = (x, a, b) => Math.min(b, Math.max(a, x));
const dwMix = (a, b, t) => { const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); const x = p(a), y = p(b); return '#' + x.map((v, i) => Math.round(v * (1 - t) + y[i] * t).toString(16).padStart(2, '0')).join(''); };
const dwMake = raw => (drClean([raw]) || [])[0] || null;
// the colour a new drawing starts with: the one chosen in Settings, else dark ink on light paper and light ink on dark paper
const dwInk = d => DW && DW.cfg.color ? DW.cfg.color : (d && d.paper && drDark(d.paper) ? '#ffffff' : '#1d2021');
const dwPalettes = () => {
  const th = typeof plookDraw === 'function' ? plookDraw() : null, out = [];
  if (th && th.palette) out.push({ name: 'This theme', colors: th.palette });
  out.push({ name: 'Colours', colors: DR_PALETTE });
  for (const k of drKits()) for (const p of k.palettes) out.push({ name: p.name + ' · ' + k.packName, colors: p.colors });
  return out;
};

/* ---------- opening and closing ---------- */
function dwEdit(id, o) {
  o = o || {}; if (DW) return Promise.resolve(null);
  const cfg = drCfg(); let d = id ? drById(id) : null; const wasStored = !!d;
  if (!d) { d = o.drawing || drNew({ name: o.name || '', w: o.w || (window.innerWidth < 700 ? 800 : 1200), h: o.h || (window.innerWidth < 700 ? 1100 : 800), bg: o.bg || cfg.bg, paper: o.paper != null ? o.paper : cfg.paper, strokes: o.strokes || [], from: o.from }); if (!o.drawing && !o.fromTheme) { const th = typeof plookDraw === 'function' ? plookDraw() : null; if (th && th.paperColor && o.paper == null) d.paper = th.paperColor; if (th && th.paper && !o.bg) d.bg = th.paper; } }
  return new Promise(res => {
    const back = document.activeElement, root = document.createElement('div'); root.id = 'dwed'; root.className = 'dwed'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'Drawing editor');
    DW = { d, isNew: !wasStored, cfg, tool: cfg.tool === 'select' && !d.strokes.length ? 'pen' : cfg.tool, color: dwInk(d), width: cfg.width, opacity: cfg.opacity, fill: cfg.fill, view: { x: 0, y: 0, k: 1 }, undo: [], redo: [], sel: new Set(), ptrs: new Map(), root, res, back, penAt: -1e9, fit: true, look: drLook(), hard: new Map() };
    root.innerHTML = dwHtml(); document.body.append(root); document.body.classList.add('dw-open');
    DW.stage = $('.dw-stage', root); DW.base = $('.dw-base', root); DW.live = $('.dw-live', root); DW.status = $('.dw-status', root);
    dwBind(root); dwResize(); dwFit(); dwRedraw(); dwSyncUi(); const nm = $('.dw-name', root); if (nm) nm.value = d.name || '';
    DW.ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { if (DW) { dwResize(); } }) : null; if (DW.ro) DW.ro.observe(DW.stage);
    if (DW.stage.focus) DW.stage.focus({ preventScroll: true });
  });
}
function dwClose() {
  if (!DW) return; dwTextEnd(true); clearTimeout(DW.sv); const d = DW.d;
  if (DW.isNew && !d.strokes.length && !d.img) drRemove(d.id); else if (drById(d.id)) { d.updated = Date.now(); save(); }
  drCfgSet({ tool: DW.tool === 'hand' ? 'pen' : DW.tool, color: DW.picked ? DW.color : DW.cfg.color, width: DW.width, opacity: DW.opacity, fill: DW.fill, recent: DW.cfg.recent });
  const id = drById(d.id) ? d.id : null, { res, back, root } = DW; if (DW.ro) DW.ro.disconnect(); window.removeEventListener('keyup', DW.keyup);
  root.remove(); document.body.classList.remove('dw-open'); DW = null; if (typeof dwRefresh === 'function') dwRefresh(id); try { if (back && back.focus) back.focus(); } catch (e) { /* the button may be gone */ }
  res(id);
}
function dwHtml() {
  const tools = DW_TOOLS.map(([k, t]) => `<button type="button" class="dw-tb" data-dwt="${k}" title="${esc(t)}" aria-label="${esc(t.replace(/ \(.*$/, ''))}" aria-pressed="false">${ic('dw-' + k, 20)}</button>`).join('');
  return `<div class="dw-top"><button type="button" class="btn pri dw-done" data-dw="close">Done</button><input class="dw-name" type="text" maxlength="80" placeholder="Name this drawing" aria-label="Name of the drawing">
    <span class="dw-sp"></span>
    <button type="button" class="ib" data-dw="undo" title="Undo (Ctrl+Z)" aria-label="Undo">${ic('undo', 18)}</button><button type="button" class="ib" data-dw="redo" title="Redo (Ctrl+Shift+Z)" aria-label="Redo">${ic('redo', 18)}</button>
    <button type="button" class="ib" data-dw="zout" title="Zoom out (−)" aria-label="Zoom out">${ic('minus', 18)}</button><button type="button" class="dw-zoom" data-dw="fit" title="Fit the page (0)" aria-label="Zoom: fit the page">100%</button><button type="button" class="ib" data-dw="zin" title="Zoom in (+)" aria-label="Zoom in">${ic('plus', 18)}</button>
    <button type="button" class="ib" data-dw="page" title="Page: size and paper" aria-label="Page: size and paper">${ic('dw-grid', 18)}</button>
    <button type="button" class="ib dw-kit" data-dw="kit" title="Stencils from your packs" aria-label="Stencils from your packs" hidden>${ic('dw-palette', 18)}</button>
    <button type="button" class="ib" data-dw="more" title="Export, import and more" aria-label="Export, import and more">${ic('more', 18)}</button></div>
  <div class="dw-stage" tabindex="-1"><canvas class="dw-base"></canvas><canvas class="dw-live"></canvas><textarea class="dw-ta" hidden aria-label="Text" rows="1"></textarea><div class="dw-status" role="status" aria-live="polite"></div><div class="dw-hint" role="status" hidden><span class="dw-hint-t"></span><span class="dw-hint-b"><button type="button" class="btn sm" data-dw="look-adapt">Outline them</button><button type="button" class="btn sm" data-dw="look-light">Show the page as saved</button><button type="button" class="ib sm" data-dw="look-hide" title="Dismiss" aria-label="Dismiss">${ic('x', 14)}</button></span></div></div>
  <div class="dw-dock"><div class="dw-tools" role="toolbar" aria-label="Drawing tools">${tools}</div>
    <div class="dw-opts"><div class="dw-sws" role="group" aria-label="Colours"></div>
      <label class="dw-rng"><span>Size</span><input type="range" min="1" max="60" step="1" data-dwr="width" aria-label="Line size"><b data-dwv="width"></b></label>
      <label class="dw-rng"><span>Opacity</span><input type="range" min="5" max="100" step="5" data-dwr="opacity" aria-label="Opacity"><b data-dwv="opacity"></b></label>
      <label class="dw-chk"><input type="checkbox" data-dwc="fill"> Fill</label><input type="color" class="dw-fillc" data-dwfc aria-label="Fill colour" title="Fill colour">
      <span class="dw-selbar" hidden><button type="button" class="btn sm" data-dw="dup">Duplicate</button><button type="button" class="btn sm" data-dw="front">To front</button><button type="button" class="btn sm" data-dw="back">To back</button><button type="button" class="btn sm danger" data-dw="del">Delete</button></span></div></div>`;
}
function dwBind(root) {
  const st = DW.stage; root.addEventListener('keydown', dwKey); DW.keyup = e => { if (DW && e.key === ' ') DW.space = false; }; window.addEventListener('keyup', DW.keyup);
  st.addEventListener('pointerdown', dwDown); st.addEventListener('pointermove', dwMove); st.addEventListener('pointerup', dwUp); st.addEventListener('pointercancel', dwUp); st.addEventListener('lostpointercapture', e => { if (DW && DW.ptrs) DW.ptrs.delete(e.pointerId); });
  st.addEventListener('pointerenter', e => { if (DW && e.pointerType === 'pen') DW.penAt = performance.now(); }); st.addEventListener('contextmenu', e => e.preventDefault()); st.addEventListener('mousedown', e => { if (e.target === DW.stage || e.target.tagName === 'CANVAS') e.preventDefault(); });
  st.addEventListener('wheel', dwWheel, { passive: false }); st.addEventListener('dblclick', dwDbl);
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-dwt],[data-dw],[data-sw]'); if (!t) { if (DW.pop && !e.target.closest('.dw-pop')) dwPop(); return; }
    if (t.dataset.dwt) { dwTool(t.dataset.dwt); return; }
    if (t.dataset.sw) { dwColor(t.dataset.sw); return; }
    dwDo(t.dataset.dw, t);
  });
  root.addEventListener('input', e => {
    const t = e.target; if (t.dataset.dwr) { const v = +t.value; if (t.dataset.dwr === 'width') DW.width = v; else DW.opacity = v / 100; dwSyncUi(); if (DW.sel.size) dwRestyle({ [t.dataset.dwr === 'width' ? 'w' : 'o']: t.dataset.dwr === 'width' ? v : v / 100 }, true); }
    else if (t.dataset.dwfc != null) { DW.cfg.fillColor = t.value; DW.fill = true; dwSyncUi(); if (DW.sel.size) dwRestyle({ f: t.value }, true); }
    else if (t.classList.contains('dw-name')) { DW.d.name = t.value.slice(0, 80); dwTouch(true); }
    else if (t.dataset.dwcol != null) { dwColor(t.value, true); }
  });
  root.addEventListener('change', e => {
    const t = e.target; if (t.dataset.dwc === 'fill') { DW.fill = t.checked; dwSyncUi(); if (DW.sel.size) dwRestyle({ f: t.checked ? dwFillOf(DW.color) : '' }); }
    else if (t.dataset.dwcol != null) { dwColor(t.value, false); } else if (t.dataset.dwr) dwRestyleDone();
  });
}
function dwFillOf(c) { return DW.cfg.fillColor || dwMix(c, DW.d.paper || '#ffffff', 0.78); }
function dwSay(t) { if (DW && DW.status) { DW.status.textContent = t; DW.status.classList.add('on'); clearTimeout(DW.sayT); DW.sayT = setTimeout(() => { if (DW && DW.status) DW.status.classList.remove('on'); }, 2600); } }

/* ---------- what the controls show ---------- */
function dwSyncUi() {
  if (!DW) return; const r = DW.root, d = DW.d, sel = DW.sel.size > 0;
  for (const b of $$('[data-dwt]', r)) { const on = b.dataset.dwt === DW.tool; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
  const u = $('[data-dw=undo]', r), rd = $('[data-dw=redo]', r); if (u) u.disabled = !DW.undo.length; if (rd) rd.disabled = !DW.redo.length;
  const z = $('.dw-zoom', r); if (z) z.textContent = Math.round(DW.view.k * 100) + '%';
  const w = $('[data-dwr=width]', r), o = $('[data-dwr=opacity]', r); if (w && w !== document.activeElement) w.value = DW.width; if (o && o !== document.activeElement) o.value = Math.round(DW.opacity * 100);
  const wv = $('[data-dwv=width]', r), ov = $('[data-dwv=opacity]', r); if (wv) wv.textContent = DW.width; if (ov) ov.textContent = Math.round(DW.opacity * 100) + '%';
  const fc = $('[data-dwc=fill]', r); if (fc) fc.checked = !!DW.fill; const fcol = $('[data-dwfc]', r); if (fcol) { fcol.value = DW.cfg.fillColor || dwFillOf(DW.color); fcol.hidden = !DW.fill; }
  const sb = $('.dw-selbar', r); if (sb) sb.hidden = !sel; const kit = $('.dw-kit', r); if (kit) kit.hidden = !drKits().some(k => k.stencils.length);
  dwSwatches(); DW.stage.dataset.tool = DW.tool;
  const sz = $('.dw-name', r); if (sz) sz.placeholder = 'Name this drawing (' + d.w + ' × ' + d.h + ')';
}
function dwSwatches() {
  const box = $('.dw-sws', DW.root); if (!box) return; const sig = DW.color + '|' + DW.cfg.recent.join() + '|' + dwPalettes().map(p => p.colors.join()).join(';'); if (box.dataset.sig === sig) return; box.dataset.sig = sig;
  const sw = c => `<button type="button" class="dw-sw${c === DW.color ? ' on' : ''}" data-sw="${c}" style="--c:${c}" title="${c}" aria-label="Colour ${c}" aria-pressed="${c === DW.color}"></button>`;
  let h = ''; for (const p of dwPalettes()) h += `<span class="dw-pal" title="${esc(p.name)}">${p.colors.map(sw).join('')}</span>`;
  if (DW.cfg.recent.length) h += `<span class="dw-pal" title="Recent">${DW.cfg.recent.map(sw).join('')}</span>`;
  h += `<label class="dw-sw cust" title="Any colour" style="--c:${DW.color}"><input type="color" data-dwcol value="${DW.color}" aria-label="Pick any colour"></label>`; box.innerHTML = h;
}
function dwColor(c, live) {
  c = drCol(c, ''); if (!c) return; DW.color = c; DW.picked = true;
  if (!live) { DW.cfg.recent = [c, ...DW.cfg.recent.filter(x => x !== c)].slice(0, 12); DW.cfg.recent = DW.cfg.recent.filter(x => !DR_PALETTE.includes(x)); }
  if (DW.sel.size) dwRestyle({ c, ...(DW.fill ? { f: dwFillOf(c) } : {}) }, live); dwSyncUi();
}
function dwTool(t) {
  if (!DW) return; dwTextEnd(true); DW.poly = null; DW.tool = t; if (t !== 'select') DW.sel.clear(); dwSyncUi(); dwLive(); dwSay((DW_TOOLS.find(x => x[0] === t) || [0, t])[1]);
}

/* ---------- the page on screen ---------- */
function dwResize() {
  const st = DW.stage, r = st.getBoundingClientRect(), dpr = Math.min(3, window.devicePixelRatio || 1); DW.dpr = dpr; DW.sw = r.width; DW.sh = r.height;
  for (const c of [DW.base, DW.live]) { c.width = Math.max(1, Math.round(r.width * dpr)); c.height = Math.max(1, Math.round(r.height * dpr)); c.style.width = r.width + 'px'; c.style.height = r.height + 'px'; }
  if (DW.fit) dwFit(); dwRedraw(); dwLive();
}
function dwFit() { const d = DW.d, pad = 20, k = dwClamp(Math.min((DW.sw - pad * 2) / d.w, (DW.sh - pad * 2) / d.h), 0.05, 6); DW.view = { k, x: (DW.sw - d.w * k) / 2, y: (DW.sh - d.h * k) / 2 }; DW.fit = true; dwSyncUi(); }
function dwZoom(f, cx, cy) {
  const v = DW.view, k = dwClamp(v.k * f, 0.05, 12); if (cx == null) { cx = DW.sw / 2; cy = DW.sh / 2; }
  DW.view = { k, x: cx - (cx - v.x) * (k / v.k), y: cy - (cy - v.y) * (k / v.k) }; DW.fit = false; dwRedraw(); dwLive(); dwSyncUi();
}
// how the page LOOKS on this device (light / dark, and whether hard-to-see ink gets a halo); nothing here is saved into the drawing
const dwBack = () => drShownPaper(DW.d.paper, DW.look.view) || drBackdrop('', DW.look.view, '');
const dwDesk = () => (DW.desk === undefined ? (DW.desk = drParseColor(getComputedStyle(DW.stage).backgroundColor) || '') : DW.desk); // the colour around the page, as the theme makes it
const dwChrome = () => drChrome(dwBack(), dwDesk());
const dwHalo = s => (DW.look.adapt && drHardToSee(s, dwBack()) ? { halo: drHaloFor(s) } : null);
function dwRedraw(o) {
  if (!DW) return; o = o || {}; const c = DW.base, g = c.getContext('2d'); if (!g) return; const v = DW.view, dp = DW.dpr;
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); g.setTransform(dp * v.k, 0, 0, dp * v.k, dp * v.x, dp * v.y);
  drPaintPage(g, DW.d, { editor: true, view: DW.look.view, desk: dwDesk(), px: 1 / v.k, onImg: () => { if (DW) dwRedraw(); } });
  const skip = o.skip; for (const s of o.strokes || DW.d.strokes) if (!skip || !skip.has(s.id)) drPaintStroke(g, s, dwHalo(s));
  dwHint();
}
// the strokes that are hard to see on this page, and a way out that is never taken silently
function dwHard() { const bk = dwBack(); let n = 0; for (const s of DW.d.strokes) { const k = s.c + '|' + s.o + '|' + s.k + '|' + bk; let h = DW.hard.get(k); if (h === undefined) { h = drHardToSee(s, bk); if (DW.hard.size > 400) DW.hard.clear(); DW.hard.set(k, h); } if (h) n++; } return n; }
function dwHint() {
  const el = $('.dw-hint', DW.root); if (!el) return; const n = DW.look.adapt || DW.hintOff || DW.look.view !== 'dark' ? 0 : dwHard(); // only a page that was turned dark can hide ink that was visible on the paper it was drawn on
  el.hidden = !n; if (!n) return; $('.dw-hint-t', el).textContent = (n === 1 ? '1 stroke is' : n + ' strokes are') + ' hard to see on this dark page. Their colours are not changed.';
}
// change how pages look on this device (a setting of this device: it is not part of any drawing)
function dwSetLook(patch) { drCfgSet(patch); DW.look = drLook(); DW.hard.clear(); DW.hintOff = false; dwRedraw(); dwLive(); dwSyncUi(); toast(patch.adapt != null ? (patch.adapt ? 'Hard-to-see strokes get an outline on this screen' : 'No outline on strokes') : 'Page look: ' + (DW_LOOKS.find(l => l[0] === patch.view) || [0, ''])[1].split(' (')[0]); }
let dwRaf = 0;
function dwLive() { if (!DW || dwRaf) return; dwRaf = requestAnimationFrame(() => { dwRaf = 0; if (DW) dwPaintLive(); }); }
function dwPaintLive() {
  const c = DW.live, g = c.getContext('2d'), v = DW.view, dp = DW.dpr, lv = DW.lv; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); g.setTransform(dp * v.k, 0, 0, dp * v.k, dp * v.x, dp * v.y);
  const px = 1 / v.k;
  if (lv) {
    if (lv.kind === 'free') { const s = lv.straight ? dwMake({ k: 'line', c: DW.color, o: lv.o, w: lv.w, p: lv.straight }) : dwFreeStroke(lv, true); if (s) drPaintStroke(g, s, dwHalo(s)); }
    else if (lv.kind === 'shape') { const s = dwShapeStroke(lv); if (s) drPaintStroke(g, s, dwHalo(s)); }
    else if (lv.kind === 'move' || lv.kind === 'scale') for (const s of lv.preview || []) drPaintStroke(g, s, dwHalo(s));
    else if (lv.kind === 'marquee') { g.save(); g.setLineDash([5 * px, 4 * px]); g.lineWidth = px * 1.2; g.strokeStyle = dwChrome().acc; g.fillStyle = dwChrome().acc + '1a'; const x = Math.min(lv.a[0], lv.b[0]), y = Math.min(lv.a[1], lv.b[1]); g.fillRect(x, y, Math.abs(lv.b[0] - lv.a[0]), Math.abs(lv.b[1] - lv.a[1])); g.strokeRect(x, y, Math.abs(lv.b[0] - lv.a[0]), Math.abs(lv.b[1] - lv.a[1])); g.restore(); }
  }
  if (DW.poly) { const p = DW.poly, pts = p.pts.slice(); if (p.cur) pts.push(p.cur); const s = pts.length > 1 ? dwMake({ k: 'poly', c: DW.color, o: DW.opacity, w: DW.width, p: pts.flat(), z: 0 }) : null; if (s) drPaintStroke(g, s, dwHalo(s)); g.save(); g.fillStyle = dwChrome().acc; for (const [i, q] of p.pts.entries()) { g.beginPath(); g.arc(q[0], q[1], (i ? 3.5 : 5.5) * px, 0, 7); g.fill(); } g.restore(); }
  if (DW.sel.size && !(lv && (lv.kind === 'move' || lv.kind === 'scale'))) dwPaintSel(g, px);
  else if (lv && (lv.kind === 'move' || lv.kind === 'scale') && lv.preview && lv.preview.length) dwPaintSel(g, px, lv.preview);
  if (DW.hover && (DW.tool === 'eraser' || (lv && lv.kind === 'erase'))) { g.save(); g.lineWidth = px * 1.2; g.strokeStyle = dwChrome().ring; g.setLineDash([3 * px, 3 * px]); g.beginPath(); g.arc(DW.hover[0], DW.hover[1], dwEraseR(), 0, 7); g.stroke(); g.restore(); }
}
function dwSelBox(list) { const l = list || DW.d.strokes.filter(s => DW.sel.has(s.id)); return drBBoxAll(l); }
function dwPaintSel(g, px, list) {
  const b = dwSelBox(list); if (!b) return; const ch = dwChrome(); g.save(); g.lineWidth = px * 1.2; g.strokeStyle = ch.acc; g.setLineDash([5 * px, 4 * px]); g.strokeRect(b.l, b.t, b.r - b.l, b.b - b.t); g.setLineDash([]); g.fillStyle = ch.handle;
  for (const [x, y] of [[b.l, b.t], [b.r, b.t], [b.r, b.b], [b.l, b.b]]) { g.beginPath(); g.rect(x - 5 * px, y - 5 * px, 10 * px, 10 * px); g.fill(); g.stroke(); } g.restore();
}
const dwEraseR = () => (9 + DW.width * 1.4) / DW.view.k;

/* ---------- pointer input ---------- */
const dwPt = e => { const r = DW.rect || DW.stage.getBoundingClientRect(), v = DW.view; return [(e.clientX - r.left - v.x) / v.k, (e.clientY - r.top - v.y) / v.k]; };
function dwGestStart() { const a = [...DW.ptrs.values()]; const cx = (a[0].x + a[1].x) / 2, cy = (a[0].y + a[1].y) / 2, dist = Math.hypot(a[1].x - a[0].x, a[1].y - a[0].y) || 1; return { cx, cy, dist, view: { ...DW.view } }; }
function dwCancelLive() { DW.lv = null; clearTimeout(DW.holdT); dwLive(); }
function dwDown(e) {
  if (!DW || (e.target.closest && e.target.closest('.dw-hint'))) return; /* the hint's buttons are buttons, not paper */
  const st = DW.stage; DW.rect = st.getBoundingClientRect(); if (e.pointerType === 'pen') DW.penAt = performance.now();
  if (DW.text) { e.preventDefault(); dwTextEnd(true); return; } if (document.activeElement !== st && st.focus) st.focus({ preventScroll: true });
  if (e.pointerType === 'touch') {
    DW.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (DW.ptrs.size >= 2) { dwCancelLive(); DW.pan = null; DW.gest = dwGestStart(); try { st.setPointerCapture(e.pointerId); } catch (x) { /* ok */ } e.preventDefault(); return; }
    if (DW.cfg.palm && performance.now() - DW.penAt < 1500) return; // a hand resting next to the pen
    if (DW.cfg.stylus) { DW.pan = { x: e.clientX, y: e.clientY, vx: DW.view.x, vy: DW.view.y }; try { st.setPointerCapture(e.pointerId); } catch (x) { /* ok */ } e.preventDefault(); return; }
  }
  if (DW.lv || DW.pan || DW.gest) return; e.preventDefault(); try { st.setPointerCapture(e.pointerId); } catch (x) { /* ok */ }
  let tool = DW.tool; const pen = e.pointerType === 'pen';
  if (pen && ((e.buttons & 32) || e.button === 5)) tool = 'eraser'; // the eraser end of the pen
  else if (pen && ((e.buttons & 2) || e.button === 2)) { const b = DW.cfg.barrel; if (b === 'none') return; tool = b === 'pan' ? 'hand' : b; } // the barrel button
  else if (e.button === 2) return;
  if (e.button === 1 || DW.space || tool === 'hand') { DW.pan = { x: e.clientX, y: e.clientY, vx: DW.view.x, vy: DW.view.y }; return; }
  dwStart(tool, e, pen);
}
function dwStart(tool, e, pen) {
  const p = dwPt(e), w0 = DW.width, o0 = DW.opacity;
  if (tool === 'pen' || tool === 'marker' || tool === 'hi') {
    const w = tool === 'pen' ? w0 : tool === 'marker' ? w0 * 2 : w0 * 4.5, o = tool === 'hi' ? Math.min(o0, 0.4) : o0, pr = pen && e.pressure > 0 ? e.pressure : 0.5;
    DW.lv = { kind: 'free', tool, pen, w, o, pts: [[p[0], p[1], pr]], sx: p[0], sy: p[1], sp: pr, id: e.pointerId, last: p }; dwLive(); return;
  }
  if (tool === 'eraser') { DW.lv = { kind: 'erase', base: DW.d.strokes.slice(), changed: false, last: p, id: e.pointerId }; DW.hover = p; dwEraseAt(p, p); dwLive(); return; }
  if (DW_SHAPES.includes(tool)) { DW.lv = { kind: 'shape', tool, a: p, b: p, id: e.pointerId }; dwLive(); return; }
  if (tool === 'poly') {
    const pl = DW.poly || (DW.poly = { pts: [], cur: null }), k = DW.view.k;
    if (pl.pts.length >= 3 && Math.hypot(p[0] - pl.pts[0][0], p[1] - pl.pts[0][1]) < 12 / k) { dwPolyDone(true); return; }
    pl.pts.push(p); pl.cur = p; dwSay(pl.pts.length + ' corner' + (pl.pts.length === 1 ? '' : 's') + ': click the first one, double-click or press Enter to finish'); dwLive(); return;
  }
  if (tool === 'text') { const hit = drPick(DW.d.strokes, p[0], p[1], 6 / DW.view.k); if (hit && hit.k === 'text') dwTextStart(hit.p[0], hit.p[1], hit); else dwTextStart(p[0], p[1], null); return; }
  if (tool === 'select') dwSelStart(p, e);
}
function dwMove(e) {
  if (!DW) return; if (e.pointerType === 'pen') DW.penAt = performance.now();
  if (e.pointerType === 'touch' && DW.ptrs.has(e.pointerId)) DW.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (DW.gest && DW.ptrs.size >= 2) {
    const a = [...DW.ptrs.values()], g = DW.gest, cx = (a[0].x + a[1].x) / 2, cy = (a[0].y + a[1].y) / 2, dist = Math.hypot(a[1].x - a[0].x, a[1].y - a[0].y) || 1, r = DW.rect, k = dwClamp(g.view.k * dist / g.dist, 0.05, 12);
    const ox = g.cx - r.left, oy = g.cy - r.top; DW.view = { k, x: (cx - r.left) - (ox - g.view.x) * (k / g.view.k), y: (cy - r.top) - (oy - g.view.y) * (k / g.view.k) }; DW.fit = false; dwRedraw(); dwLive(); dwSyncUi(); e.preventDefault(); return;
  }
  if (DW.pan) { DW.view = { ...DW.view, x: DW.pan.vx + e.clientX - DW.pan.x, y: DW.pan.vy + e.clientY - DW.pan.y }; DW.fit = false; dwRedraw(); dwLive(); e.preventDefault(); return; }
  const lv = DW.lv; DW.rect = DW.rect || DW.stage.getBoundingClientRect();
  if (!lv) { if (DW.tool === 'eraser' || DW.poly) { DW.rect = DW.stage.getBoundingClientRect(); const p = dwPt(e); if (DW.tool === 'eraser') DW.hover = p; if (DW.poly) DW.poly.cur = p; dwLive(); } return; }
  if (e.pointerId !== lv.id) return; e.preventDefault();
  const evs = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : null, list = evs && evs.length ? evs : [e];
  for (const ev of list) dwFeed(lv, ev, e);
  dwLive();
}
function dwFeed(lv, ev, e) {
  const p = dwPt(ev), k = DW.view.k;
  if (lv.kind === 'free') {
    const pr = lv.pen && ev.pressure > 0 ? ev.pressure : 0.5; lv.sp += (pr - lv.sp) * 0.55; const a = 1 - (DW.cfg.smooth / 100) * 0.8; lv.sx += (p[0] - lv.sx) * a; lv.sy += (p[1] - lv.sy) * a;
    if (lv.straight) { lv.straight = [lv.straight[0], lv.straight[1], ...(DW.cfg.snap && ev.shiftKey ? drSnapAngle(lv.straight[0], lv.straight[1], p[0], p[1]) : p)]; lv.last = p; return; }
    const q = lv.pts[lv.pts.length - 1]; if (Math.hypot(lv.sx - q[0], lv.sy - q[1]) * k < 0.7) return;
    lv.pts.push([lv.sx, lv.sy, lv.sp]); lv.last = p;
    clearTimeout(DW.holdT); if (DW.cfg.straighten && lv.pts.length > 3) DW.holdT = setTimeout(() => { const l2 = DW.lv; if (l2 === lv && !lv.straight) { const s = drStraight(lv.pts.flatMap(u => [u[0], u[1]])); if (s) { lv.straight = s; dwSay('Straight line: move to change its end'); dwLive(); } } }, 620);
  } else if (lv.kind === 'shape') { let b = p; if (ev.shiftKey) b = lv.tool === 'line' || lv.tool === 'arrow' ? drSnapAngle(lv.a[0], lv.a[1], p[0], p[1]) : drSnapSquare(lv.a[0], lv.a[1], p[0], p[1]); lv.b = b; }
  else if (lv.kind === 'erase') { dwEraseAt(lv.last, p); lv.last = p; DW.hover = p; }
  else if (lv.kind === 'marquee') lv.b = p;
  else if (lv.kind === 'move') { let dx = p[0] - lv.a[0], dy = p[1] - lv.a[1]; if (ev.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; } lv.dx = dx; lv.dy = dy; lv.preview = lv.items.map(s => drMove(s, dx, dy)); }
  else if (lv.kind === 'scale') {
    const b = lv.box, ox = lv.fx, oy = lv.fy, w0 = (lv.hx - ox) || 1, h0 = (lv.hy - oy) || 1; let sx = (p[0] - ox) / w0, sy = (p[1] - oy) / h0; sx = Math.abs(sx) < 0.05 ? 0.05 * Math.sign(sx || 1) : sx; sy = Math.abs(sy) < 0.05 ? 0.05 * Math.sign(sy || 1) : sy;
    if (ev.shiftKey || lv.items.some(s => s.k === 'text')) { const m = Math.max(Math.abs(sx), Math.abs(sy)); sx = Math.sign(sx) * m; sy = Math.sign(sy) * m; } lv.sx = sx; lv.sy = sy; lv.preview = lv.items.map(s => drScale(s, ox, oy, sx, sy)); void b;
  }
}
function dwUp(e) {
  if (!DW) return; if (e.pointerType === 'touch') DW.ptrs.delete(e.pointerId);
  if (DW.gest) { if (DW.ptrs.size < 2) DW.gest = null; return; }
  if (DW.pan) { DW.pan = null; return; }
  const lv = DW.lv; if (!lv || e.pointerId !== lv.id) return; clearTimeout(DW.holdT);
  if (e.type !== 'pointercancel' && (lv.kind === 'shape' || lv.kind === 'move' || lv.kind === 'scale' || lv.kind === 'marquee')) dwFeed(lv, e, e);
  DW.lv = null;
  if (e.type === 'pointercancel') { dwRedraw(); dwLive(); return; }
  if (lv.kind === 'free') dwFinishFree(lv);
  else if (lv.kind === 'shape') { const s = dwShapeStroke(lv); if (s && Math.hypot(lv.b[0] - lv.a[0], lv.b[1] - lv.a[1]) * DW.view.k > 4) dwCommit([...DW.d.strokes, s]); }
  else if (lv.kind === 'erase') { if (lv.changed) dwCommit(lv.base); else dwRedraw(); }
  else if (lv.kind === 'move') { if (lv.preview && (lv.dx || lv.dy)) { const m = new Map(lv.items.map((s, i) => [s.id, lv.preview[i]])); dwCommit(DW.d.strokes.map(s => m.get(s.id) || s)); } else dwRedraw(); }
  else if (lv.kind === 'scale') { if (lv.preview) { const m = new Map(lv.items.map((s, i) => [s.id, lv.preview[i]])); dwCommit(DW.d.strokes.map(s => m.get(s.id) || s)); } else dwRedraw(); }
  else if (lv.kind === 'marquee') {
    const x1 = Math.min(lv.a[0], lv.b[0]), x2 = Math.max(lv.a[0], lv.b[0]), y1 = Math.min(lv.a[1], lv.b[1]), y2 = Math.max(lv.a[1], lv.b[1]);
    if (!lv.add) DW.sel.clear(); if (x2 - x1 > 3 / DW.view.k || y2 - y1 > 3 / DW.view.k) for (const s of DW.d.strokes) { const b = drBBox(s); if (b.l < x2 && b.r > x1 && b.t < y2 && b.b > y1) DW.sel.add(s.id); }
    dwSyncUi();
  }
  dwLive();
}
function dwWheel(e) {
  if (!DW) return; e.preventDefault(); const r = DW.stage.getBoundingClientRect();
  if (e.ctrlKey || e.metaKey) dwZoom(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0105)), e.clientX - r.left, e.clientY - r.top);
  else { DW.view = { ...DW.view, x: DW.view.x - (e.shiftKey ? e.deltaY : e.deltaX), y: DW.view.y - (e.shiftKey ? 0 : e.deltaY) }; DW.fit = false; dwRedraw(); dwLive(); }
}
function dwDbl(e) {
  if (!DW) return; if (DW.poly) { DW.poly.pts.pop(); if (DW.poly.pts.length >= 2) dwPolyDone(false); else { DW.poly = null; dwLive(); } return; }
  if (DW.tool === 'select') { const p = dwPt(e), s = drPick(DW.d.strokes, p[0], p[1], 6 / DW.view.k); if (s && s.k === 'text') dwTextStart(s.p[0], s.p[1], s); }
}

/* ---------- making strokes ---------- */
function dwFreeStroke(lv, preview) {
  const C = DW.cfg, p = [], q = []; for (const u of lv.pts) { p.push(u[0], u[1]); q.push(u[2]); }
  if (preview && p.length >= 2) { const l = lv.pts[lv.pts.length - 1]; if (lv.last && Math.hypot(lv.last[0] - l[0], lv.last[1] - l[1]) * DW.view.k < 40) { p.push(lv.last[0], lv.last[1]); q.push(lv.sp); } }
  const usePr = lv.pen && C.pressure > 0, qq = usePr ? q.map(v => dwClamp(0.5 + (v - 0.5) * (C.pressure / 100) * 1.4, 0, 1)) : null;
  return dwMake({ k: lv.tool, c: DW.color, o: lv.o, w: lv.w, p, ...(qq ? { q: qq } : {}) });
}
function dwFinishFree(lv) {
  let s; if (!lv.straight && lv.last) lv.pts.push([lv.last[0], lv.last[1], lv.sp]);
  if (lv.straight) s = dwMake({ k: 'line', c: DW.color, o: lv.o, w: lv.w, p: lv.straight });
  else { s = dwFreeStroke(lv, false); if (s && s.p.length > 4) { const sm = drSimplify(s.p, s.q || null, Math.max(0.2, s.w * 0.05)); s = dwMake({ ...s, p: sm.p, ...(sm.q ? { q: sm.q } : {}) }) || s; } }
  if (s) dwCommit([...DW.d.strokes, s]);
}
function dwShapeStroke(lv) {
  const a = lv.a, b = lv.b; if (a[0] === b[0] && a[1] === b[1]) return null;
  const raw = { k: lv.tool, c: DW.color, o: DW.opacity, w: DW.width, p: [a[0], a[1], b[0], b[1]] }; if (DW.fill && !['line', 'arrow'].includes(lv.tool)) raw.f = dwFillOf(DW.color); return dwMake(raw);
}
function dwPolyDone(close) {
  const pl = DW.poly; DW.poly = null; if (!pl || pl.pts.length < 2) { dwLive(); return; }
  const raw = { k: 'poly', c: DW.color, o: DW.opacity, w: DW.width, p: pl.pts.flat(), z: close ? 1 : 0 }; if (close && DW.fill) raw.f = dwFillOf(DW.color); const s = dwMake(raw); if (s) dwCommit([...DW.d.strokes, s]); dwLive();
}
function dwEraseAt(a, b) {
  const lv = DW.lv, r = dwEraseR(), d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(d / Math.max(1, r * 0.6))); let changed = false;
  for (let i = 1; i <= n; i++) {
    const x = a[0] + (b[0] - a[0]) * i / n, y = a[1] + (b[1] - a[1]) * i / n;
    if (DW.cfg.eraser === 'pixel') { const o = drErase(lv.base, x, y, r); if (o.changed) { lv.base = o.strokes; changed = true; } }
    else { let hit; while ((hit = drPick(lv.base, x, y, r))) { lv.base = lv.base.filter(s => s !== hit); changed = true; } }
  }
  if (changed) { lv.changed = true; if (!lv.redraw) lv.redraw = requestAnimationFrame(() => { lv.redraw = 0; if (DW) dwRedraw({ strokes: lv.base }); }); }
}
/* ---------- select, move, resize ---------- */
function dwSelStart(p, e) {
  const k = DW.view.k, d = DW.d, box = DW.sel.size ? dwSelBox() : null;
  if (box) { for (const [hx, hy, fx, fy] of [[box.l, box.t, box.r, box.b], [box.r, box.t, box.l, box.b], [box.r, box.b, box.l, box.t], [box.l, box.b, box.r, box.t]]) if (Math.abs(p[0] - hx) < 9 / k && Math.abs(p[1] - hy) < 9 / k) { const items = d.strokes.filter(s => DW.sel.has(s.id)); DW.lv = { kind: 'scale', items, box, hx, hy, fx, fy, id: e.pointerId, preview: null }; return; } }
  const hit = drPick(d.strokes, p[0], p[1], 6 / k);
  if (hit) { if (e.shiftKey) { if (DW.sel.has(hit.id)) DW.sel.delete(hit.id); else DW.sel.add(hit.id); } else if (!DW.sel.has(hit.id)) { DW.sel.clear(); DW.sel.add(hit.id); } dwSyncUi(); const items = d.strokes.filter(s => DW.sel.has(s.id)); if (items.length) DW.lv = { kind: 'move', items, a: p, dx: 0, dy: 0, id: e.pointerId, preview: null }; dwLive(); return; }
  DW.lv = { kind: 'marquee', a: p, b: p, add: e.shiftKey, id: e.pointerId }; if (!e.shiftKey) { DW.sel.clear(); dwSyncUi(); }
}
function dwSelected() { return DW.d.strokes.filter(s => DW.sel.has(s.id)); }
let dwStyleSnap = null;
function dwRestyle(patch, live) {
  if (!DW.sel.size) return; if (live && !dwStyleSnap) dwStyleSnap = DW.d.strokes;
  const next = DW.d.strokes.map(s => { if (!DW.sel.has(s.id)) return s; const o = { ...s }; for (const [k, v] of Object.entries(patch)) { if (k === 'f') { if (v && !['line', 'arrow', 'pen', 'marker', 'hi', 'text'].includes(s.k)) o.f = v; else if (!v) delete o.f; } else if (k === 'w' && s.k === 'text') o.s = dwClamp(v * 6 + 12, 6, 400); else if (k === 'o' && s.k === 'hi') o.o = Math.min(v, 0.35); else o[k] = v; } return dwMake(o) || s; });
  if (live) { DW.d.strokes = next; dwRedraw(); dwLive(); } else dwCommitFrom(dwStyleSnap || DW.d.strokes, next);
  if (!live) dwStyleSnap = null;
}
function dwRestyleDone() { if (dwStyleSnap) { const next = DW.d.strokes; DW.d.strokes = dwStyleSnap; dwCommit(next); dwStyleSnap = null; } }
function dwCommitFrom(prev, next) { DW.d.strokes = prev; dwCommit(next); }
/* ---------- text ---------- */
function dwTextStart(x, y, existing) {
  dwTextEnd(true); const ta = $('.dw-ta', DW.root), v = DW.view, s = existing ? existing.s : dwClamp(Math.round(DW.width * 6 + 12), 8, 200);
  DW.text = { x, y, existing, size: s }; ta.hidden = false; ta.value = existing ? existing.t : ''; ta.style.left = (v.x + x * v.k) + 'px'; ta.style.top = (v.y + y * v.k) + 'px'; ta.style.fontSize = (s * v.k) + 'px'; ta.style.lineHeight = '1.25'; ta.style.color = existing ? existing.c : DW.color; ta.rows = Math.max(1, ta.value.split('\n').length);
  ta.oninput = () => { ta.rows = Math.max(1, ta.value.split('\n').length); ta.style.width = Math.max(60, Math.min(DW.sw - (v.x + x * v.k) - 8, (Math.max(...ta.value.split('\n').map(l => l.length), 4) + 1) * s * v.k * 0.58)) + 'px'; };
  ta.onkeydown = e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); dwTextEnd(true); } };
  ta.onblur = () => setTimeout(() => { if (DW && DW.text) dwTextEnd(true); }, 120); ta.oninput(); ta.focus(); dwSay('Type, then click outside or press Ctrl+Enter');
}
function dwTextEnd(save) {
  if (!DW || !DW.text) return; const t = DW.text, ta = $('.dw-ta', DW.root); DW.text = null; const val = ta.value; ta.hidden = true; ta.onblur = null; ta.value = '';
  if (!save) return; const ex = t.existing;
  if (ex) { if (!val.trim()) { dwCommit(DW.d.strokes.filter(s => s.id !== ex.id)); return; } if (val === ex.t) return; const n = dwMake({ ...ex, t: val }); if (n) dwCommit(DW.d.strokes.map(s => s.id === ex.id ? n : s)); return; }
  if (!val.trim()) return; const s = dwMake({ k: 'text', c: DW.color, o: DW.opacity, w: 1, p: [t.x, t.y], t: val, s: t.size }); if (s) dwCommit([...DW.d.strokes, s]);
}

/* ---------- history ---------- */
// the page grows to hold what was drawn outside it (nothing drawn is ever cut off): extra room to the right and below, and everything moves when a stroke goes above or left of it
function dwGrow(strokes) {
  const d = DW.d, b = drBBoxAll(strokes); if (!b) return { strokes, w: d.w, h: d.h }; const m = 30; let dx = 0, dy = 0, w = d.w, h = d.h;
  if (b.l < 0) dx = Math.ceil(-b.l + m); if (b.t < 0) dy = Math.ceil(-b.t + m); if (b.r + dx > w) w = Math.ceil(b.r + dx + m); if (b.b + dy > h) h = Math.ceil(b.b + dy + m);
  w = Math.min(8000, w); h = Math.min(8000, h); if (w === d.w && h === d.h && !dx && !dy) return { strokes, w, h };
  return { strokes: dx || dy ? strokes.map(s => drMove(s, dx, dy)) : strokes, w, h, dx, dy };
}
const dwSnapNow = () => ({ strokes: DW.d.strokes, w: DW.d.w, h: DW.d.h, img: DW.d.img || '', bg: DW.d.bg, paper: DW.d.paper });
function dwSnapApply(u) { const d = DW.d; d.strokes = u.strokes; d.w = u.w; d.h = u.h; d.bg = u.bg; d.paper = u.paper; if (u.img) { d.img = u.img; d.lock = true; } else { delete d.img; delete d.lock; } }
function dwCommit(strokes) {
  const d = DW.d; DW.undo.push(dwSnapNow()); if (DW.undo.length > 200) DW.undo.shift(); DW.redo = [];
  const g = dwGrow(strokes); d.strokes = g.strokes; if (g.w !== d.w || g.h !== d.h) { d.w = g.w; d.h = g.h; dwSay('The page grew to hold it'); }
  dwTouch(); dwRedraw();
}
function dwTouch(quiet) {
  const d = DW.d; d.updated = Date.now(); if (!drById(d.id) && (d.strokes.length || d.img)) { S.drawings.push(d); }
  clearTimeout(DW.sv); DW.sv = setTimeout(() => { if (DW && drById(DW.d.id)) save(); }, 350); if (!quiet) dwSyncUi();
}
function dwUndo() { if (!DW || !DW.undo.length) return; dwTextEnd(true); const d = DW.d, u = DW.undo.pop(); DW.redo.push(dwSnapNow()); dwSnapApply(u); DW.sel = new Set([...DW.sel].filter(id => d.strokes.some(s => s.id === id))); dwTouch(); dwRedraw(); dwLive(); }
function dwRedo() { if (!DW || !DW.redo.length) return; const u = DW.redo.pop(); DW.undo.push(dwSnapNow()); dwSnapApply(u); dwTouch(); dwRedraw(); dwLive(); }

/* ---------- buttons and keys ---------- */
async function dwDo(act, el) {
  if (!DW) return;
  if (act === 'close') return dwClose();
  if (act === 'undo') return dwUndo(); if (act === 'redo') return dwRedo();
  if (act === 'zin') return dwZoom(1.25); if (act === 'zout') return dwZoom(0.8); if (act === 'fit') { dwFit(); dwRedraw(); dwLive(); return; }
  if (act === 'del') { const ids = DW.sel; if (ids.size) { const n = DW.d.strokes.filter(s => !ids.has(s.id)); DW.sel = new Set(); dwCommit(n); dwLive(); } return; }
  if (act === 'dup') return dwDuplicate();
  if (act === 'front' || act === 'back') { const s = dwSelected(), rest = DW.d.strokes.filter(x => !DW.sel.has(x.id)); if (s.length) dwCommit(act === 'front' ? [...rest, ...s] : [...s, ...rest]); return; }
  if (act === 'look-adapt') return dwSetLook({ adapt: true }); if (act === 'look-light') return dwSetLook({ view: 'light' }); if (act === 'look-hide') { DW.hintOff = true; dwHint(); return; }
  if (act === 'page') return dwPageMenu(); if (act === 'more') return dwMoreMenu(); if (act === 'kit') return dwKitMenu();
  void el;
}
function dwDuplicate() { const s = dwSelected(); if (!s.length) return; const copies = s.map(x => drMove({ ...drCopy(x) }, 24, 24)); DW.sel = new Set(copies.map(x => x.id)); dwCommit([...DW.d.strokes, ...copies]); dwLive(); }
function dwKey(e) {
  if (!DW) return; e.stopPropagation(); const t = e.target, typing = t.matches && t.matches('input[type=text],textarea,input[type=number]');
  if (e.key === 'Escape') { e.preventDefault(); if (DW.text) dwTextEnd(false); else if (DW.poly) { DW.poly = null; dwLive(); } else if (DW.sel.size) { DW.sel.clear(); dwSyncUi(); dwLive(); } else dwClose(); return; }
  if (typing) return; const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) dwRedo(); else dwUndo(); return; } if (mod && k === 'y') { e.preventDefault(); dwRedo(); return; }
  if (mod && k === 'a') { e.preventDefault(); DW.tool = 'select'; DW.sel = new Set(DW.d.strokes.map(s => s.id)); dwSyncUi(); dwLive(); return; }
  if (mod && k === 'd') { e.preventDefault(); dwDuplicate(); return; }
  if (mod && k === 'c') { DW.clip = dwSelected(); if (DW.clip.length) dwSay('Copied'); return; }
  if (mod && k === 'v') { if (DW.clip && DW.clip.length) { e.preventDefault(); const c = DW.clip.map(x => drMove(drCopy(x), 24, 24)); DW.sel = new Set(c.map(x => x.id)); DW.tool = 'select'; dwCommit([...DW.d.strokes, ...c]); dwLive(); } return; }
  if (mod) return;
  if (k === ' ') { if (t.matches && t.matches('button,input,select,label')) return; DW.space = true; e.preventDefault(); return; }
  if (k === 'delete' || k === 'backspace') { e.preventDefault(); if (DW.poly) { DW.poly.pts.pop(); if (!DW.poly.pts.length) DW.poly = null; dwLive(); } else dwDo('del'); return; }
  if (k === 'enter') { if (DW.poly) { e.preventDefault(); dwPolyDone(false); } else if (t.matches && t.matches('button')) return; return; }
  if (k === '+' || k === '=') { dwZoom(1.25); return; } if (k === '-') { dwZoom(0.8); return; } if (k === '0') { dwFit(); dwRedraw(); dwLive(); return; } if (k === '1') { dwZoom(1 / DW.view.k); return; }
  if (DW_KEYS[k]) { e.preventDefault(); dwTool(DW_KEYS[k]); return; }
  if (k.startsWith('arrow') && DW.sel.size) { e.preventDefault(); const n = e.shiftKey ? 10 : 1, dx = k === 'arrowleft' ? -n : k === 'arrowright' ? n : 0, dy = k === 'arrowup' ? -n : k === 'arrowdown' ? n : 0; const ids = DW.sel; dwCommit(DW.d.strokes.map(s => ids.has(s.id) ? drMove(s, dx, dy) : s)); dwLive(); }
}

/* ---------- menus ---------- */
async function dwPageMenu() {
  const d = DW.d, items = [...DW_PAGES.map(([n]) => ({ label: n })), { label: 'Fit the page to the drawing' }, ...['plain', 'grid', 'lines', 'dots'].map(b => ({ label: 'Paper: ' + { plain: 'plain', grid: 'squared', lines: 'ruled', dots: 'dotted' }[b] + (d.bg === b ? ' ✓' : '') })), ...DW_PAPERS.map(([c, n]) => ({ label: 'Colour: ' + n + (d.paper === c ? ' ✓' : ''), ...(c ? { color: c } : {}) })), ...DW_LOOKS.map(([v, n]) => ({ label: 'Look on this device: ' + n + (drCfg().view === v ? ' ✓' : ''), look: v })), { label: 'Keep every stroke visible (outline)' + (drCfg().adapt ? ' ✓' : ''), look: 'adapt' }, ...drKits().flatMap(k => k.papers.map(p => ({ label: 'Paper: ' + p.name + ' · ' + k.packName, pk: p })))];
  const i = await askMenu('Page', items); if (i == null || !DW) return; const nP = DW_PAGES.length;
  if (items[i].look) { dwSetLook(items[i].look === 'adapt' ? { adapt: !drCfg().adapt } : { view: items[i].look }); return; }
  DW.undo.push(dwSnapNow()); DW.redo = [];
  if (i < nP) { d.w = DW_PAGES[i][1]; d.h = DW_PAGES[i][2]; }
  else if (i === nP) { const b = drBBoxAll(d.strokes); if (!b) { DW.undo.pop(); return; } const m = 30, mv = d.strokes.map(s => drMove(s, m - b.l, m - b.t)); d.strokes = mv; d.w = Math.max(16, Math.min(8000, Math.ceil(b.r - b.l + m * 2))); d.h = Math.max(16, Math.min(8000, Math.ceil(b.b - b.t + m * 2))); }
  else if (i < nP + 5) d.bg = ['plain', 'grid', 'lines', 'dots'][i - nP - 1];
  else if (i < nP + 5 + DW_PAPERS.length) { d.paper = DW_PAPERS[i - nP - 5][0]; if (!DW.cfg.color) DW.color = dwInk(d); }
  else { const it = items[i]; d.bg = it.pk.bg; d.paper = it.pk.paper; }
  drCfgSet({ bg: d.bg, paper: d.paper }); dwTouch(); if (DW.fit) dwFit(); dwRedraw(); dwSyncUi();
}
async function dwKitMenu() {
  const list = []; for (const k of drKits()) for (const s of k.stencils) list.push({ label: s.name + ' · ' + k.packName, k, s }); if (!list.length) return;
  const i = await askMenu('Stencils', list); if (i == null || !DW) return; const { k, s } = list[i], st = drFromStencil(k.packId, s.id); if (!st) return;
  const d = DW.d, sc = Math.min(1, (d.w * 0.5) / st.w, (d.h * 0.5) / st.h) || 1, ox = (d.w - st.w * sc) / 2, oy = (d.h - st.h * sc) / 2;
  const ins = st.strokes.map(x => drMap(drScale(x, 0, 0, sc, sc), (px, py) => [px + ox, py + oy], 1)); DW.sel = new Set(ins.map(x => x.id)); DW.tool = 'select'; dwCommit([...d.strokes, ...ins]); dwLive();
}
async function dwMoreMenu() {
  const d = DW.d, items = [{ label: 'Export as SVG picture (opens again in OpenTick)…' }, { label: 'Export as PNG picture…' }, { label: 'Copy as PNG' }, { label: 'Place an SVG or picture to draw over…' }, { label: 'Pen, eraser and paper settings…' }, { label: 'Clear the drawing', danger: true }];
  const i = await askMenu(d.name || 'Drawing', items); if (i == null || !DW) return;
  if (i === 0) await drExportSvgFile(d); else if (i === 1) await drExportPngFile(d); else if (i === 2) await drCopyPng(d);
  else if (i === 3) await dwPlaceImage(); else if (i === 4) { dwClose(); if (typeof openSettings === 'function') openSettings('notes'); }
  else if (i === 5 && DW && await askConfirm('Clear everything in this drawing? You can still undo it here.', 'Clear')) { DW.sel = new Set(); dwCommit([]); dwLive(); }
}
async function dwPlaceImage() {
  const files = await pickFiles('.svg,image/svg+xml,image/png,image/jpeg,image/webp'); if (!files.length || !DW) return; const f = files[0];
  try {
    const src = /svg/i.test(f.type) || /\.svg$/i.test(f.name) ? await drFromSvg(await f.text(), f.name.replace(/\.[^.]+$/, '')) : await drFromPicture(f);
    if (!src) { toast('That picture could not be used'); return; } const d = DW.d;
    if (src.strokes.length && !src.img) { const c = src.strokes.map(s => ({ ...s, id: drId() })); DW.sel = new Set(c.map(x => x.id)); DW.tool = 'select'; dwCommit([...d.strokes, ...c]); dwSay('Added the strokes from the file'); }
    else { DW.undo.push(dwSnapNow()); DW.redo = []; d.img = src.img; d.lock = true; d.w = src.w; d.h = src.h; dwTouch(); dwFit(); dwRedraw(); dwSay('Picture placed: draw over it'); }
  } catch (e) { toast('Could not read the file: ' + (e.message || e)); }
}
