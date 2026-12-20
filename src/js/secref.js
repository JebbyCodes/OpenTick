/* OpenTick reference fields (0.10.1): a field of a custom section (or of a section a pack made) that POINTS AT a record of another section: a task, a note, an
   entry of another section, a habit, a project, a contact, a countdown, or an entry of the same section ("Related to").
   • It stores only the reference ('<section target>/<record id>', secaccess.js): no copy of the title. The title is looked up each time it is shown, so a rename shows
     everywhere at once, and a record that has been deleted shows as "Deleted item" instead of silently vanishing or pretending to exist.
   • Choosing is a search in the entry editor (by title, or the short text fields of the target), for one record or several. The section it searches is the field's
     own choice; a pack can leave it as a SLOT, a section you choose for that pack (Settings → Sections and packs). A slot nobody has bound says so, and the field
     keeps what it holds.
   • This is OpenTick showing YOUR records to YOU. It hands nothing to a pack: what a pack may read or change through the API is the permissions list (packperm.js),
     which does not depend on this field.
   Everything is text and plain elements; titles are always escaped. */
let SREF_CUR = null; // the section whose entry editor is being drawn (xfuControl does not know it)
const srefWord = x => (x.state === 'missing' ? 'Deleted item' : x.state === 'nosection' ? 'Missing section' : x.state === 'hidden' ? 'In a switched-off section' : 'Unknown');
const srefTitle = x => (x.state === 'ok' ? `${x.name}: ${x.label}` : x.state === 'missing' ? 'This record was deleted. Remove the reference, or choose another.' : x.state === 'nosection' ? 'The section this pointed at was deleted.' : x.state === 'hidden' ? 'The pack this section belongs to is switched off.' : 'Not a record reference.');
// the chips for a list of references. live: clickable (opens the record); edit: with a remove button (the entry editor)
function srefChips(list, live, edit) {
  return saRefList(list).map(r => {
    const x = saResolve(r), name = x.state === 'ok' ? esc(x.label) : esc(srefWord(x)), cls = x.state === 'ok' ? 'xs-chip sref' : 'xs-chip sref sref-gone';
    const body = x.state === 'ok' && live ? `<button type="button" class="sref-b" ${edit ? `data-srefgo="${esc(r)}"` : `data-act="srefopen" data-ref="${esc(r)}"`} title="${esc(srefTitle(x))}">${name}</button>` : `<span class="sref-t" title="${esc(srefTitle(x))}">${name}</span>`;
    return `<span class="${cls}">${body}${edit ? `<button type="button" class="sref-x" data-xrefdel="${esc(r)}" aria-label="Remove ${name}">${ic('x', 11)}</button>` : ''}</span>`;
  }).join(' ');
}
// what xsShow draws for a reference field. `live` only where the chip is NOT inside a button (cards, tables): a button inside a button is not valid
const srefShow = (v, live) => srefChips(v, live, false);

/* ---------- opening what a reference points at ---------- */
function srefOpen(ref) {
  const x = saResolve(ref); if (x.state !== 'ok') { toast(srefTitle(x)); return; }
  if ($('#modal.on')) closeModal();
  const ad = saAdapter(x.target), rec = ad && ad.find(x.id); if (!rec) { toast('That record was deleted'); return; }
  if (x.target === 'tasks') return openTaskById(x.id);
  if (x.target === 'notes') return openNoteById(x.id);
  if (x.target === 'habits') { U.page = 'habits'; U.sel = null; render(); return openHabit(rec); }
  if (x.target === 'projects') { U.page = 'home'; U.sel = null; render(); return openProjectForm(rec); }
  if (x.target === 'contacts') { U.page = 'contacts'; U.sel = null; render(); return ctEditForm(rec); }
  if (x.target === 'countdowns') { U.page = 'calendar'; U.sel = null; render(); return cdForm(rec); }
  const s = /^sec:/.test(x.target) ? xsById(x.target.slice(4)) : null; if (!s) return;
  U.page = s.id; U.sel = null; render(); xsEditEntry(s, rec);
}

/* ---------- in the entry editor ---------- */
function srefControl(f, v, a, lab) {
  const s = SREF_CUR, why = s ? saFieldWhy(s, f) : '', list = saRefList(v), multi = !!(f.ref && f.ref.multi), t = s ? saFieldTarget(s, f) : '', ad = t && saAdapter(t), tn = ad ? ad.name : '';
  return `<div class="lbl xs-rf" data-xref="${f.id}" data-multi="${multi ? 1 : 0}" data-v="${esc(JSON.stringify(list))}"${a}><span>${lab}</span><div class="xs-rl" data-xrefl>${srefChips(list, true, true)}</div>`
    + (why ? `<small class="hint">${esc(why)}</small>`
      : `<div class="xs-rp"><button type="button" class="btn sm" data-xrefopen="${f.id}" aria-expanded="false">${ic('plus', 13)} ${multi || !list.length ? 'Add' : 'Change'}${tn ? ' from ' + esc(tn) : ''}</button></div>`
        + `<div class="xs-rq" data-xrefq hidden><input type="search" data-xrefs="${f.id}" placeholder="Search ${esc(tn)}" aria-label="Search ${esc(tn)}" autocomplete="off"><div class="xs-rr" data-xrefr></div></div>`) + '</div>';
}
const srefVals = w => { try { const l = JSON.parse(w.dataset.v || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; } };
function srefRun(w, s) { // the results under the search box
  const f = s.fields.find(x => x.id === w.dataset.xref), t = f && saFieldTarget(s, f), box = $('[data-xrefr]', w), q = $('[data-xrefs]', w); if (!box || !t) return;
  const have = new Set(srefVals(w)), r = saSearch(t, q ? q.value : '', { limit: 12 }).filter(x => !have.has(x.ref));
  box.innerHTML = r.length ? r.map(x => `<button type="button" class="pkp-pick" data-xrefadd="${esc(x.ref)}">${esc(x.label)}</button>`).join('') : `<p class="hint">${q && q.value.trim() ? 'No match.' : have.size ? 'Nothing else to add.' : 'Nothing here yet.'}</p>`;
}
function srefSet(w, ref, add) {
  const multi = w.dataset.multi === '1'; let l = srefVals(w);
  if (add) l = multi ? [...l.filter(x => x !== ref), ref].slice(0, 30) : [ref]; else l = l.filter(x => x !== ref);
  w.dataset.v = JSON.stringify(l); const box = $('[data-xrefl]', w); if (box) box.innerHTML = srefChips(l, true, true);
  const q = $('[data-xrefq]', w); if (q && (!multi || !add)) q.hidden = true; const b = $('[data-xrefopen]', w); if (b) b.setAttribute('aria-expanded', String(!!(q && !q.hidden)));
  w.dispatchEvent(new Event('change', { bubbles: true })); // (the editor marks the field as visited and checks its rules)
}
// the entry editor calls this once, after it is drawn (xfuInit)
function srefInit(m, s, form) {
  form.addEventListener('click', e => {
    const go = e.target.closest && e.target.closest('[data-srefgo]'); if (go) { e.preventDefault(); srefOpen(go.dataset.srefgo); return; }
    const w = e.target.closest && e.target.closest('[data-xref]'); if (!w) return;
    const open = e.target.closest('[data-xrefopen]'); if (open) { const q = $('[data-xrefq]', w); q.hidden = !q.hidden; open.setAttribute('aria-expanded', String(!q.hidden)); if (!q.hidden) { srefRun(w, s); const i = $('input', q); if (i && i.focus) i.focus(); } return; }
    const add = e.target.closest('[data-xrefadd]'); if (add) { srefSet(w, add.dataset.xrefadd, true); srefRun(w, s); return; }
    const del = e.target.closest('[data-xrefdel]'); if (del) { srefSet(w, del.dataset.xrefdel, false); }
  });
  form.addEventListener('input', e => { const i = e.target.matches && e.target.matches('[data-xrefs]') ? e.target : null; if (i) { const w = i.closest('[data-xref]'); if (w) srefRun(w, s); } });
}

/* ---------- in the section editor: what a reference field points at ---------- */
// a short row under a reference field (always visible: without a target it would be an empty box)
function srefFieldRow(st, f) {
  const own = 'sec:' + st.id, cur = f.ref && f.ref.to === own ? 'self' : (f.ref && f.ref.to) || '';
  const slots = st.packId ? saSlotsOf(st.packId).map(x => ['slot:' + x.id, `A section you choose for this pack: ${x.name}`]) : [];
  const list = [['', 'Choose a section…'], ['self', 'This section (entries of the same kind)'], ...saTargets().filter(t => t.target !== own && !['focus', 'calendar', 'stats', 'history', 'settings', 'files'].includes(t.target)).map(t => [t.target, t.name + (t.kind === 'pack' ? ' (from a pack)' : '')]), ...slots];
  if (cur && !list.some(x => x[0] === cur)) list.push([cur, cur.startsWith('sec:') ? 'A section that no longer exists' : cur]);
  return `<div class="xfe-ref"><label class="xfe-r"><span>Points at</span><select data-fd="refto" aria-label="Section ${esc(f.name || 'this field')} points at">${opts(list, cur)}</select></label><label class="chkl"><input type="checkbox" data-fd="refmulti"${f.ref && f.ref.multi ? ' checked' : ''}> Can point at several records</label></div>`;
}
function srefReadField(r, f) {
  const sel = $('[data-fd="refto"]', r); if (!sel) return;
  const multi = $('[data-fd="refmulti"]', r); f.ref = { to: sel.value, multi: !!(multi && multi.checked) };
}
// how many references (anywhere) point into one section or at one record: a warning before it is deleted
function srefIncoming(target, id) {
  let n = 0; const pre = id ? target + '/' + id : target + '/';
  for (const s of S.csections) { const rf = s.fields.filter(f => f.type === 'reference'); if (!rf.length) continue; for (const e of S.centries) if (e.sid === s.id) for (const f of rf) n += saRefList(e.vals[f.id]).filter(r => (id ? r === pre : r.startsWith(pre))).length; }
  return n;
}
