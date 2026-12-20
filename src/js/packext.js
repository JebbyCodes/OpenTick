/* Extra fields on tasks and notes, from a pack (0.10).  A pack can say  "extends": [{ "target": "tasks" | "notes", "name": "Estimate", "fields": [ …the same fields a
   section has… ], "groups": [], "row": ["points"] }]  and OpenTick shows those fields in a box on every task (or note), keeps what the person types, and may show
   up to two of them on the task's line in a list. It is data like the rest of a pack: nothing here can run anything.
   It needs ONE permission, "extend_fields" on tasks or notes (the install screen asks for it, and Settings → Installed packs can take it back). Without it, or while the
   pack is switched off or removed, the fields are not drawn; what was typed stays on the task and comes back with the pack.
   Where things live:
     the definitions   on the pack's own record (S.packs[].ext), so they sync and seal with it:  [{ target, key, name, fields [], fgroups [], row [] }]
     the values        on each task or note, t.pf = { '<packId>:<setKey>': { <fieldId>: value } }, which is part of the record, so it syncs, merges and encrypts with it.
   The fields are the section fields of xfields.js (text, number, date, choice, rating, calculated, shown-when, groups …), drawn by the same code as a section's entry form.
   Function declarations only where migrate() reaches them while core.js is loading (pkxCleanPf, pkxNorm). */
const PKX_KINDS = ['tasks', 'notes'];

/* ---------- cleaning (stored data, and anything that arrives from another device) ---------- */
function pkxCleanPf(pf) {
  if (!pf || typeof pf !== 'object' || Array.isArray(pf)) return null;
  const out = {};
  for (const slot of Object.keys(pf).slice(0, 40)) {
    if (!/^[a-z0-9-]{1,40}:[a-z0-9-]{1,24}$/.test(slot)) continue;
    const v = pf[slot]; if (!v || typeof v !== 'object' || Array.isArray(v)) continue; const o = {};
    for (const k of Object.keys(v).slice(0, 24)) {
      if (!/^[\w-]{1,24}$/.test(k) || k === '__proto__') continue; const x = v[k];
      if (typeof x === 'string') o[k] = x.slice(0, 5000); else if (typeof x === 'number' && isFinite(x)) o[k] = x; else if (typeof x === 'boolean') o[k] = x;
      else if (Array.isArray(x)) { const a = x.map(y => String(y == null ? '' : y).trim().slice(0, 40)).filter(Boolean).slice(0, 20); if (a.length) o[k] = a; }
    }
    if (Object.keys(o).length) out[slot] = o;
  }
  while (JSON.stringify(out).length > 24000 && Object.keys(out).length) delete out[Object.keys(out).pop()]; // (a record cannot be made enormous this way)
  return Object.keys(out).length ? out : null;
}
// the stored definitions of one pack: at most 4 sets, each a clean list of fields (the section cleaner does the work)
function pkxNorm(list) {
  const out = [], keys = {};
  for (const x of (Array.isArray(list) ? list : []).slice(0, 4)) {
    if (!x || typeof x !== 'object' || (x.target !== 'tasks' && x.target !== 'notes')) continue;
    const s = xsNormalise({ id: 'x-ext', name: String(x.name == null ? '' : x.name).trim().slice(0, 40) || 'Fields', fields: x.fields, fgroups: x.fgroups });
    if (!s.fields.length) continue;
    let key = String(x.key == null ? '' : x.key).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24) || 'set' + (out.length + 1); while (keys[x.target + key]) key = key.slice(0, 22) + 'x' + out.length; keys[x.target + key] = 1;
    const row = [...new Set((Array.isArray(x.row) ? x.row : []).filter(k => s.fields.some(f => f.id === k && f.type !== 'note')))].slice(0, 2);
    out.push({ target: x.target, key, name: s.name, fields: s.fields, ...(s.fgroups ? { fgroups: s.fgroups } : {}), ...(row.length ? { row } : {}) });
  }
  return out;
}

/* ---------- reading a pack (packs.js calls these) ---------- */
// each "extends" entry is read by the same code as a section (so every rule about fields applies), as a section-shaped shell marked with `mark`, then taken back out
function pkxShells(list, warn, mark) {
  const out = []; if (list == null) return out;
  if (!Array.isArray(list)) { warn.push('“extends” should be a list, so it was ignored.'); return out; }
  if (list.length > 4) warn.push('Only the first 4 sets of fields in “extends” were read.');
  for (const x of list.slice(0, 4)) {
    if (!x || typeof x !== 'object') continue;
    if (!PKX_KINDS.includes(x.target)) { warn.push(`“extends” can add fields to tasks or notes, not to “${pkS(x.target, 20)}”; that set was left out.`); continue; }
    out.push({ name: pkS(x.name, 40) || (x.target === 'tasks' ? 'Task fields' : 'Note fields'), key: x.key, fields: x.fields, groups: x.groups, __x: mark, __t: x.target, __r: x.row });
  }
  return out;
}
function pkxCollect(pack, warn) {
  const ext = [];
  pack.sections = pack.sections.filter(s => {
    if (!s.x) return true;
    if (!s.fields.length) { warn.push(`The fields for ${s.x.target} called “${s.name}” had no usable field, so they were left out.`); return false; }
    const asked = Array.isArray(s.x.row) ? s.x.row.map(k => String(k)) : [], row = [...new Set(asked.filter(k => s.fields.some(f => f.key === k && f.type !== 'note')))].slice(0, 2);
    if (asked.length && !row.length) warn.push(`“row” of “${s.name}” names no field that fits on a task’s line (long text does not), so it was ignored.`);
    ext.push({ target: s.x.target, key: s.key, name: s.name, row, fields: s.fields, ...(s.groups ? { groups: s.groups } : {}) }); return false;
  });
  if (!ext.length) return;
  pack.extends = ext; // it needs one permission per kind of record, and asks for it in the install screen whether or not the pack wrote that request itself
  const p = pack.permissions || { sections: [] };
  for (const t of new Set(ext.map(x => x.target))) {
    let sec = p.sections.find(s => s.id === t); if (!sec) { sec = { id: t, reason: '', capabilities: [] }; p.sections.push(sec); }
    if (!sec.capabilities.some(c => c.id === 'extend_fields')) sec.capabilities.push({ id: 'extend_fields', scope: {}, required: false, reason: `To show the extra fields this pack adds to your ${t}.` });
  }
  pack.permissions = p;
}

/* ---------- installing ---------- */
// a cleaned pack's sets, as they are kept on its record (fields by key become fields by id: the key IS the id here)
function pkxExt(pack) {
  return pkxNorm((pack.extends || []).map(x => { const ids = {}; for (const f of x.fields) ids[f.key] = f.key; const ps = { fields: x.fields, groups: x.groups || [], templates: [] }, more = pkfInstallExtras(ps, ids); return { target: x.target, key: x.key, name: x.name, row: x.row, fields: pkfInstallFields(ps, ids), fgroups: more.fgroups }; }));
}
function pkxInstall(pack) { const n = (pack.extends || []).length; return n ? { extra: [...new Set(pack.extends.map(x => x.target))].map(t => `extra fields on ${t}`) } : {}; }
const pkxList = rec => (rec && Array.isArray(rec.ext) ? rec.ext : []);
function pkxPlan(pack) { // what an update changes about the fields (shown in the update screen)
  const out = [], old = pkxList(pksRec(pack.id)), now = pack.extends || [];
  for (const x of now) {
    const was = old.find(o => o.target === x.target && o.key === x.key), fresh = was ? x.fields.filter(f => !was.fields.some(g => g.id === f.key)).length : x.fields.length;
    if (!was) out.push(`New: “${x.name}”, ${x.fields.length} field${x.fields.length === 1 ? '' : 's'} on your ${x.target}`); else if (fresh) out.push(`${fresh} new field${fresh === 1 ? '' : 's'} in “${x.name}” on your ${x.target}`);
  }
  for (const o of old) if (!now.some(x => x.target === o.target && x.key === o.key)) out.push(`“${o.name}” on your ${o.target} is not in this version any more (what you filled in stays, and comes back if it returns)`);
  return out;
}
function pkxRows(pack) {
  return (pack.extends || []).map(x => `<div class="pk-i" style="--c:var(--acc)"><span>${ic('sliders', 18)}</span><b>${esc(x.name)}</b><small>Adds ${x.fields.length} field${x.fields.length === 1 ? '' : 's'} to your ${esc(x.target)}: ${esc(x.fields.slice(0, 4).map(f => f.name).join(', '))}${x.fields.length > 4 ? '…' : ''}</small></div>`).join('');
}
// the permission: one capability on tasks and on notes (registered here because it is what this file does)
for (const t of PKX_KINDS) { const o = PKP_TARGETS[t]; if (o && o.caps) o.caps.extend_fields = pkaCap('modify', `Add its own fields to ${t}`, () => `Show extra fields the pack defines on your ${t}, and keep what you type in them. It cannot read or change anything else about a ${t === 'tasks' ? 'task' : 'note'}.`); }
// "Remove and delete its data" also clears what was typed into its fields
function pkxPurge(packId) {
  for (const list of [S.tasks, S.notes]) for (const r of list) if (r.pf) { for (const k of Object.keys(r.pf)) if (k.startsWith(packId + ':')) delete r.pf[k]; if (!Object.keys(r.pf).length) delete r.pf; }
}

/* ---------- the fields that are on show right now ---------- */
function pkxActive(kind) {
  const out = typeof cfActive === 'function' ? cfActive(kind) : []; // (the person's own custom fields come first: cfields.js)
  for (const r of S.packs || []) {
    if (!r.ext || r.state !== 'installed') continue;
    for (const x of r.ext) if (x.target === kind && pkCan(r.packId, kind, 'extend_fields').ok) out.push({ packId: r.packId, pack: r.name, x, slot: r.packId + ':' + x.key, s: { id: 'pkx', name: x.name, title: x.name, fields: x.fields, fgroups: x.fgroups || [] } });
  }
  return out;
}
// in the task panel and the note's details: one box per set, closed until it has something in it
function pkxDetail(kind, rec) {
  return pkxActive(kind).map(a => {
    const vals = (rec.pf && rec.pf[a.slot]) || {}, n = Object.keys(vals).length;
    return `<details class="pkx" data-pkx="${esc(a.slot)}" data-pkk="${kind}"${n ? ' open' : ''}><summary>${ic('sliders', 14)} <b>${esc(a.x.name)}</b>${n ? ` <span class="fcnt">${n}</span>` : ''}<small>${esc(a.pack)}</small></summary><div class="form one xs-form pkx-f">${xfuBodyHtml(a.s, vals)}</div></details>`;
  }).join('');
}
// up to two values on the line of a task (or on a card)
function pkxRow(kind, rec) {
  if (!rec || !rec.pf) return '';
  let h = '';
  for (const a of pkxActive(kind)) {
    const vals = rec.pf[a.slot]; if (!vals || !a.x.row) continue; const st = xfdAdvanced(a.s) ? xfdState(a.s, vals) : null;
    for (const k of a.x.row) { const f = a.s.fields.find(x => x.id === k); if (!f) continue; const t = xsShow(f, xfdShown(a.s, { vals }, f, st)); if (t) h += `<span class="pkx-c" title="${esc(f.name)} · ${esc(a.pack)}">${t}</span>`; }
  }
  return h;
}

/* ---------- typing in them ---------- */
const PKX_TOUCH = {}; let PKX_T = 0;
function pkxChanged(el, leaving) {
  const box = el.closest && el.closest('[data-pkx]'); if (!box) return false;
  const kind = box.dataset.pkk === 'notes' ? 'notes' : 'tasks', rec = kind === 'notes' ? noteById(U.noteSel) : getT(U.sel), a = pkxActive(kind).find(x => x.slot === box.dataset.pkx); if (!rec || !a) return true;
  if (el.dataset && el.dataset.xms) { const w = el.value.trim().toLowerCase(); for (const l of $$(`[data-xm="${el.dataset.xms}"] [data-o]`, box)) l.hidden = !!w && !l.dataset.o.includes(w); return true; } // (the option search of a "several choices" field)
  const fld = el.closest('[data-fld]'), touched = PKX_TOUCH[a.slot] || (PKX_TOUCH[a.slot] = new Set()); if (fld && leaving) touched.add(fld.dataset.fld);
  const vals = xfuReadVals(box, a.s), pf = { ...(rec.pf || {}) }; if (Object.keys(vals).length) pf[a.slot] = vals; else delete pf[a.slot];
  if (Object.keys(pf).length) rec.pf = pf; else delete rec.pf;
  if (kind === 'notes') rec.updated = Date.now();
  xfuRefresh(box, a.s, touched, false); save();
  clearTimeout(PKX_T); PKX_T = setTimeout(() => { if (kind === 'tasks') { renderMain(); renderSide(); } else if (typeof renderNoteList === 'function') renderNoteList(); }, 300); // (the lists catch up when the typing pauses)
  return true;
}
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  document.addEventListener('input', e => { if (e.target && e.target.closest && e.target.closest('[data-pkx]')) pkxChanged(e.target, false); });
  document.addEventListener('change', e => { if (e.target && e.target.closest && e.target.closest('[data-pkx]')) pkxChanged(e.target, true); });
  document.addEventListener('click', e => { // a star of a rating field
    const star = e.target && e.target.closest && e.target.closest('[data-pkx] [data-star]'); if (!star) return; const r = star.closest('[data-xr]'), n = +star.dataset.star; if (!r) return;
    r.dataset.v = n; $$('[data-star]', r).forEach(b => { const i = +b.dataset.star; if (i) { b.classList.toggle('on', i <= n); b.setAttribute('aria-checked', String(i === n)); } }); pkxChanged(star, true);
  });
}
