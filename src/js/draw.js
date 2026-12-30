/* OpenTick draw: drawing engine: strokes, shapes, pens, smoothing, SVG output (the data model of S.drawings).
   Nothing here touches the page (drawui.js is the editor, drawio.js the export and import), so it also runs in the tests and is what packs and bundles call.

   A drawing is one record of S.drawings (synced, sealed, backed up and tombstoned like every other collection):
     { id:'dw-…', u, name, w, h, bg:'plain'|'grid'|'lines'|'dots', paper:'#rrggbb'|'', strokes:[…], img:'data:image/…;base64,…'|'', lock:bool, created, updated, from:{ t, id } }
   A stroke (never edited in place: an edit makes a new object, which is what makes undo cheap and the path cache safe):
     { id, k, c:'#rrggbb', o:0..1, w, p:[x,y,x,y,…], q:[pressure 0..1, one per point]?, f:'#rrggbb'|''?, t?, s?, r?, z? }
     k   pen | marker | hi (highlighter) | line | arrow | rect | rrect | ellipse | tri | star | poly | text
     p   always plain coordinate pairs. Freehand: the points of the line. line / arrow: the two ends. rect / rrect / ellipse / tri / star: two opposite corners. poly: the corners.
         text: the top left corner. q (freehand only) is the pen pressure per point, so a stroke made with a smart pen keeps its thick and thin parts.
     f   fill colour of a closed shape       t, s   the text and its size (text only)      r   corner radius (rrect)      z   1 = a poly is closed (the default)
   A pack or a script may also write a stroke with `stride:3` (p = x, y, pressure, x, y, pressure…): drClean turns it into p and q.

   Load-order rule (see the project note on the benchmark bug): the app is ONE script, so drNormalise and everything it calls run while later files are still
   uninitialised. They therefore use only function declarations and drC() (constants built on first use), never a top-level const of this file. */

var DRC = null; // (var on purpose: hoisted, so drC() can fill it while this file has not run yet)
function drC() {
  return DRC || (DRC = {
    KINDS: ['pen', 'marker', 'hi', 'line', 'arrow', 'rect', 'rrect', 'ellipse', 'tri', 'star', 'poly', 'text'],
    FREE: ['pen', 'marker', 'hi'], SHAPE: ['rect', 'rrect', 'ellipse', 'tri', 'star'], BGS: ['plain', 'grid', 'lines', 'dots'],
    MAX_STROKES: 4000, MAX_NUMS: 250000, PACK_STROKES: 400, PACK_NUMS: 60000, MAX_W: 8000, MIN_W: 16, MAX_COORD: 20000, MAX_TEXT: 2000, MAX_IMG: 700000,
    GRID: { grid: 40, lines: 36, dots: 28 }, LH: 1.25, ASC: 0.9,
  });
}
function drOkNum(x) { return typeof x === 'number' && isFinite(x); }
function drId(p) { return (p || 's') + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3); }
function drRound(x, d) { const m = d === 2 ? 100 : 10; return Math.round(x * m) / m; }
function drCol(c, dflt) { // '#abc', '#aabbcc' (any case) -> '#aabbcc'; anything else -> dflt
  if (typeof c !== 'string') return dflt; const s = c.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(s)) return s; if (/^#[0-9a-f]{3}$/.test(s)) return '#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3]; return dflt;
}
function drClamp(x, a, b) { return Math.min(b, Math.max(a, x)); }
function drStr(x, n) { return typeof x === 'string' ? x.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u2028\u2029]/g, '').slice(0, n) : ''; }

/* ---------- the validator: every stroke that did not come from the editor goes through here ---------- */
// one stroke -> a clean stroke or null; `left` is how many numbers may still be spent
function drCleanStroke(raw, left) {
  const C = drC(); if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const k = C.KINDS.includes(raw.k) ? raw.k : null; if (!k) return null;
  const free = C.FREE.includes(k);
  let src = Array.isArray(raw.p) ? raw.p : null; if (!src) return null;
  let q = Array.isArray(raw.q) ? raw.q : null;
  if (+raw.stride === 3 && src.length >= 3) { const p2 = [], q2 = []; for (let i = 0; i + 2 < src.length; i += 3) { p2.push(src[i], src[i + 1]); q2.push(src[i + 2]); } src = p2; q = q2; } // (the "x, y, pressure" way of writing a point)
  const cap = Math.min(left, 100000), p = [];
  for (let i = 0; i + 1 < src.length && p.length + 2 <= cap; i += 2) {
    const x = src[i], y = src[i + 1]; if (!drOkNum(x) || !drOkNum(y)) { if (free) continue; return null; }
    p.push(drRound(drClamp(x, -C.MAX_COORD, C.MAX_COORD)), drRound(drClamp(y, -C.MAX_COORD, C.MAX_COORD)));
  }
  const n = p.length / 2;
  if (k === 'text') { if (n < 1) return null; } else if (free ? n < 1 : k === 'poly' ? n < 2 : n < 2) return null;
  const s = { id: typeof raw.id === 'string' && /^[\w-]{1,24}$/.test(raw.id) ? raw.id : drId(), k, c: drCol(raw.c, '#000000'), o: drOkNum(raw.o) ? drRound(drClamp(raw.o, 0.02, 1), 2) : (k === 'hi' ? 0.35 : 1), w: drOkNum(raw.w) ? drRound(drClamp(raw.w, 0.25, 200)) : k === 'hi' ? 18 : k === 'marker' ? 8 : 3 };
  if (k === 'text') { s.p = p.slice(0, 2); s.t = drStr(raw.t, C.MAX_TEXT); if (!s.t.trim()) return null; s.s = drOkNum(raw.s) ? drRound(drClamp(raw.s, 6, 400)) : 24; return s; }
  s.p = k === 'poly' ? p : free ? p : p.slice(0, 4);
  if (free && q) { const qq = []; for (let i = 0; i < n; i++) { const v = q[i]; qq.push(drOkNum(v) ? drRound(drClamp(v, 0, 1), 2) : 0.5); } if (qq.some(v => Math.abs(v - 0.5) > 0.02) && qq.length === n) s.q = qq; } // (a stroke whose pressure never moved from the middle is just a plain line)
  if (!free && raw.f != null) { const f = drCol(raw.f, ''); if (f && k !== 'line' && k !== 'arrow') s.f = f; }
  if (k === 'rrect' && drOkNum(raw.r)) s.r = drRound(drClamp(raw.r, 0, 400));
  if (k === 'poly' && raw.z === 0) s.z = 0;
  return s;
}
// raw strokes -> { strokes, dropped } (dropped: how many were refused or cut by the limits)
function drCleanInfo(raw, limits) {
  const C = drC(), lim = limits || {}, maxS = Math.max(1, Math.min(lim.strokes || C.MAX_STROKES, C.MAX_STROKES)), maxN = Math.max(8, Math.min(lim.nums || C.MAX_NUMS, C.MAX_NUMS));
  if (!Array.isArray(raw)) return { strokes: null, dropped: 0 };
  const out = [], seen = new Set(); let nums = 0, dropped = 0;
  for (let i = 0; i < raw.length; i++) {
    if (out.length >= maxS || nums >= maxN) { dropped += raw.length - i; break; }
    const s = drCleanStroke(raw[i], maxN - nums); if (!s) { dropped++; continue; }
    while (seen.has(s.id)) s.id = drId(); seen.add(s.id); nums += s.p.length + (s.q ? s.q.length : 0); out.push(s);
  }
  return { strokes: out, dropped };
}
// the validator named in the API: strokes (possibly fewer than were given) or null when `raw` is not a list of strokes at all
function drClean(raw, limits) { return drCleanInfo(raw, limits).strokes; }
// an image kept under a drawing (a SVG or picture imported without its vector data): only a data address of a picture, never anything the page could load or run
function drCleanImg(x) { const C = drC(); return typeof x === 'string' && x.length <= C.MAX_IMG && /^data:image\/(?:svg\+xml|png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(x) ? x : ''; }

/* ---------- the record ---------- */
var DR_OK = typeof WeakSet === 'function' ? new WeakSet() : null; // records already cleaned in this page (a remote copy arrives as a new object and is cleaned once)
function drNormalise(d) {
  const C = drC(); if (!d || typeof d !== 'object') return d;
  if (DR_OK && DR_OK.has(d)) return d;
  d.id = typeof d.id === 'string' && d.id ? d.id : 'dw-' + drId('');
  d.name = drStr(d.name, 80); d.w = Math.round(drClamp(drOkNum(+d.w) ? +d.w : 1200, C.MIN_W, C.MAX_W)); d.h = Math.round(drClamp(drOkNum(+d.h) ? +d.h : 800, C.MIN_W, C.MAX_W));
  d.bg = C.BGS.includes(d.bg) ? d.bg : 'plain'; d.paper = d.paper === '' ? '' : drCol(d.paper, '#ffffff');
  const info = drCleanInfo(d.strokes); d.strokes = info.strokes || [];
  d.img = drCleanImg(d.img); if (d.img) d.lock = true; else delete d.lock; if (d.lock === false) delete d.lock;
  d.created = drOkNum(d.created) ? d.created : Date.now(); d.updated = drOkNum(d.updated) ? d.updated : d.created;
  if (d.from && typeof d.from === 'object') { const t = ['note', 'entry', 'pack', 'free'].includes(d.from.t) ? d.from.t : 'free'; d.from = { t, id: drStr(d.from.id, 80) }; } else delete d.from;
  if (!d.img) delete d.img;
  if (DR_OK) DR_OK.add(d);
  return d;
}
// a new, normalised record that is NOT stored (drAdd stores)
function drNew(o) {
  o = o || {}; const d = { id: 'dw-' + drId(''), name: o.name || '', w: o.w || 1200, h: o.h || 800, bg: o.bg || 'plain', paper: o.paper === '' ? '' : o.paper || '#ffffff', strokes: Array.isArray(o.strokes) ? o.strokes : [], created: Date.now(), updated: Date.now() };
  if (o.id && /^dw-[\w-]{1,40}$/.test(o.id)) d.id = o.id; if (o.img) d.img = o.img; if (o.from) d.from = o.from; if (o.created) d.created = o.created; if (o.updated) d.updated = o.updated;
  return drNormalise(d);
}
function drAdd(o) { const d = o && o.strokes && o.id && DR_OK && DR_OK.has(o) ? o : drNew(o); if (!S.drawings.some(x => x.id === d.id)) S.drawings.push(d); return d; }
const drById = id => (typeof S !== 'undefined' && S.drawings ? S.drawings.find(d => d.id === id) : null) || null;
// removes a drawing (the caller save()s: a deleted record becomes a tombstone, so every device forgets it)
function drRemove(id) { const i = S.drawings.findIndex(d => d.id === id); if (i < 0) return false; S.drawings.splice(i, 1); return true; }
const drRef = id => `![](ot-drawing:${id})`;
// the drawing ids a piece of Markdown shows (an image line pointing at ot-drawing:<id>)
function drRefs(text) { const out = []; String(text || '').replace(/!\[[^\]\n]*\]\(\s*ot-drawing:([\w-]{1,48})\s*\)/g, (m, id) => { if (!out.includes(id)) out.push(id); return m; }); return out; }

/* ---------- settings (S.settings.draw, a synced preference) ---------- */
const DR_PALETTE = ['#1d2021', '#e5484d', '#f4a62a', '#fadb14', '#34b36b', '#12a9c7', '#4772fa', '#8e5cf7', '#e255a1', '#7c828d', '#ffffff', '#8b5a2b'];
function drCfgNorm(c) {
  c = c && typeof c === 'object' ? c : {};
  const tools = ['select', 'pen', 'marker', 'hi', 'eraser', 'line', 'arrow', 'rect', 'rrect', 'ellipse', 'tri', 'star', 'poly', 'text'];
  return {
    tool: tools.includes(c.tool) ? c.tool : 'pen', color: drCol(c.color, ''), width: drOkNum(+c.width) ? drRound(drClamp(+c.width, 0.5, 60)) : 3, opacity: drOkNum(+c.opacity) ? drRound(drClamp(+c.opacity, 0.05, 1), 2) : 1,
    stylus: c.stylus === true, palm: c.palm !== false, pressure: drOkNum(+c.pressure) ? Math.round(drClamp(+c.pressure, 0, 100)) : 70, smooth: drOkNum(+c.smooth) ? Math.round(drClamp(+c.smooth, 0, 100)) : 50,
    eraser: c.eraser === 'pixel' ? 'pixel' : 'stroke', fill: c.fill === true, fillColor: drCol(c.fillColor, ''), snap: c.snap !== false, straighten: c.straighten !== false, barrel: ['eraser', 'select', 'pan', 'none'].includes(c.barrel) ? c.barrel : 'eraser',
    recent: (Array.isArray(c.recent) ? c.recent : []).map(x => drCol(x, '')).filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).slice(0, 12),
    bg: drC().BGS.includes(c.bg) ? c.bg : 'plain', paper: c.paper === '' ? '' : drCol(c.paper, '#ffffff'),
    view: ['light', 'dark', 'follow'].includes(c.view) ? c.view : 'light', adapt: c.adapt === true, // how a page LOOKS on this device (never saved into a drawing, never exported): see 'light and dark' below
  };
}
function drCfg() { return drCfgNorm(typeof S !== 'undefined' && S.settings ? S.settings.draw : null); }
function drCfgSet(patch) { S.settings.draw = drCfgNorm({ ...(S.settings.draw || {}), ...patch }); save(); return S.settings.draw; }

/* ---------- geometry ---------- */
const drFree = s => drC().FREE.includes(s.k);
const drHw = s => { const f = s.q ? 1.75 : 1; return Math.max(0.25, s.w * f / 2); }; // (half the widest the stroke gets)
function drPressureFactor(q) { return 0.25 + 1.5 * q; } // pressure 0..1 -> how thick that part is, relative to the stroke's width (0.5 is the nominal)
function drTextSize(s) { const lines = String(s.t || '').split('\n'); return { w: Math.max(...lines.map(l => l.length), 1) * s.s * 0.56, h: lines.length * s.s * drC().LH }; }
// the four corners / the polygon a closed shape is drawn as ([x,y,x,y,…])
function drShapePoly(s) {
  const [x1, y1, x2, y2] = s.p, l = Math.min(x1, x2), r = Math.max(x1, x2), t = Math.min(y1, y2), b = Math.max(y1, y2), cx = (l + r) / 2, cy = (t + b) / 2;
  if (s.k === 'rect' || s.k === 'rrect') return [l, t, r, t, r, b, l, b];
  if (s.k === 'tri') return [cx, t, r, b, l, b];
  if (s.k === 'ellipse') { const o = [], rx = (r - l) / 2, ry = (b - t) / 2; for (let i = 0; i < 48; i++) { const a = i / 48 * Math.PI * 2; o.push(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry); } return o; }
  if (s.k === 'star') { const o = [], rx = (r - l) / 2, ry = (b - t) / 2; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, k = i % 2 ? 0.42 : 1; o.push(cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k); } return o; }
  return s.p;
}
function drBBox(s) {
  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity, pad = 0;
  if (s.k === 'text') { const m = drTextSize(s); l = s.p[0]; t = s.p[1]; r = l + m.w; b = t + m.h; }
  else { const pts = drFree(s) || s.k === 'poly' || s.k === 'line' || s.k === 'arrow' ? s.p : drShapePoly(s); for (let i = 0; i < pts.length; i += 2) { l = Math.min(l, pts[i]); r = Math.max(r, pts[i]); t = Math.min(t, pts[i + 1]); b = Math.max(b, pts[i + 1]); } pad = drHw(s); }
  return { l: l - pad, t: t - pad, r: r + pad, b: b + pad };
}
function drBBoxAll(strokes) { let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity; for (const s of strokes) { const x = drBBox(s); l = Math.min(l, x.l); t = Math.min(t, x.t); r = Math.max(r, x.r); b = Math.max(b, x.b); } return strokes.length ? { l, t, r, b } : null; }
function drSegDist(px, py, ax, ay, bx, by) { const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy; let u = L ? ((px - ax) * dx + (py - ay) * dy) / L : 0; u = u < 0 ? 0 : u > 1 ? 1 : u; return Math.hypot(px - (ax + u * dx), py - (ay + u * dy)); }
function drInPoly(x, y, p) { let in_ = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if ((p[i + 1] > y) !== (p[j + 1] > y) && x < (p[j] - p[i]) * (y - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) in_ = !in_; return in_; }
// is (x, y) on / in the stroke, give or take r (drawing units)?
function drHit(s, x, y, r) {
  const bb = drBBox(s); if (x < bb.l - r || x > bb.r + r || y < bb.t - r || y > bb.b + r) return false;
  if (s.k === 'text') return true;
  const hw = drHw(s) + r, p = s.p;
  if (drFree(s)) { if (p.length === 2) return Math.hypot(x - p[0], y - p[1]) <= hw; for (let i = 0; i + 3 < p.length; i += 2) if (drSegDist(x, y, p[i], p[i + 1], p[i + 2], p[i + 3]) <= hw) return true; return false; }
  if (s.k === 'line' || s.k === 'arrow') return drSegDist(x, y, p[0], p[1], p[2], p[3]) <= hw;
  const poly = drShapePoly(s), closed = s.k !== 'poly' || s.z !== 0;
  if (s.f && closed && drInPoly(x, y, poly)) return true;
  const n = poly.length; for (let i = 0; i + 3 < n; i += 2) if (drSegDist(x, y, poly[i], poly[i + 1], poly[i + 2], poly[i + 3]) <= hw) return true;
  return closed && drSegDist(x, y, poly[n - 2], poly[n - 1], poly[0], poly[1]) <= hw;
}
// the topmost stroke at a point (or null)
function drPick(strokes, x, y, r) { for (let i = strokes.length - 1; i >= 0; i--) if (drHit(strokes[i], x, y, r)) return strokes[i]; return null; }
// a copy of the stroke with every point mapped by fn(x, y) -> [x, y]; sx / sy tell how much it was scaled (text grows with the height)
function drMap(s, fn, sy) {
  const o = { ...s, p: [] }; for (let i = 0; i < s.p.length; i += 2) { const m = fn(s.p[i], s.p[i + 1]); o.p.push(drRound(m[0]), drRound(m[1])); }
  if (s.k === 'text' && sy && sy !== 1) o.s = drRound(drClamp(s.s * Math.abs(sy), 6, 400));
  return o;
}
const drMove = (s, dx, dy) => drMap(s, (x, y) => [x + dx, y + dy]);
// scale about (ox, oy)
const drScale = (s, ox, oy, sx, sy) => drMap(s, (x, y) => [ox + (x - ox) * sx, oy + (y - oy) * sy], sy);
const drCopy = s => ({ ...s, id: drId(), p: s.p.slice(), ...(s.q ? { q: s.q.slice() } : {}) });

// the pixel eraser: takes a disc of radius r out of freehand strokes (splitting them); anything else the disc touches is taken whole
// -> { strokes: the new list, changed: bool }
function drErase(strokes, x, y, r) {
  let changed = false; const out = [];
  for (const s of strokes) {
    if (!drHit(s, x, y, r)) { out.push(s); continue; }
    changed = true;
    if (!drFree(s)) continue;
    const hw = drHw(s) * 0.5 + r, pts = [], qs = []; // (resample long segments so a disc cannot step over a gap between two far apart points)
    for (let i = 0; i < s.p.length; i += 2) {
      const cur = [s.p[i], s.p[i + 1], s.q ? s.q[i / 2] : null];
      if (i) { const a = pts[pts.length - 1], d = Math.hypot(cur[0] - a[0], cur[1] - a[1]), n = Math.min(60, Math.floor(d / Math.max(1, hw * 0.6))); for (let j = 1; j <= n; j++) { const u = j / (n + 1); pts.push([a[0] + (cur[0] - a[0]) * u, a[1] + (cur[1] - a[1]) * u, a[2] == null ? null : a[2] + (cur[2] - a[2]) * u]); } }
      pts.push(cur);
    }
    let run = [];
    const flush = () => { if (run.length) { const n = { ...s, id: drId(), p: [] }; delete n.q; const q = []; for (const u of run) { n.p.push(drRound(u[0]), drRound(u[1])); if (u[2] != null) q.push(drRound(u[2], 2)); } if (q.length === run.length) n.q = q; out.push(n); } run = []; };
    for (const u of pts) { if (Math.hypot(u[0] - x, u[1] - y) <= hw) flush(); else run.push(u); }
    flush();
  }
  return { strokes: out, changed };
}

// Ramer-Douglas-Peucker on a flat list with an optional pressure list kept in step: fewer points, same look
function drSimplify(p, q, eps) {
  const n = p.length / 2; if (n < 3) return { p: p.slice(), q: q ? q.slice() : null };
  const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1; const st = [[0, n - 1]];
  while (st.length) {
    const [a, b] = st.pop(); let md = 0, mi = -1;
    for (let i = a + 1; i < b; i++) { const d = drSegDist(p[i * 2], p[i * 2 + 1], p[a * 2], p[a * 2 + 1], p[b * 2], p[b * 2 + 1]); if (d > md) { md = d; mi = i; } }
    if (md > eps && mi > 0) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
  const op = [], oq = q ? [] : null; for (let i = 0; i < n; i++) if (keep[i]) { op.push(p[i * 2], p[i * 2 + 1]); if (q) oq.push(q[i]); }
  return { p: op, q: oq };
}
// a stroke that wobbles around a straight line (the pen held still at the end) -> the straight line, else null
function drStraight(p) { const n = p.length / 2; if (n < 2) return null; const ax = p[0], ay = p[1], bx = p[p.length - 2], by = p[p.length - 1], L = Math.hypot(bx - ax, by - ay); if (L < 12) return null; let md = 0; for (let i = 1; i < n - 1; i++) md = Math.max(md, drSegDist(p[i * 2], p[i * 2 + 1], ax, ay, bx, by)); return md < Math.max(6, L * 0.06) ? [ax, ay, bx, by] : null; }
// an end point moved to the nearest 15 degrees about the start (Shift while drawing a line)
function drSnapAngle(ax, ay, bx, by) { const a = Math.atan2(by - ay, bx - ax), d = Math.hypot(bx - ax, by - ay), s = Math.round(a / (Math.PI / 12)) * (Math.PI / 12); return [ax + Math.cos(s) * d, ay + Math.sin(s) * d]; }
// a square (or circle) from the start to wherever the pointer is (Shift while drawing a box shape)
function drSnapSquare(ax, ay, bx, by) { const d = Math.max(Math.abs(bx - ax), Math.abs(by - ay)); return [ax + (bx >= ax ? d : -d), ay + (by >= ay ? d : -d)]; }

/* ---------- paths: the one description of a stroke that both the canvas (Path2D) and the SVG file use ---------- */
const drNum = x => { const r = Math.round(x * 10) / 10; return Object.is(r, -0) ? '0' : String(r); };
// a smooth line through the points: quadratic curves whose control points are the points themselves and whose ends are the midpoints (no overshoot, no kinks)
function drLineD(p) {
  const n = p.length / 2; if (n < 1) return ''; if (n === 1) return `M${drNum(p[0])} ${drNum(p[1])}h.01`;
  let d = `M${drNum(p[0])} ${drNum(p[1])}`; if (n === 2) return d + `L${drNum(p[2])} ${drNum(p[3])}`;
  for (let i = 1; i < n - 1; i++) d += `Q${drNum(p[i * 2])} ${drNum(p[i * 2 + 1])} ${drNum((p[i * 2] + p[i * 2 + 2]) / 2)} ${drNum((p[i * 2 + 1] + p[i * 2 + 3]) / 2)}`;
  return d + `L${drNum(p[n * 2 - 2])} ${drNum(p[n * 2 - 1])}`;
}
// the outline of a stroke whose width follows the pressure (a closed shape to fill: a line cannot change its width)
function drOutlineD(s) {
  const n = s.p.length / 2, hw = i => Math.max(0.2, s.w * drPressureFactor(s.q[i]) / 2); if (n < 2) { const r = hw(0); return `M${drNum(s.p[0] - r)} ${drNum(s.p[1])}a${drNum(r)} ${drNum(r)} 0 1 0 ${drNum(r * 2)} 0a${drNum(r)} ${drNum(r)} 0 1 0 ${drNum(-r * 2)} 0Z`; }
  const L = [], R = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); let dx = s.p[b * 2] - s.p[a * 2], dy = s.p[b * 2 + 1] - s.p[a * 2 + 1], len = Math.hypot(dx, dy);
    if (!len) { const prev = L.length ? L[L.length - 1] : null; if (prev && i) { dx = prev.dx; dy = prev.dy; len = 1; } else { dx = 1; dy = 0; len = 1; } }
    dx /= len; dy /= len; const h = hw(i), x = s.p[i * 2], y = s.p[i * 2 + 1];
    L.push({ x: x - dy * h, y: y + dx * h, dx, dy }); R.push({ x: x + dy * h, y: y - dx * h });
  }
  const side = a => { let d = ''; for (let i = 1; i < a.length - 1; i++) d += `Q${drNum(a[i].x)} ${drNum(a[i].y)} ${drNum((a[i].x + a[i + 1].x) / 2)} ${drNum((a[i].y + a[i + 1].y) / 2)}`; return d; };
  const rev = R.slice().reverse(), h0 = hw(0), h1 = hw(n - 1);
  return `M${drNum(L[0].x)} ${drNum(L[0].y)}${side(L)}L${drNum(L[n - 1].x)} ${drNum(L[n - 1].y)}A${drNum(h1)} ${drNum(h1)} 0 0 0 ${drNum(R[n - 1].x)} ${drNum(R[n - 1].y)}${side(rev)}L${drNum(R[0].x)} ${drNum(R[0].y)}A${drNum(h0)} ${drNum(h0)} 0 0 0 ${drNum(L[0].x)} ${drNum(L[0].y)}Z`;
}
function drArrowD(s) {
  const [x1, y1, x2, y2] = s.p, a = Math.atan2(y2 - y1, x2 - x1), len = Math.hypot(x2 - x1, y2 - y1), h = Math.min(Math.max(12, s.w * 4.5), len * 0.6), sp = 0.5;
  return `M${drNum(x1)} ${drNum(y1)}L${drNum(x2)} ${drNum(y2)}M${drNum(x2 - Math.cos(a - sp) * h)} ${drNum(y2 - Math.sin(a - sp) * h)}L${drNum(x2)} ${drNum(y2)}L${drNum(x2 - Math.cos(a + sp) * h)} ${drNum(y2 - Math.sin(a + sp) * h)}`;
}
const drRr = s => { const [x1, y1, x2, y2] = s.p, w = Math.abs(x2 - x1), h = Math.abs(y2 - y1); return Math.max(0, Math.min(s.r != null ? s.r : Math.min(w, h) * 0.2, w / 2, h / 2)); };
// the path (as an SVG path string) of any stroke except text
function drStrokeD(s) {
  const p = s.p;
  if (drFree(s)) return s.q ? drOutlineD(s) : drLineD(p);
  if (s.k === 'line') return `M${drNum(p[0])} ${drNum(p[1])}L${drNum(p[2])} ${drNum(p[3])}`;
  if (s.k === 'arrow') return drArrowD(s);
  const poly = s.k === 'poly' ? p : drShapePoly(s), pt = i => `${drNum(poly[i])} ${drNum(poly[i + 1])}`;
  if (s.k === 'ellipse') { const l = Math.min(p[0], p[2]), r = Math.max(p[0], p[2]), t = Math.min(p[1], p[3]), b = Math.max(p[1], p[3]), rx = (r - l) / 2, ry = (b - t) / 2, cy = (t + b) / 2; return `M${drNum(l)} ${drNum(cy)}A${drNum(rx)} ${drNum(ry)} 0 1 0 ${drNum(r)} ${drNum(cy)}A${drNum(rx)} ${drNum(ry)} 0 1 0 ${drNum(l)} ${drNum(cy)}Z`; }
  if (s.k === 'rrect') { const l = Math.min(p[0], p[2]), r = Math.max(p[0], p[2]), t = Math.min(p[1], p[3]), b = Math.max(p[1], p[3]), k = drRr(s); return `M${drNum(l + k)} ${drNum(t)}H${drNum(r - k)}A${drNum(k)} ${drNum(k)} 0 0 1 ${drNum(r)} ${drNum(t + k)}V${drNum(b - k)}A${drNum(k)} ${drNum(k)} 0 0 1 ${drNum(r - k)} ${drNum(b)}H${drNum(l + k)}A${drNum(k)} ${drNum(k)} 0 0 1 ${drNum(l)} ${drNum(b - k)}V${drNum(t + k)}A${drNum(k)} ${drNum(k)} 0 0 1 ${drNum(l + k)} ${drNum(t)}Z`; }
  let d = 'M' + pt(0); for (let i = 2; i < poly.length; i += 2) d += 'L' + pt(i); return d + (s.k === 'poly' && s.z === 0 ? '' : 'Z');
}
// the faint paper pattern as one path (lines, a grid, dots): a path draws the same in every viewer, where a <pattern> does not
function drBgD(d) {
  const C = drC(), g = C.GRID[d.bg]; if (!g) return ''; let o = '';
  if (d.bg === 'grid') { for (let x = g; x < d.w; x += g) o += `M${x} 0V${d.h}`; for (let y = g; y < d.h; y += g) o += `M0 ${y}H${d.w}`; }
  else if (d.bg === 'lines') { for (let y = g + 24; y < d.h; y += g) o += `M0 ${y}H${d.w}`; }
  else for (let y = g / 2; y < d.h; y += g) for (let x = g / 2; x < d.w; x += g) o += `M${x} ${y}h.01`;
  return o;
}
// is the paper dark? (decides the colour of its lines)
function drDark(hex) { const c = drCol(hex, '#ffffff'), r = parseInt(c.slice(1, 3), 16), g = parseInt(c.slice(3, 5), 16), b = parseInt(c.slice(5, 7), 16); return (0.2126 * r + 0.7152 * g + 0.0722 * b) < 128; }
const drBgColor = (d, shown) => (drDark(shown || d.paper || '#ffffff') ? '#ffffff' : '#000000');

/* ---------- light and dark: how a page LOOKS (display only) ----------
   A drawing is stored exactly as it was drawn: its paper, its ink, its strokes. Light / Dark / Follow the app only changes how the PAPER is SHOWN on this device
   (a light paper is shown dark, with its lines to match). The ink is never changed: a stroke keeps the colour it was drawn in, in the editor, in a note, in every
   export and in sync. Near-black ink on a dark page (and near-white ink on a light one) can be hard to see; "Keep every stroke visible" (opt-in) then paints a thin
   halo of white or black UNDER such a stroke so it can be read, and only on this screen. WCAG 2.1 SC 1.4.11 asks 3:1 for graphics: DR_MIN_CONTRAST. */
const DR_MIN_CONTRAST = 3, DR_DARK_PAPER = '#1c1c1e';
function drRgb(hex) { const c = drCol(hex, '#ffffff'); return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]; }
function drHex(a) { return '#' + a.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join(''); }
// WCAG relative luminance (0 black .. 1 white) and the contrast ratio of two colours (1 .. 21)
function drLum(hex) { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }, c = drRgb(hex); return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); }
function drContrast(a, b) { const x = drLum(a), y = drLum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
// '#rgb', '#rrggbb', rgb()/rgba() and color(srgb r g b) as a computed style gives them -> '#rrggbb' ('' when it is none of these or fully transparent)
function drParseColor(t) {
  t = String(t == null ? '' : t).trim().toLowerCase(); const h = drCol(t, ''); if (h) return h;
  let m = t.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/);
  if (m) { const al = m[4] == null ? 1 : (m[4].endsWith('%') ? parseFloat(m[4]) / 100 : +m[4]); return al < 0.5 ? '' : drHex([+m[1], +m[2], +m[3]]); }
  m = t.match(/^color\(\s*srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+%?))?\s*\)$/);
  if (m) { const al = m[4] == null ? 1 : (m[4].endsWith('%') ? parseFloat(m[4]) / 100 : +m[4]); return al < 0.5 ? '' : drHex([m[1] * 255, m[2] * 255, m[3] * 255]); }
  return '';
}
// a light paper as a dark one of the same hue (the lightness is turned over, the colour softened); a paper that is dark already is left alone
function drDarkened(hex) {
  const [r, g, b] = drRgb(hex).map(v => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, dl = mx - mn;
  let h = 0, s = 0; if (dl > 1e-6) { s = dl / (1 - Math.abs(2 * l - 1)); h = mx === r ? ((g - b) / dl + 6) % 6 : mx === g ? (b - r) / dl + 2 : (r - g) / dl + 4; }
  const L = 0.11 + (1 - l) * 0.5, S = s * 0.6, C = (1 - Math.abs(2 * L - 1)) * S, X = C * (1 - Math.abs(h % 2 - 1)), m = L - C / 2, k = Math.floor(h) % 6;
  const t = [[C, X, 0], [X, C, 0], [0, C, X], [0, X, C], [X, 0, C], [C, 0, X]][k];
  return drHex(t.map(v => (v + m) * 255));
}
// the paper a person SEES: view 'light' shows it as saved, 'dark' shows a light paper dark. '' (transparent) stays '' (the backdrop shows through).
function drShownPaper(paper, view) { if (!paper) return ''; const p = drCol(paper, '#ffffff'); return view === 'dark' && drLum(p) >= 0.18 ? drDarkened(p) : p; }
// the colour behind the strokes where there is no paper (the chequer in the editor, the note or the app behind a picture in a note)
function drBackdrop(shown, view, appBg) { return shown || appBg || (view === 'dark' ? '#26262a' : '#f2f2f5'); }
// the colour an ink is SEEN in on a paper: an opacity below 1 mixes it with the paper, a highlighter multiplies
function drInkSeen(s, paper) {
  const c = drRgb(s.c), p = drRgb(paper), o = s.o == null ? 1 : s.o, base = s.k === 'hi' ? c.map((v, i) => v * p[i] / 255) : c;
  return drHex(base.map((v, i) => v * o + p[i] * (1 - o)));
}
const drHardToSee = (s, paper) => drContrast(drInkSeen(s, paper), paper) < DR_MIN_CONTRAST;
// the halo colour: white or black, whichever sets the ink off more
const drHaloFor = s => (drContrast(s.c, '#ffffff') >= drContrast(s.c, '#000000') ? '#ffffff' : '#000000');
// the strokes (of a list) that are hard to see on a paper
const drHardStrokes = (strokes, paper) => (strokes || []).filter(s => s && s.c && drHardToSee(s, paper));
// the colours of the editor's own marks (selection, handles, eraser ring, page edge) so each reads at 3:1 or more on the page it sits on
// (the edge of the page sits between the desk and the paper, so it must read against both: the softest grey that does, else the strongest)
function drEdgeFor(paper, desk) {
  if (!desk) return drLum(paper) < 0.18 ? '#a0a6b0' : '#6b7280';
  let soft = '', softM = 99, best = '#000000', bestM = -1;
  for (let v = 0; v <= 255; v += 3) { const c = drHex([v, v, v]), m = Math.min(drContrast(c, paper), drContrast(c, desk)); if (m > bestM) { bestM = m; best = c; } if (m >= 3.2 && m < softM) { softM = m; soft = c; } }
  return soft || best;
}
function drChrome(paper, desk) {
  const dark = drLum(paper) < 0.18, pick = (a, b) => (drContrast(a, paper) >= DR_MIN_CONTRAST ? a : b);
  return { acc: pick('#4772fa', dark ? '#8fb0ff' : '#1f3fb0'), ring: pick('#7c828d', dark ? '#b4bac4' : '#4b5563'), edge: drEdgeFor(paper, desk), handle: dark ? '#1c1c1e' : '#ffffff' };
}
// is the app itself dark? (its own background decides: it is right for every theme, also an imported one)
function drAppBg() { try { if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') return ''; const cs = getComputedStyle(document.documentElement); return drParseColor(cs.getPropertyValue('--bg')) || drParseColor(cs.getPropertyValue('--side')); } catch (e) { return ''; } }
function drAppDark() { const bg = drAppBg(); if (bg) return drLum(bg) < 0.18; try { return !!(typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches); } catch (e) { return false; } }
const drViewOf = (setting, appDark) => (setting === 'dark' ? 'dark' : setting === 'follow' ? (appDark ? 'dark' : 'light') : 'light');
// how pages look on this device now: { view: 'light' | 'dark', adapt }
function drLook() { const c = drCfg(); return { view: drViewOf(c.view, c.view === 'follow' && drAppDark()), adapt: c.adapt === true }; }
const drLookKey = k => (k.view === 'dark' ? 'd' : 'l') + (k.adapt ? 'a' : '');

/* ---------- the SVG of a drawing ---------- */
const drX = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function drStrokeSvg(s) {
  const C = drC(), o = s.o < 1 ? ` opacity="${s.o}"` : '';
  if (s.k === 'text') { const lines = String(s.t).split('\n'), y0 = s.p[1] + s.s * C.ASC; return `<text x="${drNum(s.p[0])}" y="${drNum(y0)}" font-family="Helvetica, Arial, sans-serif" font-size="${drNum(s.s)}" fill="${s.c}"${o} xml:space="preserve">${lines.map((l, i) => `<tspan x="${drNum(s.p[0])}"${i ? ` dy="${drNum(s.s * C.LH)}"` : ''}>${drX(l)}</tspan>`).join('')}</text>`; }
  const blend = s.k === 'hi' ? ' style="mix-blend-mode:multiply"' : '';
  if (drFree(s)) {
    if (s.q) return `<path d="${drOutlineD(s)}" fill="${s.c}"${o}${blend}/>`;
    if (s.p.length === 2) return `<circle cx="${drNum(s.p[0])}" cy="${drNum(s.p[1])}" r="${drNum(Math.max(0.2, s.w / 2))}" fill="${s.c}"${o}${blend}/>`;
    return `<path d="${drLineD(s.p)}" fill="none" stroke="${s.c}" stroke-width="${drNum(s.w)}" stroke-linecap="${s.k === 'hi' ? 'square' : 'round'}" stroke-linejoin="round"${o}${blend}/>`;
  }
  const st = `stroke="${s.c}" stroke-width="${drNum(s.w)}" stroke-linecap="round" stroke-linejoin="round"`, fill = s.f ? s.f : 'none', p = s.p;
  if (s.k === 'line') return `<line x1="${drNum(p[0])}" y1="${drNum(p[1])}" x2="${drNum(p[2])}" y2="${drNum(p[3])}" ${st}${o}/>`;
  if (s.k === 'arrow') return `<path d="${drArrowD(s)}" fill="none" ${st}${o}/>`;
  const l = Math.min(p[0], p[2]), t = Math.min(p[1], p[3]), w = Math.abs(p[2] - p[0]), h = Math.abs(p[3] - p[1]);
  if (s.k === 'rect') return `<rect x="${drNum(l)}" y="${drNum(t)}" width="${drNum(w)}" height="${drNum(h)}" fill="${fill}" ${st}${o}/>`;
  if (s.k === 'rrect') return `<rect x="${drNum(l)}" y="${drNum(t)}" width="${drNum(w)}" height="${drNum(h)}" rx="${drNum(drRr(s))}" fill="${fill}" ${st}${o}/>`;
  if (s.k === 'ellipse') return `<ellipse cx="${drNum(l + w / 2)}" cy="${drNum(t + h / 2)}" rx="${drNum(w / 2)}" ry="${drNum(h / 2)}" fill="${fill}" ${st}${o}/>`;
  const pts = (s.k === 'poly' ? p : drShapePoly(s)).map(drNum).reduce((a, v, i) => a + (i % 2 ? ',' : i ? ' ' : '') + v, '');
  return s.k === 'poly' && s.z === 0 ? `<polyline points="${pts}" fill="none" ${st}${o}/>` : `<polygon points="${pts}" fill="${fill}" ${st}${o}/>`;
}
// the metadata carried inside the file: the drawing itself, so OpenTick can open an exported picture for editing again. Written so no < > & can appear (valid JSON escapes), so it is safe inside XML.
function drMetaJson(d) { const o = { app: 'OpenTick', v: 1, drawing: { name: d.name, w: d.w, h: d.h, bg: d.bg, paper: d.paper, strokes: d.strokes, ...(d.img ? { img: d.img } : {}) } }; return JSON.stringify(o).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029'); }
// the body of the picture (shared by the file and the inline version)
function drBodySvg(d, o) {
  let h = ''; const lk = o.look || null, paper = lk ? drShownPaper(d.paper, lk.view) : d.paper, back = paper || (lk ? drBackdrop('', lk.view, o.appBg) : '');
  if (!o.transparent && paper) h += `<rect width="${d.w}" height="${d.h}" fill="${paper}"/>`;
  if (!o.transparent) { const g = drBgD(d); if (g) h += `<path d="${g}" fill="none" stroke="${drBgColor(d, back)}" stroke-opacity="${d.bg === 'dots' ? 0.3 : 0.12}" stroke-width="${d.bg === 'dots' ? 2.4 : 1}" stroke-linecap="round"/>`; }
  if (d.img) h += `<image xlink:href="${d.img}" x="0" y="0" width="${d.w}" height="${d.h}" preserveAspectRatio="xMidYMid meet"/>`;
  return h + d.strokes.map(s => (lk && lk.adapt && back && drHardToSee(s, back) ? drHaloSvg(s) : '') + drStrokeSvg(s)).join('');
}
// the halo UNDER a stroke that is hard to see on the page as shown (display only: a file or a sync never has it)
function drHaloSvg(s) {
  const hc = drHaloFor(s), h = { ...s, c: hc, o: 1, f: '', k: s.k === 'hi' ? 'pen' : s.k }, ring = `stroke="${hc}" stroke-width="3" stroke-linejoin="round" `;
  if (s.k === 'text') return drStrokeSvg(h).replace('<text ', '<text ' + ring);
  if (drFree(h) && h.q) return drStrokeSvg(h).replace('<path ', '<path ' + ring);
  h.w = s.w + 3; return drStrokeSvg(h);
}
// a standalone .svg file. o.size: the longest side in pixels (default: the drawing's own size) · o.transparent: no paper · o.meta === false: leave the editable data out
function drToSvg(dw, o) {
  o = o || {}; const d = drNormalise(dw), k = o.size ? Math.max(16, Math.min(8000, +o.size || 0)) / Math.max(d.w, d.h) : 1, W = Math.round(d.w * k), H = Math.round(d.h * k), title = drX(d.name || 'Drawing');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${d.w} ${d.h}" width="${W}" height="${H}" role="img" aria-label="${title}">\n<title>${title}</title>\n${o.meta === false ? '' : `<metadata id="opentick-drawing">${drMetaJson(d)}</metadata>\n`}${drBodySvg(d, o)}\n</svg>\n`;
}
// the same picture to put inside a page (no prolog, scales with its box, without the editable data)
var DR_CACHE = new Map();
function drSvgInline(dw, o) {
  o = o || {}; const d = drNormalise(dw), lk = o.look === null ? null : (o.look || drLook()), appBg = lk && lk.adapt && !d.paper ? drAppBg() : '';
  const key = d.id + '|' + (d.updated || 0) + '|' + d.strokes.length + '|' + (o.cls || '') + '|' + (o.label === false ? 0 : 1) + '|' + (lk ? drLookKey(lk) : '-') + appBg; o = { ...o, look: lk, appBg };
  if (DR_CACHE.has(key)) return DR_CACHE.get(key);
  const h = `<svg class="dw-svg${o.cls ? ' ' + drX(o.cls) : ''}" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${d.w} ${d.h}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${drX(d.name || 'Drawing')}"><title>${drX(d.name || 'Drawing')}</title>${drBodySvg(d, o)}</svg>`;
  if (DR_CACHE.size > 60) DR_CACHE.delete(DR_CACHE.keys().next().value); DR_CACHE.set(key, h); return h;
}
// a small picture of a drawing: HTML for a card, a list row or a pack's panel
function drThumb(id, o) {
  o = o || {}; const d = typeof id === 'string' ? drById(id) : id; if (!d) return `<span class="dw-thumb miss" style="width:${+o.w || 160}px;height:${+o.h || 110}px"></span>`;
  return `<span class="dw-thumb" style="width:${+o.w || 160}px;height:${+o.h || 110}px">${drSvgInline(d, { cls: 'dw-t' })}</span>`;
}

/* ---------- reading a SVG back ---------- */
const drUnxml = s => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
// the sizes a SVG says it has: [w, h] from its viewBox or its width / height
function drSvgSize(t) {
  const tag = (String(t).match(/<svg\b[^>]*>/i) || [''])[0], vb = tag.match(/\bviewBox\s*=\s*["']\s*([-\d.eE+]+)[\s,]+([-\d.eE+]+)[\s,]+([-\d.eE+]+)[\s,]+([-\d.eE+]+)\s*["']/i), at = n => { const m = tag.match(new RegExp('\\b' + n + '\\s*=\\s*["\']\\s*([\\d.]+)\\s*(?:px)?\\s*["\']', 'i')); return m ? +m[1] : 0; };
  let w = vb ? +vb[3] : 0, h = vb ? +vb[4] : 0; if (!(w > 0 && h > 0)) { w = at('width'); h = at('height'); } if (!(w > 0 && h > 0)) { w = 800; h = 600; }
  const k = Math.min(1, 1600 / Math.max(w, h)); return [Math.round(w * k), Math.round(h * k)];
}
// text of a SVG with what could run or load removed (the browser already shows a SVG used as a picture without running it: this is for every other viewer of the exported file)
// The text is read one token at a time and written out again. Cutting matches out with replacements can be fooled by text that only becomes a tag once
// something else is gone; here every "<" that reaches the result is the start of a tag this function wrote, or is turned into "&lt;".
const drXmlText = s => String(s).replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (m, k) => {
  if (k[0] !== '#') return k === 'amp' ? '&' : k === 'lt' ? '<' : k === 'gt' ? '>' : k === 'quot' ? '"' : "'";
  const n = k[1] === 'x' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10); return n <= 0x10ffff ? String.fromCodePoint(n) : '';
});
function drSvgAttrs(attrs) {
  return String(attrs).replace(/(\s+)([^\s<>/="']+)(?:(\s*=\s*)("[^"]*"|'[^']*'|[^\s<>="'`]+))?/g, (whole, gap, name, eq, value) => {
    const local = name.slice(name.lastIndexOf(':') + 1).toLowerCase();
    if (local.startsWith('on') || local === 'base') return ''; // event handlers; xml:base would send "#part" addresses somewhere else
    if (value === undefined) return whole;
    const plain = drXmlText(/^["']/.test(value) ? value.slice(1, -1) : value);
    if (local === 'href' || local === 'src') return /^\s*(?:#|data:image\/)/i.test(plain) ? whole : '';
    if (local !== 'style' && !plain.includes('\\') && !/url\s*\(|javascript:|vbscript:/i.test(plain.replace(/[\u0000-\u001f]/g, ''))) return whole; // (no escape and no address: nothing to check)
    const safe = themeClean(plain); return safe === plain ? whole : gap + name + '="' + drX(safe) + '"';
  });
}
function drSvgSafe(t) {
  const s = String(t), banned = /^(?:script|foreignobject|iframe|object|embed|audio|video|link|meta|animate|set|handler|listener)$/i;
  const tag = /<(\/?)([^\s<>/="'!?]+)((?:\s+[^\s<>/="']+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s<>="'`]+))?)*)(\s*)(\/?)>/y;
  const dropped = [], open = new Map(); // the open elements inside something that is being left out, and how many of each name are among them
  let out = '', css = null, i = 0; // css: inside <style>, what was written there { raw, plain }
  const chars = (raw, plain) => { if (dropped.length) return; if (css) { css.raw += raw; css.plain += plain; } else out += raw; };
  const endStyle = () => { if (!css) return; const safe = themeClean(css.plain); out += safe === css.plain ? css.raw : drX(safe); css = null; };
  while (i < s.length) {
    let lt = s.indexOf('<', i); if (lt < 0) lt = s.length;
    if (lt > i) { const text = s.slice(i, lt); chars(text, css ? drXmlText(text) : ''); }
    if (lt === s.length) break;
    if (s.startsWith('<!--', lt)) { const end = s.indexOf('-->', lt + 4); if (end < 0) break; i = end + 3; continue; }
    if (s.startsWith('<![CDATA[', lt)) { const end = s.indexOf(']]>', lt + 9); if (end < 0) break; const inner = s.slice(lt + 9, end); chars(drX(inner), inner); i = end + 3; continue; } // the same characters, without the wrapper
    if (s.startsWith('<?', lt)) { const end = s.indexOf('?>', lt + 2); if (end < 0) break; i = end + 2; continue; }
    if (s.startsWith('<!', lt)) { const d = /<![^[>]*(?:\[(?:[^\]]*\])?[^>]*)?>/y; d.lastIndex = lt; if (!d.test(s)) break; i = d.lastIndex; continue; } // DOCTYPE and its entities
    tag.lastIndex = lt; const m = tag.exec(s);
    if (!m) { chars('&lt;', '<'); i = lt + 1; continue; }
    i = tag.lastIndex;
    const [whole, close, name, attrs, space, self] = m, local = name.slice(name.lastIndexOf(':') + 1);
    if (dropped.length) {
      // (the count first: looking through thousands of unclosed elements for a name that is not there, once for every closing tag, would take minutes)
      if (close) { if (open.get(name)) while (dropped.length) { const e = dropped.pop(); open.set(e, open.get(e) - 1); if (e === name) break; } }
      else if (!self) { dropped.push(name); open.set(name, (open.get(name) || 0) + 1); }
      continue;
    }
    if (banned.test(local)) { if (!close && !self) { dropped.push(name); open.set(name, (open.get(name) || 0) + 1); } continue; }
    if (close) { if (/^style$/i.test(local)) endStyle(); out += whole; continue; }
    endStyle(); // (an element inside <style> ends the style sheet)
    out += '<' + name + drSvgAttrs(attrs) + space + self + '>';
    if (/^style$/i.test(local) && !self) css = { raw: '', plain: '' };
  }
  endStyle();
  return out;
}
const drB64 = s => { const b = typeof btoa === 'function' ? btoa(unescape(encodeURIComponent(s))) : Buffer.from(s, 'utf8').toString('base64'); return b; };
// SVG text -> a drawing record (not stored) or null. A file made by OpenTick comes back whole and editable; any other SVG becomes a locked picture to draw over.
function drFromSvg(text, name) {
  const C = drC(); const t = String(text == null ? '' : text); if (t.length > 14e6 || !/<svg[\s>]/i.test(t)) return null;
  const m = t.match(/<metadata\b[^>]*\bid\s*=\s*["']opentick-drawing["'][^>]*>([\s\S]*?)<\/metadata>/i);
  if (m) {
    try {
      let j = m[1].trim().replace(/^<!\[CDATA\[/, '').replace(/\]\]>$/, ''); if (j[0] !== '{') j = drUnxml(j);
      const o = JSON.parse(j), x = o && typeof o === 'object' ? (o.drawing && typeof o.drawing === 'object' ? o.drawing : o) : null;
      if (x && Array.isArray(x.strokes)) { const d = drNew({ name: drStr(x.name, 80) || name || '', w: +x.w, h: +x.h, bg: x.bg, paper: x.paper, strokes: x.strokes, img: x.img }); return d; }
    } catch (e) { /* the data inside is damaged: show the picture instead */ }
  }
  const safe = drSvgSafe(t), [w, h] = drSvgSize(t), img = 'data:image/svg+xml;base64,' + drB64(safe);
  if (img.length > C.MAX_IMG) return null; // too big to keep inside a record
  const title = t.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return drNew({ name: name || (title ? drUnxml(title[1]).trim().slice(0, 80) : ''), w, h, bg: 'plain', paper: '', strokes: [], img });
}

/* ---------- what packs bring (pack.draw: palettes, stencils, papers; stored by the pack platform, cleaned here) ---------- */
function drCleanKit(raw) {
  const C = drC(), k = { palettes: [], stencils: [], papers: [] }; if (!raw || typeof raw !== 'object') return k;
  const nm = (x, d) => drStr(x, 60).trim() || d, id = (x, i, pre) => (/^[\w-]{1,40}$/.test(x) ? x : pre + (i + 1));
  for (const [i, p] of (Array.isArray(raw.palettes) ? raw.palettes : []).slice(0, 12).entries()) { if (!p || typeof p !== 'object') continue; const colors = (Array.isArray(p.colors) ? p.colors : []).map(c => drCol(c, '')).filter(Boolean).slice(0, 24); if (colors.length >= 4) k.palettes.push({ id: id(p.id, i, 'pal'), name: nm(p.name, 'Colours'), colors }); }
  for (const [i, p] of (Array.isArray(raw.papers) ? raw.papers : []).slice(0, 12).entries()) { if (!p || typeof p !== 'object') continue; k.papers.push({ id: id(p.id, i, 'paper'), name: nm(p.name, 'Paper'), bg: C.BGS.includes(p.bg) ? p.bg : 'plain', paper: p.paper === '' ? '' : drCol(p.paper, '#ffffff') }); }
  for (const [i, p] of (Array.isArray(raw.stencils) ? raw.stencils : []).slice(0, 40).entries()) { if (!p || typeof p !== 'object') continue; const strokes = drCleanInfo(p.strokes, { strokes: C.PACK_STROKES, nums: C.PACK_NUMS }).strokes; if (strokes && strokes.length) k.stencils.push({ id: id(p.id, i, 'st'), name: nm(p.name, 'Stencil'), w: Math.round(drClamp(+p.w || 600, C.MIN_W, 4000)), h: Math.round(drClamp(+p.h || 400, C.MIN_W, 4000)), bg: C.BGS.includes(p.bg) ? p.bg : 'plain', strokes }); }
  return k;
}
// a pack record's kit as it is kept (cleaned), or nothing when it brings nothing. A declaration: migrate() reaches it while core.js is loading.
function drKitKeep(raw) { if (!raw || typeof raw !== 'object') return undefined; const k = drCleanKit(raw); return k.palettes.length || k.stencils.length || k.papers.length ? k : undefined; }
var DR_KIT = typeof WeakMap === 'function' ? new WeakMap() : null;
// the kits of the packs that are installed and on: [{ packId, packName, palettes, stencils, papers }]
function drKits() {
  const out = []; for (const r of (typeof S !== 'undefined' && S.packs) || []) {
    if (!r || !r.draw || r.state === 'removed' || r.state === 'disabled') continue;
    let k = DR_KIT && DR_KIT.get(r.draw); if (!k) { k = drCleanKit(r.draw); if (DR_KIT) DR_KIT.set(r.draw, k); }
    if (k.palettes.length || k.stencils.length || k.papers.length) out.push({ packId: r.packId || r.id, packName: r.name || r.packId || '', ...k });
  }
  return out;
}
// a new drawing (not stored) from a stencil of a pack
function drFromStencil(packId, stencilId) {
  const kit = drKits().find(k => k.packId === packId), st = kit && kit.stencils.find(s => s.id === stencilId); if (!st) return null;
  return drNew({ name: st.name, w: st.w, h: st.h, bg: st.bg, strokes: st.strokes.map(s => ({ ...s, id: drId() })), from: { t: 'pack', id: packId } });
}
Object.assign(IC, { // tool icons of the drawing editor (24x24, stroked)
  'dw-pen': '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/>', 'dw-marker': '<path d="M9 11l-5 5v4h4l5-5"/><path d="M14 4l6 6-8 8-6-6z"/>', 'dw-hi': '<path d="M3 21h7"/><path d="M13 3l8 8-7 7-8-8z"/><path d="M6 14l4 4"/>',
  'dw-eraser': '<path d="M20 20H9l-5-5a2 2 0 010-3l8-8a2 2 0 013 0l5 5a2 2 0 010 3l-8 8"/><path d="M9 20l-5-5"/>', 'dw-select': '<path d="M5 3l14 8-6 2-2 6z"/>', 'dw-line': '<path d="M5 19L19 5"/>',
  'dw-arrow': '<path d="M5 19L19 5"/><path d="M9 5h10v10"/>', 'dw-rect': '<rect x="4" y="6" width="16" height="12"/>', 'dw-rrect': '<rect x="4" y="6" width="16" height="12" rx="4"/>', 'dw-ellipse': '<ellipse cx="12" cy="12" rx="8" ry="6"/>',
  'dw-tri': '<path d="M12 5l8 14H4z"/>', 'dw-star': '<path d="M12 3l2.7 5.8 6.3.8-4.6 4.4 1.2 6.3L12 17.3 6.4 20.3l1.2-6.3L3 9.6l6.3-.8z"/>', 'dw-poly': '<path d="M12 3l8 6-3 10H7L4 9z"/>',
  'dw-text': '<path d="M5 6V4h14v2"/><path d="M12 4v16"/><path d="M9 20h6"/>', 'dw-fit': '<path d="M4 9V4h5"/><path d="M20 9V4h-5"/><path d="M4 15v5h5"/><path d="M20 15v5h-5"/>', 'dw-grid': '<path d="M3 3h18v18H3z"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>',
  'dw-hand': '<path d="M8 13V5a1.5 1.5 0 013 0v6M11 11V3.5a1.5 1.5 0 013 0V11M14 11V5.5a1.5 1.5 0 013 0V13M17 9a1.5 1.5 0 013 0v5a7 7 0 01-7 7h-1a6 6 0 01-5-3l-3-5a1.5 1.5 0 012.3-1.9L8 14"/>', 'dw-palette': '<path d="M12 3a9 9 0 100 18c1.5 0 2-1 1.5-2s-.5-2 1-2H17a4 4 0 004-4c0-5-4-10-9-10z"/><circle cx="7.5" cy="11" r="1"/><circle cx="11" cy="7" r="1"/><circle cx="16" cy="8" r="1"/>',
  'dw-fill': '<path d="M7 11l5-8 7 7-8 5z"/><path d="M5 20c1.5 0 2-1.5 2-3-1 .5-3 1.5-2 3z"/>', 'dw-sketch': '<path d="M3 17c3-6 5 3 9-3s5 1 9-5"/><path d="M3 21h18"/>',
});
