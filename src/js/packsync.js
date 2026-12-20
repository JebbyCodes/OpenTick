/* OpenTick packsync: pack format 6, "keep in step".
   A section of a pack can say: every record of <another section> (Classes, say) is an entry of mine, and these fields of mine are filled from it. The entry points back at the
   record (a reference field), so it is found again and kept up to date: add a class and a Subject appears, rename it and the Subject follows.
     "sync": [{ "id": "from-classes", "name": "Update from Classes", "from": "classes", "into": "class",
                "map": { "title": "{title}", "short-name": "{short}", "room": "{room}" }, "update": true, "auto": true }]
   A second kind of rule fills an entry from the record ITS OWN reference field points at (the part of a "lookup" a pack needs):
     { "id": "subject-name", "via": "class", "map": { "subject": "{title}" } }   -> when an entry's class is chosen, its Subject is the class's name, and follows a rename
   from    a built-in section (or a slot of the pack: the section the person chose)         into   the key of a reference field of this section that points at `from`
   map     field key (or "title") -> text with {field of the source} in it                   update refresh the mapped fields when the source changes (default yes); false = only add
   auto    run by itself whenever the source changes (default yes); the button always works
   It reads through the pack's own permissions (list_records + view_record_summary for the fields it uses, pkApi(...).table), so a pack that was not allowed to read Classes gets nothing.
   An entry you delete is not made again by itself (only the button brings it back). Nothing is ever deleted by this: a class that is gone leaves its entry where it is.
   The normaliser is a function declaration on purpose: xsNormalise calls it through migrate() while core.js is still loading. */
function pksyToks(t) { const o = []; String(t == null ? '' : t).replace(/\{([\w-]{1,24})\}/g, (m, k) => { if (!o.includes(k)) o.push(k); return m; }); return o; }
function pksyFieldsOf(rule) { const o = []; for (const t of Object.values(rule.map || {})) for (const k of pksyToks(t)) if (!o.includes(k)) o.push(k); return o.slice(0, 12); }
// the rules of a stored section (field ids): anything that does not hold together is dropped
function pksyKeep(list, s) {
  const out = [], seen = {}, fs = (s && s.fields) || [], native = t => typeof t === 'string' && saTargetOk(t) && !/^sec:/.test(t);
  for (const r of (Array.isArray(list) ? list : []).slice(0, 4)) {
    if (!r || typeof r !== 'object') continue; const id = /^[\w-]{1,24}$/.test(r.id || '') ? r.id : ''; if (!id || seen[id]) continue;
    const via = r.via ? fs.find(f => f.id === r.via && f.type === 'reference') : null, into = !r.via ? fs.find(f => f.id === r.into && f.type === 'reference') : null, from = via ? (via.ref && native(via.ref.to) ? via.ref.to : '') : native(r.from) ? r.from : '';
    if (!from || !(via || into)) continue;
    const map = {}; for (const k of Object.keys(r.map && typeof r.map === 'object' ? r.map : {}).slice(0, 12)) { const f = fs.find(x => x.id === k); if ((k === 'title' || (f && f.type !== 'calculated' && f.type !== 'reference')) && typeof r.map[k] === 'string') map[k] = r.map[k].slice(0, 200); }
    if (via ? !Object.keys(map).length : !map.title) { if (via) continue; map.title = '{title}'; } seen[id] = 1;
    out.push({ id, name: String(r.name == null ? '' : r.name).trim().slice(0, 40), from, ...(via ? { via: via.id } : { into: into.id }), map, update: via ? true : r.update !== false, auto: r.auto !== false });
  }
  return out;
}
// what the section remembers: the records it has already made an entry for (so deleting an entry is respected)
function pksyKeepSeen(x, rules) {
  const o = {}; if (!x || typeof x !== 'object' || Array.isArray(x)) return o;
  for (const r of rules) if (Array.isArray(x[r.id])) o[r.id] = x[r.id].filter(v => typeof v === 'string' && v.length <= 60).slice(-500);
  return o;
}
function pksyNeeds(rule) { return [[rule.from, 'list_records'], [rule.from, 'view_record_summary']]; }
const pksyWord = rule => { const ad = typeof saAdapter === 'function' ? saAdapter(rule.from) : null; return ad ? ad.name : rule.from; };

/* ---------- reading a pack file ---------- */
// raw rules of a pack section (keys) -> cleaned rules (keys). `fields` are the cleaned fields of the section.
function pksyClean(raw, section, fields, warn, perms) {
  if (raw == null) return []; if (!Array.isArray(raw)) { warn.push(`“${section.name}” has “keep in step” rules in a form OpenTick does not understand, so they were left out.`); return []; }
  const asked = new Set(perms ? perms.sections.flatMap(s => s.capabilities.map(c => pkpKey(s.id, c.id))) : []), out = [], seen = {};
  for (const r of raw.slice(0, 4)) {
    if (!r || typeof r !== 'object') continue; const id = /^[\w-]{1,24}$/.test(r.id || '') ? r.id : ''; if (!id || seen[id]) continue;
    const label = pkS(r.name || r.id, 40) || id, ref = (fields || []).find(f => f.key === (r.via || r.into)), via = !!r.via, from = via ? (ref && ref.ref ? ref.ref.to : '') : typeof r.from === 'string' ? r.from : '';
    if (!from || !saTargetOk(from) || /^sec:/.test(from)) { warn.push(`The rule “${label}” of “${section.name}” does not name a section OpenTick can read from, so it was left out.`); continue; }
    if (!ref || ref.type !== 'reference' || !ref.ref || ref.ref.to !== from) { warn.push(`The rule “${label}” of “${section.name}” needs a reference field that points at ${from}, so it was left out.`); continue; }
    const map = {}; for (const k of Object.keys(r.map && typeof r.map === 'object' ? r.map : {}).slice(0, 12)) {
      const f = (fields || []).find(x => x.key === k); if (typeof r.map[k] !== 'string') continue;
      if (k !== 'title' && (!f || f.type === 'calculated' || f.type === 'reference')) { warn.push(`The rule “${label}” of “${section.name}” fills “${k}”, which cannot be filled that way, so that part was left out.`); continue; }
      map[k] = r.map[k].slice(0, 200);
    }
    if (!via && !map.title) map.title = '{title}';
    let ad = null; try { ad = SN[from] || null; } catch (e) { ad = null; } const known = ad ? ad.fields.map(f => f.key) : null; // (a slot is checked when it runs: it is whatever section the person chose)
    if (known) for (const [k, t] of Object.entries(map)) { const bad = pksyToks(t).filter(x => !known.includes(x)); if (bad.length) { warn.push(`The rule “${label}” of “${section.name}” uses {${bad[0]}}, which ${ad.name} does not have, so “${k}” was left out.`); delete map[k]; } }
    if (via && !Object.keys(map).length) { warn.push(`The rule “${label}” of “${section.name}” fills nothing, so it was left out.`); continue; } if (!via && !map.title) map.title = '{title}';
    const rule = { id, name: pkS(r.name, 40), from, ...(via ? { via: ref.key } : { into: ref.key }), map, update: via ? true : r.update !== false, auto: r.auto !== false }, miss = pksyNeeds(rule).map(([t, c]) => pkpKey(t, c)).filter(k => !asked.has(k));
    if (miss.length) { warn.push(`The rule “${label}” of “${section.name}” needs permissions the pack does not ask for (${miss.join(', ')}), so it was left out.`); continue; }
    seen[id] = 1; out.push(rule);
  }
  return out;
}
// a cleaned rule (keys) -> the stored rule (field ids), when the section is installed
function pksyMapIds(list, ids) { return (list || []).map(r => ({ ...r, ...(r.via ? { via: ids[r.via] || '' } : { into: ids[r.into] || '' }), map: Object.fromEntries(Object.entries(r.map).map(([k, v]) => [k === 'title' ? 'title' : ids[k] || '', v]).filter(([k]) => k)) })); }
// a stored rule back to the pack's keys (an export)
function pksyMapKeys(list, fields) { const key = id => { const f = fields.find(x => x.id === id); return f ? f.id : ''; }; return (list || []).map(r => ({ id: r.id, ...(r.name ? { name: r.name } : {}), from: r.from, ...(r.via ? { via: key(r.via) } : { into: key(r.into) }), map: Object.fromEntries(Object.entries(r.map).map(([k, v]) => [k === 'title' ? 'title' : key(k), v]).filter(([k]) => k)), update: r.update, auto: r.auto })).filter(r => r.into || r.via); }

/* ---------- running a rule ---------- */
function pksyFill(tpl, rec) { return String(tpl || '').replace(/\{([\w-]{1,24})\}/g, (m, k) => { const v = rec[k]; return Array.isArray(v) ? v.join(' ') : v == null || typeof v === 'object' ? '' : String(v); }).trim(); }
// → { ok, added, updated, why, missing }.  o.manual: the person pressed the button (so an entry they deleted comes back, and a refusal is written down)
function pksyDo(s, rule, o = {}) {
  const res = { ok: false, added: 0, updated: 0, why: '' }, link = s.fields.find(f => f.id === (rule.via || rule.into)); if (!link) { res.why = 'The field that points at the source is gone.'; return res; }
  const rt = (typeof saConcrete === 'function' ? saConcrete(s.packId, rule.from) : '') || rule.from, api = pkApi(s.packId), t = api.table(rule.from, pksyFieldsOf(rule));
  if (!t.ok) { res.why = t.why || 'Not allowed'; res.missing = t.missing; return res; }
  const fields = new Map(s.fields.map(f => [f.id, f])), recs = new Map(t.records.map(r => [r.id, r])), now = Date.now();
  // what the source gives for each mapped field of one entry: { title, vals }
  const read = rec => { const vals = {}; let title = ''; for (const [k, tpl] of Object.entries(rule.map)) { const txt = pksyFill(tpl, rec); if (k === 'title') { title = txt; continue; } const f = fields.get(k); if (!f) continue; const v = xfdValue(f, txt); if (v !== null && v !== undefined) vals[k] = v; } return { title, vals }; };
  // put it on an entry; a value the source has nothing for is left as it is. true when something changed
  const apply = (e, { title, vals }) => { let ch = false; if (title && e.title !== xsStr(title, 200)) { e.title = xsStr(title, 200); ch = true; } for (const [k, v] of Object.entries(vals)) if (JSON.stringify(e.vals[k]) !== JSON.stringify(v)) { e.vals[k] = v; ch = true; } return ch; };
  if (rule.via) { // follow the reference of each entry
    for (const e of S.centries) if (e.sid === s.id) { const p = saRefList(e.vals[link.id]).map(saRefParse).find(x => x && x.target === rt), rec = p && recs.get(p.id); if (rec && apply(e, read(rec))) res.updated++; }
  } else {
    const byRef = new Map(); for (const e of S.centries) if (e.sid === s.id) for (const r of saRefList(e.vals[link.id])) { const p = saRefParse(r); if (p && p.target === rt && !byRef.has(p.id)) byRef.set(p.id, e); }
    s.syx = s.syx && typeof s.syx === 'object' && !Array.isArray(s.syx) ? s.syx : {}; const known = new Set(s.syx[rule.id] || []); let i = 0;
    for (const rec of t.records) {
      i++; let e = byRef.get(rec.id); const got = read(rec);
      if (!e) {
        if (!o.manual && known.has(rec.id)) continue; // (you deleted it: only the button brings it back)
        e = xeNormalise({ id: uid(), sid: s.id, title: got.title || rec.title || 'Untitled', vals: { ...got.vals, [link.id]: link.ref && link.ref.multi ? [saRefMake(rt, rec.id)] : saRefMake(rt, rec.id) }, created: now - i }); S.centries.push(e); res.added++; known.add(rec.id); continue;
      }
      known.add(rec.id); if (rule.update && apply(e, got)) res.updated++;
    }
    s.syx[rule.id] = [...known].slice(-500);
  }
  res.ok = true;
  if (res.added || res.updated || o.manual) { pkAudit({ packId: s.packId, op: 'sync', target: rt, rec: '', ok: true, cap: pkpKey(rule.from, 'view_record_summary') }); if (res.added || res.updated) { save(); if (typeof histNote === 'function') histNote('import', `${s.pack || 'A pack'}: ${pksyWords(res)} in “${s.name}” from ${pksyWord(rule)}`, 'pack'); } }
  return res;
}
const pksyWords = r => [r.added && `${plural(r.added, 'entry').replace('entrys', 'entries')} added`, r.updated && `${plural(r.updated, 'entry').replace('entrys', 'entries')} refreshed`].filter(Boolean).join(', ') || 'nothing to change';

/* ---------- when it runs by itself ---------- */
var PKSY_T = 0, PKSY_SIG = {}, PKSY_BUSY = false;
function pksyAny() { try { return S.csections.some(s => s.sync && s.sync.length && s.packId); } catch (e) { return false; } }
// save() calls this: a moment later every rule that may run by itself looks at its source
function pksyTouch() { if (PKSY_BUSY || !pksyAny()) return; clearTimeout(PKSY_T); PKSY_T = setTimeout(pksyAuto, 1500); }
function pksyOk(s, rule) { const f = pksyFieldsOf(rule); return pkCan(s.packId, rule.from, 'list_records').ok && pkCan(s.packId, rule.from, 'view_record_summary', { fields: f }).ok; }
function pksyAuto() {
  if (PKSY_BUSY) return; PKSY_BUSY = true; let n = 0;
  try {
    for (const s of S.csections.slice()) {
      if (!s.sync || !s.sync.length || !s.packId || (typeof pksHidden === 'function' && pksHidden(s))) continue;
      for (const rule of s.sync) {
        if (!rule.auto || !pksyOk(s, rule)) continue; // (not allowed yet: nothing is read, and nothing is written down about it)
        const src = pkApi(s.packId).table(rule.from, pksyFieldsOf(rule), { quiet: true }), sig = s.id + rule.id, now = JSON.stringify(src.records || []) + '|' + (rule.update ? 1 : 0) + (rule.via ? '|' + JSON.stringify(S.centries.filter(e => e.sid === s.id).map(e => [e.id, e.vals[rule.via]])) : '');
        if (!src.ok || PKSY_SIG[sig] === now) continue; const r = pksyDo(s, rule, {}); if (r.ok) { PKSY_SIG[sig] = now; n += r.added + r.updated; }
      }
    }
  } catch (e) { if (typeof logW === 'function') logW('packs', 'keep in step failed', { err: e }); } finally { PKSY_BUSY = false; }
  if (n && typeof renderMain === 'function') { try { renderMain(); } catch (e) { /* (a screen that is not drawn yet) */ } }
  return n;
}

/* ---------- on the section's page ---------- */
function pksyBar(s) {
  const imp = (s.sync || []).filter(r => r.into); if (!imp.length || !s.packId) return '';
  return `<div class="pksy">${imp.map(r => {
    const ok = pksyOk(s, r), word = pksyWord(r), why = ok ? '' : (pkCan(s.packId, r.from, 'list_records').why || pkCan(s.packId, r.from, 'view_record_summary', { fields: pksyFieldsOf(r) }).why || '');
    return `<div class="pksy-r"><span class="pksy-t">${ic('repeat', 14)} ${r.auto ? 'Kept in step with' : 'Fills from'} <b>${esc(word)}</b></span>${ok ? `<button type="button" class="btn sm" data-act="pksyrun" data-r="${esc(r.id)}">${esc(r.name || 'Update from ' + word)}</button>` : `<span class="hint">${esc(why)}</span><button type="button" class="btn sm" data-act="pksyperm">Review permissions</button>`}</div>`; }).join('')}</div>`;
}
Object.assign(XS_ACT, {
  pksyrun: el => { const s = xsById(U.page), r = s && (s.sync || []).find(x => x.id === el.dataset.r); if (!s || !r) return; const res = pksyDo(s, r, { manual: true }); if (!res.ok) { toast(res.why || 'Not allowed'); return; } PKSY_SIG[s.id + r.id] = ''; renderMain(); toast(res.added || res.updated ? pksyWords(res) : `Already in step with ${pksyWord(r)}`); },
  pksyperm: () => { const s = xsById(U.page); if (s && typeof pkpManager === 'function') pkpManager(s.packId, () => renderMain()); },
});

pk6Register({
  id: 'sync',
  // (the rules are read with each section: packSecExtras in packs.js)
  need: pack => pack.sections.some(s => s.sync && s.sync.length),
  has: () => false,
  install: pack => { setTimeout(pksyAuto, 400); },
});
