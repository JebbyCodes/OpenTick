/* OpenTick pack API (0.9.1): the ONLY way a pack's declared actions touch the rest of the app. A pack is data: it cannot run anything, so what it "does" is
   something OpenTick does FOR it when the person presses an action button on an entry, opens an entry's related panel, or a pack reminder comes due.
   This file defines (1) which targets and capabilities exist, with the plain sentence that is shown to the person for each; (2) the API, where every call
   starts with pkCan() (packperm.js), returns copies of data cut down to the granted fields (never a live record, never the whole record), and writes one
   audit event; (3) the declarative actions and the related panel a section can carry, and the code that runs them.
   There is no target for settings, credentials, keys, files or other packs' private state, so nothing here can reach them. What the API does not implement
   has no capability, and a manifest that asks for it is refused (packPermsClean).
   Records a pack made are recorded by the app (an audit event with op 'create'): that, never a claim in the pack, is what "pack-created" means. Links
   (entry.links = [{ t, id }]) live on the pack's own entries and are what "pack-linked" means.
   Function declarations are used for what core.js's migrate() reaches while the bundle loads; the rest may use consts. */

/* ---------- what is in a record, as far as the API is concerned ---------- */
const PKA_FIELDS = {
  tasks: { title: t => t.title, status: t => t.status, 'due-date': t => t.due || null, priority: t => t.priority || 0, tags: t => (t.tags || []).slice() },
  notes: { title: n => n.title, tags: n => (n.tags || []).slice(), updated: n => n.updated || 0 },
  habits: { title: h => h.name },
  projects: { title: p => p.name },
  contacts: { title: c => c.name }, // (the name only: never phone numbers, addresses or e-mail)
  countdowns: { title: c => c.name, date: c => c.date || null },
  pack: { title: e => e.title, done: e => !!e.done },
};
const PKA_DETAIL = { tasks: { notes: t => t.notes || '', subtasks: t => (t.subtasks || []).map(s => ({ title: s.title, done: !!s.done })) }, notes: { body: n => n.body || '' } };
const pkaFieldWords = (f, d = 'nothing') => { const l = (f || []).map(x => x.replace('-', ' ')); return l.length ? (l.length === 1 ? l[0] : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1]) : d; };
const pkaRecWords = s => (s && s.records === 'pack-linked' ? 'that this pack made or is linked to' : 'that this pack made');
const pkaCap = (kind, title, describe, x = {}) => ({ kind, title, describe, ...x }); // (one capability: what kind of thing it is, its title, the sentence the person reads, and its limits)

function pkaStd(noun, plural, o = {}) { // the capabilities that sections share, with the words of each (o.words names a field for a person; a custom section's fields have names of their own)
  const W = o.words || pkaFieldWords;
  return {
    discover_section: pkaCap('discover', `Find out that ${plural} exist`, () => `See that the ${plural} section exists and what it is called. Nothing inside it.`),
    discover_fields: pkaCap('discover', `See what a ${noun} is made of`, () => `See the names and kinds of the fields a ${noun} has (like “title” or “due date”). No ${noun} itself.`),
    list_records: pkaCap('read', `Count your ${plural}`, () => `Get the list of your ${plural} as a list of ids and nothing about what is in them.`),
    search_records: pkaCap('read', `Search ${plural}`, s => `Look for ${plural} by their ${W(s.fields)}. It gets back which ones match and their ${W(s.fields)}, nothing else.`, { fields: o.search, defFields: ['title'] }),
    view_record_summary: pkaCap('read', `See a few details of a ${noun}`, s => `Read ${W(s.fields)} of the ${plural} it finds or is linked to. Not the rest.`, { fields: o.summary, defFields: o.summaryDef }),
    ...(o.detail ? { view_record_details: pkaCap('read', `Read a ${noun} in full`, () => `Read everything in a ${noun}: ${o.detail}.`) } : {}),
    create_record: pkaCap('create', `Add ${plural}`, () => `Create new ${plural} for you. It cannot read or change the ones you already have.`),
    update_specific_fields: pkaCap('modify', `Change some fields of its ${plural}`, s => `Change only the ${W(s.fields)} of ${plural} ${pkaRecWords(s)}. Not your other ${plural}.`, { fields: o.update, defFields: o.updateDef, records: ['pack-created', 'pack-linked'] }),
    delete_own_records: pkaCap('delete', `Delete the ${plural} it made`, () => `Move ${plural} that this pack made to the trash. It cannot delete anything else, and never deletes for good.`, { records: ['pack-created'] }),
    link_records: pkaCap('link', `Link entries to ${plural}`, () => `Connect its own entries to ${plural} you choose or find. It does not get to read them unless you allow that separately.`),
    view_relationships: pkaCap('link', `See its links to ${plural}`, () => `See which ${plural} its own entries are linked to (just the links).`),
    unlink_own_records: pkaCap('link', `Remove its own links`, () => `Remove the links its entries have to ${plural}. The ${plural} are not touched.`),
    ...(o.complete ? {
      complete_record: pkaCap('modify', `Mark ${plural} done`, s => `Mark ${plural} ${pkaRecWords(s)} as done. Nothing else about them.`, { records: ['pack-created', 'pack-linked'] }),
      reopen_record: pkaCap('modify', `Reopen ${plural}`, s => `Mark ${plural} ${pkaRecWords(s)} as not done again.`, { records: ['pack-created', 'pack-linked'] }),
    } : {}),
  };
}
pkRegisterTarget({ id: 'tasks', name: 'Tasks', caps: pkaStd('task', 'tasks', { search: ['title', 'tags'], summary: ['title', 'status', 'due-date', 'priority', 'tags'], summaryDef: ['title', 'status', 'due-date'], detail: 'the notes and the checklist', update: ['title', 'due-date', 'priority', 'tags', 'notes'], updateDef: ['title', 'due-date'], complete: true }) });
pkRegisterTarget({ id: 'notes', name: 'Notes', caps: pkaStd('note', 'notes', { search: ['title', 'tags'], summary: ['title', 'tags', 'updated'], summaryDef: ['title', 'tags'], detail: 'the whole text', update: ['title', 'body', 'tags'], updateDef: ['title', 'body'] }) });
// the capabilities of a section that can be looked at and linked to but not written to (the person's own records stay theirs: nothing is created, changed or deleted)
function pkaLite(noun, plural, o = {}) {
  const std = pkaStd(noun, plural, { search: o.search || ['title'], summary: o.summary || ['title'], summaryDef: ['title'] }), keep = ['discover_section', 'discover_fields', 'list_records', 'search_records', 'view_record_summary', 'link_records', 'view_relationships', 'unlink_own_records'], out = {};
  for (const k of keep) out[k] = std[k]; return out;
}
pkRegisterTarget({ id: 'habits', name: 'Habits', caps: { ...pkaLite('habit', 'habits'),
  discover_section: pkaCap('discover', 'Find out that habits exist', () => 'See that the Habits section exists. Nothing inside it.'),
  list_records: pkaCap('read', 'List your habits', s => `Get your habits as a list of ids${(s.fields || []).length ? ' and their names' : ''}. Not their history.`, { fields: ['title'], defFields: ['title'] }),
  read_statistics: pkaCap('read', 'Read habit statistics', () => 'Read a habit’s current streak and how often it was done this period (numbers only, not which days).'),
} });
pkRegisterTarget({ id: 'projects', name: 'Projects', caps: { ...pkaLite('project', 'projects'),
  discover_section: pkaCap('discover', 'Find out that projects exist', () => 'See that the Projects section exists. Nothing inside it.'),
  list_records: pkaCap('read', 'List your projects', s => `Get your projects as a list of ids${(s.fields || []).length ? ' and their names' : ''}.`, { fields: ['title'], defFields: ['title'] }),
  search_records: pkaCap('read', 'Search projects', () => 'Look for projects by name and get back which ones match.', { fields: ['title'], defFields: ['title'] }),
} });
// (Contacts are NOT a target a pack can ask for: they are other people's personal data. A reference field can still point at a contact, because the person picks it: secref.js)
pkRegisterTarget({ id: 'countdowns', name: 'Countdowns', caps: pkaLite('countdown', 'countdowns', { summary: ['title', 'date'], search: ['title'] }) });
pkRegisterTarget({ id: 'pack:*', name: 'another pack', caps: { // the sections of one other installed pack: 'pack:<its id>'
  discover_section: pkaCap('discover', 'Find out that the other pack is installed', () => 'See that the other pack is installed and what it is called. Nothing inside it.'),
  list_records: pkaCap('read', 'List its entries', () => 'Get the entries of the other pack as a list of ids.'),
  search_records: pkaCap('read', 'Search its entries', () => 'Look for entries of the other pack by title and get back which ones match.', { fields: ['title'], defFields: ['title'] }),
  view_record_summary: pkaCap('read', 'See a few details of its entries', s => `Read ${pkaFieldWords(s.fields)} of the entries of the other pack.`, { fields: ['title', 'done'], defFields: ['title'] }),
} });

// a custom section or a section a pack made, as described by its adapter (secaccess.js): its fields have names of their own and are named by their stable ids
function pkaSecCaps(ad) {
  const fs = ad.fields(), name = k => { const f = fs.find(x => x.key === k); return f ? f.name : k.replace('-', ' '); }, words = (l, d = 'nothing') => { const n = (l || []).map(name); return n.length ? (n.length === 1 ? n[0] : n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1]) : d; };
  const plain = fs.filter(f => !f.detail).map(f => f.key), search = fs.filter(f => !f.detail && (f.key === 'title' || ['text', 'choice', 'choices', 'tags'].includes(f.type))).map(f => f.key), write = fs.filter(f => !f.ro && f.key !== 'done' || (f.key === 'done' && ad.section && ad.section.checkable)).map(f => f.key);
  const std = pkaStd('entry', 'entries', { words, search, summary: plain, summaryDef: ['title'], detail: 'every field and the notes', update: write, updateDef: ['title'], complete: !!(ad.section && ad.section.checkable) });
  std.delete_own_records = pkaCap('delete', 'Remove the entries it made', () => 'Remove entries that this pack made from this section. It cannot remove anything else. (You can undo it from the pack’s activity list.)', { records: ['pack-created'] });
  for (const c of Object.values(std)) c.fieldName = name; return std;
}
pkRegisterTarget({ id: 'slot:*', name: 'a section you choose', caps: (() => { // what a pack may ask for on a slot, before anybody has chosen the section (the choice narrows it: the section's own capabilities and fields apply)
  const std = pkaStd('entry', 'entries', { search: ['title'], summary: ['title', 'done'], summaryDef: ['title'], detail: 'every field and the notes', update: ['title', 'done', 'notes'], updateDef: ['title'], complete: true });
  std.delete_own_records = pkaCap('delete', 'Remove the entries it made', () => 'Remove entries that this pack made from the section you choose. It cannot remove anything else.', { records: ['pack-created'] }); return std; })() });

/* ---------- the API: one object per pack, every call asks pkCan first and leaves one audit event ---------- */
// `target` is what the pack's permission is about ('tasks', 'pack:<id>', or 'slot:<name>'); the section it MEANS right now is `real(target)` (a slot is the section the person chose).
// Data is reached through the section's adapter (secaccess.js), so every kind of section (built-in, custom, a pack's, one added later) goes through the same gate.
// The audit records the real section, so "a record this pack made" still holds after a slot is pointed somewhere else.
function pkApi(packId) {
  const real = target => saConcrete(packId, target) || '', tgt = target => real(target) || target, adp = target => saAdapter(real(target));
  const refuse = (op, target, cap, r, rec) => { pkAudit({ packId, op, target: tgt(target), rec, ok: false, cap: r.missing || pkpKey(target, cap), why: r.why }); return { ok: false, missing: r.missing, why: r.why }; };
  const gate = (op, target, cap, ctx, rec) => { const r = pkCan(packId, target, cap, ctx); return r.ok ? r : { fail: refuse(op, target, cap, r, rec) }; };
  const done = (op, target, cap, rec, extra = {}) => { pkAudit({ packId, op, target: tgt(target), rec, ok: true, cap: pkpKey(target, cap) }); return { ok: true, ...extra }; };
  const myEntry = id => { const e = S.centries.find(x => x.id === id), s = e && S.csections.find(x => x.id === e.sid); return e && s && s.packId === packId ? e : null; }; // (a pack can only link its own entries)
  const gone = (op, target, cap, id, why) => refuse(op, target, cap, { missing: pkpKey(target, cap), why }, id);
  const text = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, n), tagList = a => (Array.isArray(a) ? a : []).map(x => text(x, 40).toLowerCase().replace(/^#/, '')).filter(Boolean).slice(0, 12);
  const api = {
    discover(target) {
      const g = gate('discover', target, 'discover_section', {}, ''); if (g.fail) return g.fail; const t = pkpTarget(target), ad = adp(target);
      return done('discover', target, 'discover_section', '', { name: ad ? ad.name : t.name, exists: !!ad });
    },
    fields(target) {
      const g = gate('discover_fields', target, 'discover_fields', {}, ''); if (g.fail) return g.fail; const ad = adp(target);
      return done('discover_fields', target, 'discover_fields', '', { fields: ad ? ad.fields().map(f => ({ key: f.key, name: f.name, type: f.type })) : [] });
    },
    list(target, o = {}) {
      const g = gate('list', target, 'list_records', {}, ''); if (g.fail) return g.fail; const ad = adp(target);
      const lim = Math.max(1, Math.min(200, o.limit | 0 || 100)); return done('list', target, 'list_records', '', { records: ad ? ad.list().slice(0, lim).map(r => ({ id: r.id })) : [] });
    },
    search(target, query, o = {}) {
      const g = gate('search', target, 'search_records', {}, ''); if (g.fail) return g.fail; const ad = adp(target); if (!ad) return done('search', target, 'search_records', '', { records: [] });
      const fields = (g.scope.fields || ['title']), words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6), lim = Math.max(1, Math.min(20, o.limit | 0 || 10));
      const hay = r => fields.map(f => { const v = ad.get(r, f); return Array.isArray(v) ? v.join(' ') : v == null || typeof v === 'object' ? '' : String(v); }).join(' ').toLowerCase();
      const hits = words.length ? ad.list().filter(r => words.every(w => hay(r).includes(w))).slice(0, lim) : [];
      return done('search', target, 'search_records', '', { records: hits.map(r => saGet(ad, r, fields)) });
    },
    summary(target, id, fields) {
      const first = pkpCap(packId, pkpKey(target, 'view_record_summary')), want = fields && fields.length ? fields : (first && first.scope.fields) || ['title'];
      const g = gate('summary', target, 'view_record_summary', { fields: want, recordId: id }, id); if (g.fail) return g.fail;
      const ad = adp(target), r = ad && ad.find(id); if (!r) return done('summary', target, 'view_record_summary', id, { record: null });
      return done('summary', target, 'view_record_summary', id, { record: saGet(ad, r, want) });
    },
    details(target, id) {
      const g = gate('details', target, 'view_record_details', { recordId: id }, id); if (g.fail) return g.fail;
      const ad = adp(target), r = ad && ad.find(id); if (!r) return done('details', target, 'view_record_details', id, { record: null });
      return done('details', target, 'view_record_details', id, { record: saGet(ad, r, ad.fields().map(f => f.key)) });
    },
    stats(target, id) {
      const g = gate('stats', target, 'read_statistics', {}, id); if (g.fail) return g.fail; const h = real(target) === 'habits' ? saAdapter('habits').find(id) : null;
      return done('stats', target, 'read_statistics', id, { stats: h ? { streak: streak(h), doneThisPeriod: habitProgress(h).done, goal: habitProgress(h).n, per: habitProgress(h).per } : null });
    },
    create(target, data = {}) {
      const g = gate('create', target, 'create_record', {}, ''); if (g.fail) return g.fail; const d = data && typeof data === 'object' ? data : {}, now = Date.now(), rt = real(target), ad = adp(target), bad = why => gone('create', target, 'create_record', '', why);
      let rec;
      if (rt === 'tasks') {
        const title = text(d.title, 200); if (!title) return bad('A task needs a title.');
        rec = newTask({ title, notes: text(d.notes, 5000), due: /^\d{4}-\d\d-\d\d$/.test(d.due || d['due-date'] || '') ? (d.due || d['due-date']) : null, priority: [0, 1, 2, 3].includes(+d.priority) ? +d.priority : 0, tags: tagList(d.tags) }); S.tasks.push(rec);
      } else if (rt === 'notes') {
        const title = text(d.title, 200); if (!title && !text(d.body, 5)) return bad('A note needs a title or some text.');
        rec = newNote({ title, body: text(d.body, 20000), tags: tagList(d.tags) }); S.notes.push(rec);
      } else if (ad && ad.make && /^sec:/.test(rt)) { // an entry of a custom section: its fields are named 'f:<field id>'; what does not fit its field is left out
        if (!text(d.title, 200)) return bad('An entry needs a title.'); const ok = new Set(ad.fields().filter(f => !f.ro).map(f => f.key)), clean = {}; for (const k of Object.keys(d).slice(0, 40)) if (ok.has(k)) clean[k] = d[k];
        rec = ad.make(clean); void now;
      } else return bad('OpenTick cannot create that.');
      return done('create', target, 'create_record', rec.id, { id: rec.id });
    },
    update(target, id, data = {}) {
      const keys = Object.keys(data || {}), g = gate('update', target, 'update_specific_fields', { fields: keys, recordId: id }, id); if (g.fail) return g.fail;
      const ad = adp(target), r = ad && ad.find(id), rt = real(target), no = why => gone('update', target, 'update_specific_fields', id, why); if (!r) return no('That record is gone.');
      if (/^sec:/.test(rt) && ad.set) {
        const ok = new Set(ad.fields().filter(f => !f.ro).map(f => f.key)), nope = keys.filter(k => !ok.has(k)); if (nope.length) return no('These cannot be changed: ' + nope.slice(0, 4).join(', ') + '.');
        for (const k of keys) ad.set(r, k, data[k]); save(); return done('update', target, 'update_specific_fields', id);
      }
      const tx = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
      for (const k of keys) {
        if (rt === 'tasks') { if (k === 'title') r.title = tx(data[k], 200) || r.title; else if (k === 'notes') r.notes = tx(data[k], 5000); else if (k === 'due-date') r.due = /^\d{4}-\d\d-\d\d$/.test(data[k] || '') ? data[k] : null; else if (k === 'priority') r.priority = [0, 1, 2, 3].includes(+data[k]) ? +data[k] : r.priority; else if (k === 'tags') r.tags = (Array.isArray(data[k]) ? data[k] : []).map(x => tx(x, 40).toLowerCase()).filter(Boolean).slice(0, 12); }
        else if (rt === 'notes') { if (k === 'title') r.title = tx(data[k], 200); else if (k === 'body') r.body = tx(data[k], 20000); else if (k === 'tags') r.tags = (Array.isArray(data[k]) ? data[k] : []).map(x => tx(x, 40).toLowerCase()).filter(Boolean).slice(0, 12); r.updated = Date.now(); }
      }
      save(); return done('update', target, 'update_specific_fields', id);
    },
    complete(target, id) {
      const g = gate('complete', target, 'complete_record', { recordId: id }, id); if (g.fail) return g.fail; const rt = real(target), ad = adp(target), t = ad && ad.find(id);
      if (!t) return gone('complete', target, 'complete_record', id, 'That record is gone.');
      if (rt === 'tasks') { if (t.status === 'open') toggleDone(t); } else if (/^sec:/.test(rt) && ad.set) ad.set(t, 'done', true); else return gone('complete', target, 'complete_record', id, 'That cannot be marked done.');
      save(); return done('complete', target, 'complete_record', id);
    },
    reopen(target, id) {
      const g = gate('reopen', target, 'reopen_record', { recordId: id }, id); if (g.fail) return g.fail; const rt = real(target), ad = adp(target), t = ad && ad.find(id);
      if (!t) return gone('reopen', target, 'reopen_record', id, 'That record is gone.');
      if (rt === 'tasks') { if (t.status === 'done') toggleDone(t); } else if (/^sec:/.test(rt) && ad.set) ad.set(t, 'done', false); else return gone('reopen', target, 'reopen_record', id, 'That cannot be reopened.');
      save(); return done('reopen', target, 'reopen_record', id);
    },
    remove(target, id) { // to the trash (tasks) or away (notes, entries); only what this pack made
      const g = gate('delete', target, 'delete_own_records', { recordId: id }, id); if (g.fail) return g.fail; const rt = real(target), ad = adp(target);
      if (rt === 'tasks') { const t = ad.find(id); if (t) { t.deleted = Date.now(); save(); } } else if (rt === 'notes') { S.notes = S.notes.filter(n => n.id !== id); save(); }
      else if (/^sec:/.test(rt) && ad && ad.remove) { const e = ad.find(id); if (e) { ad.remove(e); save(); } }
      return done('delete', target, 'delete_own_records', id);
    },
    link(entryId, target, id) {
      const g = gate('link', target, 'link_records', {}, id); if (g.fail) return g.fail; const e = myEntry(entryId), rt = real(target), ad = adp(target);
      if (!e) return gone('link', target, 'link_records', id, 'A pack can only link its own entries.');
      if (!saRefParse(saRefMake(rt, id)) || !ad || !ad.find(id)) return gone('link', target, 'link_records', id, ad && !saRefParse(saRefMake(rt, id)) ? 'That kind of section cannot be linked to.' : 'That record is gone.');
      e.links = e.links || []; if (!e.links.some(l => l.t === rt && l.id === id) && e.links.length < 20) e.links.push({ t: rt, id }); save(); return done('link', target, 'link_records', id);
    },
    unlink(entryId, target, id) {
      const g = gate('unlink', target, 'unlink_own_records', {}, id); if (g.fail) return g.fail; const e = myEntry(entryId), rt = real(target); if (!e) return gone('unlink', target, 'unlink_own_records', id, 'A pack can only change its own entries.');
      e.links = (e.links || []).filter(l => !(l.t === rt && l.id === id)); save(); return done('unlink', target, 'unlink_own_records', id);
    },
    links(entryId, target) {
      const g = gate('links', target, 'view_relationships', { relationship: 'linked' }, ''); if (g.fail) return g.fail; const e = myEntry(entryId), rt = real(target), ad = adp(target); if (!e || !ad) return done('links', target, 'view_relationships', '', { ids: [] });
      return done('links', target, 'view_relationships', '', { ids: (e.links || []).filter(l => l.t === rt && ad.find(l.id)).map(l => l.id) });
    },
  };
  if (typeof pkrMethods === 'function') Object.assign(api, pkrMethods(packId, { gate, refuse, done })); // reminders (packrem.js)
  return api;
}
// who linked a record: the pack's own entries say so
const pkpLinked = (packId, target, id) => { const ids = new Set(S.csections.filter(s => s.packId === packId).map(s => s.id)); return S.centries.some(e => ids.has(e.sid) && (e.links || []).some(l => l.t === target && l.id === id)); };
// undo: only what the app can put back without guessing. A record a pack created is moved away again (tasks to the trash); the event is marked, once, on every device
function pkpUndo(eventId) {
  const ev = S.pkact.find(e => e.id === eventId); if (!ev || ev.undone || !ev.ok || ev.op !== 'create') return { ok: false, why: 'That cannot be undone.' };
  if (ev.target === 'tasks') { const t = S.tasks.find(x => x.id === ev.rec); if (t && !t.deleted) t.deleted = Date.now(); } else if (ev.target === 'notes') S.notes = S.notes.filter(n => n.id !== ev.rec); else if (/^sec:/.test(ev.target)) S.centries = S.centries.filter(x => x.id !== ev.rec); else return { ok: false, why: 'That cannot be undone.' };
  ev.undone = true; pkAudit({ packId: ev.packId, op: 'undo', target: ev.target, rec: ev.rec, ok: true, cap: ev.cap, undoOf: ev.id }); save(); return { ok: true };
}

/* ---------- declarative actions and the related panel (what a section may carry) ---------- */
function pkaOps() { // op -> what it needs; `link`: the action may also link what it made; `maps`: which of its fields can be filled from the entry
  return {
    create_task: { target: 'tasks', caps: ['create_record'], link: true, maps: ['title', 'due', 'notes', 'priority', 'tags'], name: 'Create a task' },
    create_note: { target: 'notes', caps: ['create_record'], link: true, maps: ['title', 'body', 'tags'], name: 'Create a note' },
    link_task: { target: 'tasks', caps: ['search_records', 'link_records', 'view_record_summary'], maps: [], name: 'Link a task' },
    link_note: { target: 'notes', caps: ['search_records', 'link_records', 'view_record_summary'], maps: [], name: 'Link a note' },
    complete_linked: { target: 'tasks', caps: ['view_relationships', 'complete_record'], maps: [], name: 'Mark linked tasks done' },
    reopen_linked: { target: 'tasks', caps: ['view_relationships', 'reopen_record'], maps: [], name: 'Reopen linked tasks' },
    link_record: { target: '', dynamic: true, caps: ['search_records', 'link_records', 'view_record_summary'], maps: [], name: 'Link a record' }, // 0.10.1: to any section the pack has a slot for (or a built-in one)
  };
}
function pkaKeepActions(list) {
  const ops = pkaOps(), seen = {}, out = [];
  for (const a of (Array.isArray(list) ? list : []).slice(0, 8)) {
    if (!a || typeof a !== 'object' || !ops[a.op]) continue; const id = /^[\w-]{1,24}$/.test(a.id || '') ? a.id : ''; if (!id || seen[id]) continue;
    const tg = ops[a.op].dynamic ? (typeof a.target === 'string' && saTargetOk(a.target) ? a.target : '') : ''; if (ops[a.op].dynamic && !tg) continue; seen[id] = 1;
    const map = {}; for (const k of ops[a.op].maps) if (a.map && typeof a.map[k] === 'string') map[k] = a.map[k].slice(0, 300);
    out.push({ id, name: String(a.name || '').trim().slice(0, 40) || ops[a.op].name, icon: typeof a.icon === 'string' ? a.icon.slice(0, 16) : '', op: a.op, ...(tg ? { target: tg } : {}), map, link: ops[a.op].link ? a.link === true : false });
  }
  return out;
}
function pkaKeepRelated(list) {
  const seen = {}, out = [];
  for (const r of (Array.isArray(list) ? list : []).slice(0, 4)) {
    if (!r || typeof r !== 'object' || typeof r.target !== 'string' || !saTargetOk(r.target) || seen[r.target]) continue; seen[r.target] = 1; // a built-in section, or a slot of the pack (the section is the person's choice)
    const ok = r.target === 'tasks' ? ['title', 'status', 'due-date', 'priority', 'tags'] : r.target === 'notes' ? ['title', 'tags', 'updated'] : r.target === 'countdowns' ? ['title', 'date'] : ['title'], f = (Array.isArray(r.fields) ? r.fields : []).filter(x => ok.includes(x));
    out.push({ target: r.target, fields: [...new Set(f.length ? f : ['title'])].sort(), title: String(r.title || '').trim().slice(0, 40) });
  }
  return out;
}
// the permissions an action needs: [[target, cap], …]
const pkaNeeds = a => { const o = pkaOps()[a.op], t = o && (o.dynamic ? a.target : o.target); return o && t ? o.caps.map(c => [t, c]).concat(a.link && o.link ? [[t, 'link_records']] : []) : []; };
const pkaRelNeeds = r => [[r.target, 'view_relationships'], [r.target, 'view_record_summary']];
// packClean hooks: the actions / related of a raw section, checked against what OpenTick can do AND against what the pack asks permission for (an action whose
// permissions are not in the manifest could never run, so it is reported and left out instead of failing later)
function packActionsClean(raw, section, warn, perms) {
  if (raw == null) return []; if (!Array.isArray(raw)) { warn.push(`“${section.name}” has actions in a form OpenTick does not understand, so they were left out.`); return []; }
  const ops = pkaOps(), keep = pkaKeepActions(raw), asked = new Set(perms ? perms.sections.flatMap(s => s.capabilities.map(c => pkpKey(s.id, c.id))) : []);
  raw.forEach(a => { if (a && typeof a === 'object' && !ops[a.op]) warn.push(`The action “${pkS(a.name || a.id, 40) || '?'}” of “${section.name}” does something OpenTick cannot do, so it was left out.`); });
  return keep.filter(a => { const miss = pkaNeeds(a).map(([t, c]) => pkpKey(t, c)).filter(k => !asked.has(k)); if (miss.length) warn.push(`The action “${a.name}” of “${section.name}” needs permissions the pack does not ask for (${miss.join(', ')}), so it was left out.`); return !miss.length; });
}
function packRelatedClean(raw, section, warn, perms) {
  if (raw == null) return []; if (!Array.isArray(raw)) { warn.push(`“${section.name}” has a related panel in a form OpenTick does not understand, so it was left out.`); return []; }
  const asked = new Set(perms ? perms.sections.flatMap(s => s.capabilities.map(c => pkpKey(s.id, c.id))) : []);
  return pkaKeepRelated(raw).filter(r => { const miss = pkaRelNeeds(r).map(([t, c]) => pkpKey(t, c)).filter(k => !asked.has(k)); if (miss.length) warn.push(`The related panel for ${r.target} in “${section.name}” needs permissions the pack does not ask for (${miss.join(', ')}), so it was left out.`); return !miss.length; });
}
// the manifest a set of sections needs for its own actions and panels (used when sections are exported as a pack)
function pkaPermsFor(sections) {
  const by = {};
  for (const sec of sections) {
    for (const a of sec.actions || []) for (const [t, c] of pkaNeeds(a)) (by[t] = by[t] || {})[c] = by[t][c] || pkpDefaultScope(t, c);
    if ((sec.reminders || []).length) (by.reminders = by.reminders || {}).create_reminder = by.reminders.create_reminder || pkpDefaultScope('reminders', 'create_reminder');
    for (const r of sec.related || []) for (const [t, c] of pkaRelNeeds(r)) { const sc = (by[r.target] = by[r.target] || {})[c] = by[r.target][c] || pkpDefaultScope(t, c); if (c === 'view_record_summary') sc.fields = pkpSort([...(sc.fields || []), ...r.fields]); }
  }
  const ids = Object.keys(by); if (!ids.length) return null;
  return { sections: ids.map(t => ({ id: t, reason: 'Used by the actions and panels of these sections.', capabilities: Object.keys(by[t]).map(c => ({ id: c, scope: by[t][c], required: false })) })) };
}
// {fieldKey} in a map → the entry's value (the pack's keys were turned into the section's field ids when it was installed)
const pkaFill = (tpl, sec, e) => String(tpl || '').replace(/\{([\w-]{1,24})\}/g, (m, k) => { if (k === 'title') return e.title || ''; const f = sec.fields.find(x => x.id === k); if (!f) return ''; return xfdFill(sec, e, f); }).trim();
function pkaRun(sec, e, action) {
  const packId = sec.packId, api = pkApi(packId), need = pkaNeeds(action), miss = need.map(([t, c]) => pkCan(packId, t, c)).filter(r => !r.ok);
  if (miss.length) { for (const m of miss) pkAudit({ packId, op: action.op, target: sec.id, rec: e.id, ok: false, cap: m.missing, why: m.why }); return { ok: false, missing: miss.map(m => m.missing), why: miss[0].why }; }
  const o = pkaOps()[action.op], map = k => pkaFill(action.map[k], sec, e);
  if (action.op === 'create_task' || action.op === 'create_note') {
    const data = action.op === 'create_task' ? { title: map('title') || e.title, due: map('due'), notes: map('notes'), priority: +map('priority') || 0, tags: map('tags').split(/[\s,]+/).filter(Boolean) } : { title: map('title') || e.title, body: map('body'), tags: map('tags').split(/[\s,]+/).filter(Boolean) };
    const r = api.create(o.target, data); if (!r.ok) return r; if (action.link) { const l = api.link(e.id, o.target, r.id); if (!l.ok) return { ...l, created: r.id }; } save(); return { ok: true, made: r.id };
  }
  if (action.op === 'complete_linked' || action.op === 'reopen_linked') {
    const ids = api.links(e.id, o.target); if (!ids.ok) return ids; let n = 0, fail = null;
    for (const id of ids.ids) { const r = action.op === 'complete_linked' ? api.complete(o.target, id) : api.reopen(o.target, id); if (r.ok) n++; else fail = fail || r; }
    return { ok: n > 0 || !fail, changed: n, why: fail ? fail.why : '', missing: fail ? [fail.missing] : [] };
  }
  return { ok: false, why: 'That action needs you to choose something first.' }; // link_*: the picker (packpermui.js) searches, shows titles, and links the one chosen
}
