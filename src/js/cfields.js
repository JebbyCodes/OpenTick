/* OpenTick cfields (0.11): custom fields you add yourself, to tasks, notes and contacts.
   Settings → Tasks & input → Custom fields: a name, what it goes on, and a kind (text, long text, number, date, tick box, choice, several choices, rating, link).
   They are drawn by the same code as the extra fields a pack can add (packext.js: the box in the task panel and the note's details, up to two values on a task's line),
   so every kind behaves exactly like a field of a section, and nothing a pack does can reach them.
   Where things live:
     the definitions   S.settings.cf = { defs: [{ id, kind: 'tasks' | 'notes' | 'contacts', name, type, opts: [], row }] }   (synced as one preference, like the keywords)
     the values        on the record, rec.pf['own:fields'] = { <def id>: value }   (the same place and shape as a pack's, so they sync, merge, encrypt and back up with the record)
   Taking a field away only stops it showing: what was typed stays on the record and comes back if you make the field again with the same id (export/import keeps ids).
   cfDefs / cfSet are function declarations: the keywords (kwords.js) and migrate() reach them while core.js is still loading. */
// (cfNorm, cfKind and cfDefs run inside migrate() while core.js is still loading, when a const of this file does not exist yet: they use no constant, only these literals)
const CF_KINDS = [['tasks', 'Tasks'], ['notes', 'Notes'], ['contacts', 'Contacts']], CF_SLOT = 'own:fields', CF_MAX = 12, CF_TYPES = ['text', 'note', 'number', 'date', 'check', 'select', 'multiselect', 'rating', 'url']; // (12 a kind: a record keeps at most 24 values per set)
function cfKind(k) { k = String(k || ''); const m = { task: 'tasks', note: 'notes', contact: 'contacts' }; return m[k] || (k === 'tasks' || k === 'notes' || k === 'contacts' ? k : ''); }
function cfOpts(v) { return [...new Set((Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[\n,]+/) : []).map(x => String(x == null ? '' : x).trim().slice(0, 40)).filter(Boolean))].slice(0, 30); }
// the stored setting, made safe (called by migrate(), and on everything that arrives from another device)
function cfNorm(x) {
  const out = { defs: [] }, seen = {}, per = {}, types = ['text', 'note', 'number', 'date', 'check', 'select', 'multiselect', 'rating', 'url'], max = 12;
  for (const d of (x && Array.isArray(x.defs) ? x.defs : []).slice(0, 60)) {
    if (!d || typeof d !== 'object') continue; const id = typeof d.id === 'string' && /^[\w-]{1,24}$/.test(d.id) && d.id !== '__proto__' ? d.id : '', kind = cfKind(d.kind), type = types.includes(d.type) ? d.type : '', name = String(d.name == null ? '' : d.name).trim().slice(0, 40);
    if (!id || seen[id] || !kind || !type || !name || (per[kind] || 0) >= max) continue; seen[id] = 1; per[kind] = (per[kind] || 0) + 1;
    const o = { id, kind, name, type }; if (type === 'select' || type === 'multiselect') o.opts = cfOpts(d.opts); if (d.row && type !== 'note' && kind === 'tasks') o.row = true; if (d.hint) o.hint = String(d.hint).slice(0, 120);
    out.defs.push(o);
  }
  return out;
}
const cfAll = () => cfNorm(typeof S !== 'undefined' && S.settings ? S.settings.cf : null).defs;
function cfDefs(kind) { const k = cfKind(kind); return k ? cfAll().filter(d => d.kind === k) : []; }
// a definition as a field of a section (xfields.js draws and reads it)
const cfField = d => { const f = { id: d.id, name: d.name, type: d.type }; if (d.type === 'select' || d.type === 'multiselect') f.opts = (d.opts || []).slice(); if (d.hint) f.hint = d.hint; return f; };
function cfSection(kind) { const defs = cfDefs(kind); return defs.length ? xsNormalise({ id: 'pkx', name: 'Custom fields', title: 'Custom fields', fields: defs.map(cfField) }) : null; }
// what packext.js puts beside a pack's own sets (same shape as one of its entries)
function cfActive(kind) {
  const defs = cfDefs(kind), s = defs.length ? cfSection(kind) : null; if (!s || !s.fields.length) return [];
  const row = defs.filter(d => d.row && s.fields.some(f => f.id === d.id)).map(d => d.id).slice(0, 2);
  return [{ packId: 'own', pack: 'yours', x: { target: kind, key: 'fields', name: 'Custom fields', fields: s.fields, ...(row.length ? { row } : {}) }, slot: CF_SLOT, s }];
}
const cfVals = rec => (rec && rec.pf && rec.pf[CF_SLOT]) || {};
function cfGet(rec, id) { const v = cfVals(rec)[id]; return v === undefined ? null : v; }
// sets one value from anything the person (or a keyword) can write; false when it does not fit the kind of field (nothing changes then)
function cfSet(rec, id, val) {
  if (!rec || typeof rec !== 'object') return false; const d = cfAll().find(x => x.id === id || x.name.toLowerCase() === String(id).toLowerCase()); if (!d) return false;
  const f = cfField(d); let v = val;
  if (d.type === 'select') { const o = (d.opts || []).find(x => x.toLowerCase() === String(val).trim().toLowerCase()); v = o === undefined ? null : o; }
  else if (d.type === 'multiselect') { const want = (Array.isArray(val) ? val : String(val).split(/[,;]+/)).map(x => String(x).trim().toLowerCase()).filter(Boolean), have = (d.opts || []).filter(o => want.includes(o.toLowerCase())); v = have.length ? have : null; }
  else if (d.type === 'check') v = /^(1|true|yes|y|on|done|✓)$/i.test(String(val).trim()) ? true : /^(0|false|no|n|off)$/i.test(String(val).trim()) ? false : null;
  else if (d.type === 'number' || d.type === 'rating') { const n = typeof val === 'number' ? val : parseFloat(String(val).replace(',', '.')); v = isFinite(n) ? (d.type === 'rating' ? Math.max(0, Math.min(5, Math.round(n))) : n) : null; }
  else if (d.type === 'date') v = /^\d{4}-\d\d-\d\d$/.test(String(val).trim()) ? String(val).trim() : null;
  else { const t = String(val == null ? '' : val).trim(); v = t ? t.slice(0, d.type === 'note' ? 5000 : 500) : null; }
  if (v === null || v === undefined || v === '') return false;
  const pf = { ...(rec.pf || {}) }, set = { ...(pf[CF_SLOT] || {}) }; set[d.id] = v; pf[CF_SLOT] = set; rec.pf = pf; if (typeof rec.updated === 'number') rec.updated = Date.now(); return true;
}
function cfClear(rec, id) { if (!rec || !rec.pf || !rec.pf[CF_SLOT]) return; delete rec.pf[CF_SLOT][id]; if (!Object.keys(rec.pf[CF_SLOT]).length) delete rec.pf[CF_SLOT]; if (!Object.keys(rec.pf).length) delete rec.pf; }
// what to show where a record is read (a contact's profile, a task's list line in a plain view): "Name: value", only those with a value
function cfPairs(kind, rec) {
  const s = cfSection(kind); if (!s) return []; const vals = cfVals(rec);
  return s.fields.map(f => { if (vals[f.id] === undefined) return null; const t = xsShow(f, xfdShown(s, { vals }, f, null)); return t ? [f.name, t, f] : null; }).filter(Boolean);
}
const cfShowHtml = (kind, rec) => { const p = cfPairs(kind, rec); return p.length ? `<section class="pe-s cf-show"><h4>${ic('sliders', 15)} Custom fields</h4><div class="pe-ls">${p.map(([n, t]) => `<div class="pe-d"><span>${esc(n)}</span><b>${t}</b></div>`).join('')}</div></section>` : ''; };

/* ---------- the contact's form (its own box: the pack boxes write to the open task or note, never to this) ---------- */
function cfFormHtml(kind, pf) {
  const s = cfSection(kind); if (!s) return ''; const vals = (pf && pf[CF_SLOT]) || {};
  return `<details class="pkx cf-box" data-cfx="${kind}"${Object.keys(vals).length ? ' open' : ''}><summary>${ic('sliders', 14)} <b>Custom fields</b></summary><div class="form one xs-form pkx-f">${xfuBodyHtml(s, vals)}</div></details>`;
}
function cfFormRead(box, kind, pf) { // → the record's pf with this box's values in it
  const s = cfSection(kind), out = { ...(pf || {}) }; if (!s || !box) return pkxCleanPf(out) || undefined;
  const vals = xfuReadVals(box, s); if (Object.keys(vals).length) out[CF_SLOT] = vals; else delete out[CF_SLOT]; return pkxCleanPf(out) || undefined;
}

/* ---------- Settings → Tasks & input → Custom fields ---------- */
const CF_TYPE_NAMES = { text: 'Text', note: 'Long text', number: 'Number', date: 'Date', check: 'Tick box', select: 'Choice', multiselect: 'Several choices', rating: 'Rating', url: 'Link' };
function cfSave(mut) { const c = cfNorm(S.settings.cf); mut(c); S.settings.cf = cfNorm(c); save(); if (typeof renderMain === 'function') { try { renderMain(); renderSide(); renderDetail(); } catch (e) { /* (a screen that is not drawn yet) */ } } }
function cfEditHtml(d) {
  return `<div class="cf-ed" data-cfe="${esc(d.id)}"><div class="form">
<label>Name<input data-cfe-name value="${esc(d.name)}" maxlength="40" placeholder="e.g. Estimate, Client, Budget"></label>
<label>Goes on<select data-cfe-kind>${CF_KINDS.map(([k, n]) => `<option value="${k}"${d.kind === k ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
<label>Kind of field<select data-cfe-type>${CF_TYPES.map(t => `<option value="${t}"${d.type === t ? ' selected' : ''}>${CF_TYPE_NAMES[t]}</option>`).join('')}</select></label>
<label class="cf-optl"${d.type === 'select' || d.type === 'multiselect' ? '' : ' hidden'}>Choices<textarea data-cfe-opts rows="3" maxlength="1200" placeholder="One per line, or separated by commas">${esc((d.opts || []).join('\n'))}</textarea></label>
<label class="chkl cf-rowl"${d.kind === 'tasks' && d.type !== 'note' ? '' : ' hidden'}><input type="checkbox" data-cfe-row${d.row ? ' checked' : ''}> Show it on the task’s line in lists (at most two fields do)</label>
</div><div class="mrow"><button type="button" class="btn sm primary" data-cfe-save>Save field</button><button type="button" class="btn sm ghost" data-cfe-cancel>Cancel</button><span class="hint" id="cf-msg" role="status"></span></div></div>`;
}
function cfSettingsHtml() {
  const defs = cfAll(); let h = `<p class="hint">Add your own fields to tasks, notes and contacts: an estimate, a client, a budget, a link. They appear in the task panel, the note’s details and the contact form, and your quick add keywords can set them.</p>`;
  for (const [k, n] of CF_KINDS) {
    const list = defs.filter(d => d.kind === k);
    h += `<div class="cf-grp"><div class="mrow tight"><b>${n}</b><span class="sp"></span>${list.length < CF_MAX ? `<button type="button" class="btn sm" data-cfadd="${k}">${ic('plus', 13)} Add a field</button>` : '<span class="hint">Most fields a kind can have</span>'}</div>`
      + (list.length ? `<div class="cf-list">${list.map((d, i) => `<div class="cf-r"><span class="cf-n"><b>${esc(d.name)}</b><small>${CF_TYPE_NAMES[d.type]}${d.opts && d.opts.length ? ' · ' + esc(d.opts.slice(0, 3).join(', ')) + (d.opts.length > 3 ? '…' : '') : ''}${d.row ? ' · on the line' : ''}</small></span>`
        + `<button type="button" class="ib sm" data-cfmv="${esc(d.id)}" data-d="-1" aria-label="Move ${esc(d.name)} up"${i ? '' : ' disabled'}>${ic('up', 14)}</button><button type="button" class="ib sm" data-cfmv="${esc(d.id)}" data-d="1" aria-label="Move ${esc(d.name)} down"${i < list.length - 1 ? '' : ' disabled'}>${ic('down', 14)}</button>`
        + `<button type="button" class="ib sm" data-cfedit="${esc(d.id)}" aria-label="Edit ${esc(d.name)}">${ic('pencil', 14)}</button><button type="button" class="ib sm" data-cfdel="${esc(d.id)}" aria-label="Delete ${esc(d.name)}">${ic('trash', 14)}</button></div>`).join('')}</div>` : `<p class="hint">None yet.</p>`) + `</div>`;
  }
  return h + `<div id="cf-edit"></div>`;
}
function cfEditRead(box) {
  const g = a => box.querySelector(a), type = (g('[data-cfe-type]') || {}).value, kind = (g('[data-cfe-kind]') || {}).value;
  return { id: box.dataset.cfe, name: ((g('[data-cfe-name]') || {}).value || '').trim(), kind, type, opts: cfOpts((g('[data-cfe-opts]') || {}).value), row: !!((g('[data-cfe-row]') || {}).checked) };
}
function cfPanel() {
  setPanel({
    tab: 'input', id: 'cf', order: 45, title: 'Custom fields', html: cfSettingsHtml,
    onClick(e, m) {
      const b = sel => e.target.closest(sel), refresh = () => setPanelRefresh('cf');
      if (b('[data-cfadd]')) { $('#cf-edit', m).innerHTML = cfEditHtml({ id: 'cf-' + Math.random().toString(36).slice(2, 9), name: '', kind: b('[data-cfadd]').dataset.cfadd, type: 'text' }); const n = $('[data-cfe-name]', m); if (n) n.focus(); return true; }
      if (b('[data-cfedit]')) { const d = cfAll().find(x => x.id === b('[data-cfedit]').dataset.cfedit); if (d) { $('#cf-edit', m).innerHTML = cfEditHtml(d); $('[data-cfe-name]', m).focus(); } return true; }
      if (b('[data-cfe-cancel]')) { $('#cf-edit', m).innerHTML = ''; return true; }
      if (b('[data-cfmv]')) { const id = b('[data-cfmv]').dataset.cfmv, dir = +b('[data-cfmv]').dataset.d; cfSave(c => { const i = c.defs.findIndex(x => x.id === id); if (i < 0) return; const kind = c.defs[i].kind; let j = i + dir; while (j >= 0 && j < c.defs.length && c.defs[j].kind !== kind) j += dir; if (j < 0 || j >= c.defs.length) return; [c.defs[i], c.defs[j]] = [c.defs[j], c.defs[i]]; }); refresh(); return true; }
      if (b('[data-cfdel]')) {
        const id = b('[data-cfdel]').dataset.cfdel, was = cfAll().find(x => x.id === id); if (!was) return true;
        cfSave(c => { c.defs = c.defs.filter(x => x.id !== id); }); refresh();
        toast(`Removed the field “${was.name}”. What you filled in stays on your ${was.kind}.`, { label: 'Undo', fn: () => { cfSave(c => { c.defs.push(was); }); setPanelRefresh('cf'); } }); return true;
      }
      if (b('[data-cfe-save]')) {
        const d = cfEditRead($('[data-cfe]', m)), msg = $('#cf-msg', m);
        if (!d.name) { msg.textContent = 'Give the field a name.'; return true; }
        if ((d.type === 'select' || d.type === 'multiselect') && d.opts.length < 1) { msg.textContent = 'Add at least one choice.'; return true; }
        const same = cfAll().find(x => x.kind === d.kind && x.id !== d.id && x.name.toLowerCase() === d.name.toLowerCase()); if (same) { msg.textContent = `There is already a field called “${same.name}” on ${d.kind}.`; return true; }
        if (cfAll().filter(x => x.kind === d.kind && x.id !== d.id).length >= CF_MAX) { msg.textContent = `${CF_MAX} fields is the most a kind of record can have.`; return true; }
        const old = cfAll().find(x => x.id === d.id), moved = old && old.kind !== d.kind; // (moved to another kind: the values stay where they are, on the old kind of record, and are not shown)
        cfSave(c => { const i = c.defs.findIndex(x => x.id === d.id); if (i >= 0) c.defs[i] = d; else c.defs.push(d); }); refresh();
        if (moved) toast('Moved. What was filled in on the old kind of record stays there.'); return true;
      }
      return false;
    },
    onChange(e, m) {
      const t = e.target; if (!t.dataset) return false;
      if ('cfeType' in t.dataset || 'cfeKind' in t.dataset) { const box = t.closest('[data-cfe]'), type = box.querySelector('[data-cfe-type]').value, kind = box.querySelector('[data-cfe-kind]').value; box.querySelector('.cf-optl').hidden = !(type === 'select' || type === 'multiselect'); box.querySelector('.cf-rowl').hidden = !(kind === 'tasks' && type !== 'note'); return true; }
      return false;
    },
  });
}
SET_REG.push(cfPanel);
// the stars of a rating field in a contact's form (the boxes in the task panel and the note have their own handler in packext.js)
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  document.addEventListener('click', e => {
    const star = e.target && e.target.closest && e.target.closest('[data-cfx] [data-star]'); if (!star) return; const r = star.closest('[data-xr]'), n = +star.dataset.star; if (!r) return;
    r.dataset.v = n; $$('[data-star]', r).forEach(b => { const i = +b.dataset.star; if (i) { b.classList.toggle('on', i <= n); b.setAttribute('aria-checked', String(i === n)); } });
  });
}
