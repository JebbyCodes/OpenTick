/* OpenTick packdraw: pack format 6: what a pack can bring to drawings, next to the "Drawings" section it can read and write (secmore.js).
     "draw": { "palettes": [ { "id", "name", "colors": [ "#hex" … ] } ], "papers": [ { "id", "name", "bg": "plain|grid|lines|dots", "paper": "#hex or empty" } ],
               "stencils": [ { "id", "name", "w", "h", "bg", "strokes": [ … the same strokes a drawing is made of … ] } ] }
   They show up in the drawing editor while the pack is on (colour swatches, the page menu, a Stencils button) and go away with it. They are plain data, checked here, so no permission is asked. */
pk6Register({
  id: 'draw',
  read(raw, pack, warn) {
    if (raw.draw == null) return; if (typeof raw.draw !== 'object' || Array.isArray(raw.draw)) { warn.push('“draw” has to be an object, so it was left out.'); return; }
    const k = drCleanKit(raw.draw), n = (a, b) => (Array.isArray(raw.draw[a]) ? raw.draw[a].length : 0) - b.length;
    for (const [key, name] of [['palettes', 'colour palette'], ['papers', 'paper'], ['stencils', 'stencil']]) { const lost = n(key, k[key]); if (lost > 0) warn.push(`${lost} ${name}${lost === 1 ? '' : 's'} could not be used (a palette needs at least four colours; a stencil needs strokes within the limits) and ${lost === 1 ? 'was' : 'were'} left out.`); }
    if (k.palettes.length || k.papers.length || k.stencils.length) pack.draw = k;
  },
  need: pack => !!(pack.draw && (pack.draw.palettes.length || pack.draw.papers.length || pack.draw.stencils.length)),
  has: pack => !!pack.draw,
});
// "adds 2 palettes, 3 stencils" for the pack's page
function pkdSummary(kit) { const k = kit || {}, p = (n, w) => (n ? `${n} ${w}${n === 1 ? '' : 's'}` : ''); return [p((k.palettes || []).length, 'colour palette'), p((k.papers || []).length, 'paper'), p((k.stencils || []).length, 'stencil')].filter(Boolean).join(', '); }
// what an update does to the pack's drawing kit (shown in the update screen)
function pkdPlan(pack) {
  const out = [], rec = typeof pksRec === 'function' ? pksRec(pack.id) : null, old = (rec && rec.draw) || {}, now = pack.draw || {};
  for (const [k, w] of [['palettes', 'colour palette'], ['papers', 'paper'], ['stencils', 'stencil']]) {
    const had = new Set((old[k] || []).map(x => x.id)), mine = now[k] || [], fresh = mine.filter(x => !had.has(x.id)).length, gone = [...had].filter(id => !mine.some(x => x.id === id)).length;
    if (fresh) out.push(`${fresh} new ${w}${fresh === 1 ? '' : 's'} for drawing`);
    if (gone) out.push(`${gone} ${w}${gone === 1 ? '' : 's'} for drawing ${gone === 1 ? 'is' : 'are'} not in this version any more (drawings you made with ${gone === 1 ? 'it' : 'them'} stay as they are)`);
  }
  return out;
}
// the row of the preview before a pack is added
function pkdRows(pack) { const s = pkdSummary(pack.draw); return s ? `<div class="pk-i" style="--c:var(--acc)"><span>${ic('dw-pen', 18)}</span><b>For drawing</b><small>${esc(s)}</small></div>` : ''; }
