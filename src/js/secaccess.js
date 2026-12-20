/* OpenTick section access (0.10.1): ONE way to look at "a section and its records", whatever kind of section it is.
   Until now a pack that wanted to reach the person's tasks or notes went through two hard-wired tables (packapi.js), and a custom section, a section another
   pack made or a section that arrives later had no way in at all. Here every section is an ADAPTER:
       { target, name, icon, kind 'native' | 'custom' | 'pack', page, packId?, hidden?,
         fields()  -> [{ key, name, type, detail? }]       what a record is made of, as the permission screens and the API name it
         list()    -> [record]   find(id) -> record | null   label(rec) -> the text a person sees for it   get(rec, key) -> a copy of one value
         make?(data) / set?(rec, key, value) / remove?(rec)   only where OpenTick really implements writing }
   and it is reached by a STABLE TARGET, never by a name:
       'tasks' 'notes' 'habits' 'projects' 'contacts' 'countdowns'   the built-in sections (the ids packs have always used)
       'classes' 'lessons' 'periods' 'timezones' 'templates' 'lists' 'slots'   the rest of the built-in sections (0.10.2; secnative.js)
       'focus' 'calendar' 'stats' 'history' 'boards' 'daysoff' 'files' 'tags' 'settings'   the sections added for pack format 6 (0.11.0; secmore.js)
       'sec:<section id>'                                             a custom section or a section a pack made (the id never changes when it is renamed)
       'pack:<pack id>'                                               every section of one installed pack (the 0.9.1 form: title and done only, read only)
       'slot:<name>'                                                  a place a PACK declares ("the section where you keep your books"): the person decides, when
                                                                     installing or later, which section it means (the binding is kept on the pack's record)
   Nothing here is a permission. A pack still has to ask for each capability and the person has to allow it (packperm.js); the adapters only answer
   "what is there" for the code that has already passed that gate, and for the person's own screens (the reference picker, secref.js).
   Never reachable through any adapter: settings, keys, credentials, sync or backup state, the vault, other devices' data (there is no adapter for them).
   A record reference (the value of a "reference" field) is the text '<target>/<record id>': it carries its own section, holds no copy of the record
   (the title is looked up each time it is shown), and still points at the right record after either side is renamed or moved.
   The first functions are declarations on purpose: migrate() reaches them (through xsNormalise) while core.js is still loading. */
// (a literal list: migrate() reaches this while core.js is still loading. 0.10.2 added classes, lessons, periods, timezones, templates, lists and slots: secnative.js)
function saNativeIds() { return ['tasks', 'notes', 'habits', 'projects', 'contacts', 'countdowns', 'classes', 'lessons', 'periods', 'timezones', 'templates', 'lists', 'slots', 'focus', 'calendar', 'stats', 'history', 'boards', 'daysoff', 'files', 'tags', 'settings', 'drawings']; }
function saTargetOk(t, withSelf) { t = String(t == null ? '' : t); return saNativeIds().includes(t) || /^sec:[a-z0-9-]{1,44}$/.test(t) || /^slot:[a-z0-9-]{1,24}$/.test(t) || !!(withSelf && t === 'self'); }
function saRefMake(target, id) { return target + '/' + id; }
function saRefParse(v) { const m = /^(tasks|notes|habits|projects|contacts|countdowns|classes|lessons|periods|timezones|templates|lists|slots|focus|calendar|stats|history|boards|daysoff|files|tags|settings|drawings|sec:[a-z0-9-]{1,44})\/([\w-]{1,60})$/.exec(typeof v === 'string' ? v : ''); return m ? { target: m[1], id: m[2] } : null; }
// the choice of a "reference" field: which section it points at ('self' = the section it is in; a slot = the section the person chose for the pack) and whether it holds several
function saRefCfg(raw, sid) { const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}; let to = typeof r.to === 'string' ? r.to : ''; if (to === 'self' && sid) to = 'sec:' + sid; return { to: saTargetOk(to) ? to : '', multi: r.multi === true }; }
// a value of a reference field cut to what is valid (nothing is checked against the records: a reference may legitimately point at something that is gone)
function saRefVals(v, multi) {
  const one = x => (saRefParse(x) ? x : null);
  if (Array.isArray(v)) { const l = [...new Set(v.map(one).filter(Boolean))].slice(0, 30); return multi ? (l.length ? l : null) : (l.length ? l[0] : null); }
  const x = one(v); return x ? (multi ? [x] : x) : null;
}
// the references in a field's value, as a list
const saRefList = v => (Array.isArray(v) ? v : typeof v === 'string' && v ? [v] : []).filter(x => saRefParse(x));

/* ---------- the adapters ---------- */
const SA_KIND = { text: 'text', note: 'text', number: 'number', date: 'date', check: 'yes/no', select: 'choice', multiselect: 'choices', rating: 'number', url: 'link', tags: 'tags', calculated: 'number', reference: 'reference' };
const SA = { native: null, memo: new Map(), rev: 0 };
function saTouch() { SA.rev++; SA.memo.clear(); } // (adapters are cheap to build; this only forgets the built ones when sections change)
const saCleanText = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, n);

function saNative() {
  if (SA.native) return SA.native;
  const T = PKA_FIELDS, D = PKA_DETAIL, kinds = { title: 'text', status: 'choice', 'due-date': 'date', priority: 'number', tags: 'tags', notes: 'text', subtasks: 'list', body: 'text', updated: 'date', done: 'yes/no', date: 'date' };
  const mk = (target, name, icon, page, list, label) => ({
    target, name, icon, kind: 'native', page,
    fields: () => Object.keys(T[target] || {}).map(k => ({ key: k, name: k.replace('-', ' '), type: kinds[k] || 'text' })).concat(Object.keys(D[target] || {}).map(k => ({ key: k, name: k.replace('-', ' '), type: kinds[k] || 'text', detail: true }))),
    list, find: id => list().find(r => r.id === id) || null, label,
    get: (rec, k) => (T[target] && T[target][k] ? T[target][k](rec) : D[target] && D[target][k] ? D[target][k](rec) : undefined),
  });
  SA.native = {
    tasks: mk('tasks', 'Tasks', 'check-circle', 'tasks', () => S.tasks.filter(t => !t.deleted && !t.log), t => t.title),
    notes: mk('notes', 'Notes', 'notes', 'notes', () => S.notes.slice(), n => n.title),
    habits: mk('habits', 'Habits', 'activity', 'habits', () => S.habits.slice(), h => h.name),
    projects: mk('projects', 'Projects', 'dashboard', 'home', () => S.projects.slice(), p => p.name),
    contacts: mk('contacts', 'Contacts', 'contact', 'contacts', () => S.contacts.slice(), c => c.name), // (the name only: phone numbers, e-mail addresses and the rest are not offered)
    countdowns: mk('countdowns', 'Countdowns', 'timer', 'calendar', () => S.countdowns.filter(c => !c.archived), c => c.name),
  };
  if (typeof snAdapters === 'function') Object.assign(SA.native, snAdapters()); // 0.10.2: the other built-in sections, and the writable versions of habits, projects, contacts and countdowns (secnative.js)
  return SA.native;
}

// a custom section (or a section a pack made): its fields are named by their STABLE ids, 'f:<field id>', so renaming a field changes nothing
function saCustom(s) {
  const f2 = id => s.fields.find(f => f.id === id) || null, entries = () => S.centries.filter(e => e.sid === s.id);
  const calc = (e, f) => { try { const st = xfdStateOf(s, e), c = st ? st.calc[f.id] : null; return c ? c.v : null; } catch (x) { return null; } };
  const ad = {
    target: 'sec:' + s.id, name: s.name, icon: s.icon || 'layers', kind: s.packId ? 'pack' : 'custom', page: s.id, packId: s.packId || '', hidden: typeof pksHidden === 'function' && pksHidden(s), section: s,
    fields: () => [{ key: 'title', name: s.title || 'Title', type: 'text' }, ...(s.checkable ? [{ key: 'done', name: 'Done', type: 'yes/no' }] : []),
      ...s.fields.map(f => ({ key: 'f:' + f.id, name: f.name, type: SA_KIND[f.type] || 'text', detail: f.type === 'note', ...(f.type === 'calculated' ? { ro: true } : {}) })), { key: 'notes', name: 'Notes', type: 'text', detail: true }],
    list: entries, find: id => entries().find(e => e.id === id) || null, label: e => e.title,
    get(e, k) {
      if (k === 'title') return e.title; if (k === 'done') return !!e.done; if (k === 'notes') return e.notes || '';
      const m = /^f:([\w-]{1,24})$/.exec(k), f = m && f2(m[1]); if (!f) return undefined;
      if (f.type === 'calculated') return calc(e, f); const v = e.vals[f.id]; return Array.isArray(v) ? v.slice() : v === undefined ? null : v;
    },
    // writing: only what the field's type allows, cut by the same rules a person's entry goes through
    set(e, k, v) {
      if (k === 'title') { e.title = saCleanText(v, 200) || e.title; return true; } if (k === 'notes') { e.notes = saCleanText(v, 20000); return true; }
      if (k === 'done') { if (!s.checkable) return false; e.done = v === true; return true; }
      const m = /^f:([\w-]{1,24})$/.exec(k), f = m && f2(m[1]); if (!f || f.type === 'calculated') return false;
      const c = f.type === 'reference' ? saRefVals(v, f.ref && f.ref.multi) : pkValue({ ...f, key: f.id }, v);
      if (c == null || (f.type !== 'reference' && (xfdTypeBreak(f, c) || xfdBreaks(f, c)))) { delete e.vals[f.id]; return v == null || v === ''; }
      e.vals[f.id] = c; return true;
    },
    make(d) {
      const e = xeNormalise({ id: uid(), sid: s.id, title: saCleanText(d.title, 200), vals: {}, created: Date.now() }); for (const k of Object.keys(d)) if (k !== 'title') ad.set(e, k, d[k]);
      S.centries.push(e); return e;
    },
    remove(e) { S.centries = S.centries.filter(x => x !== e); },
  };
  return ad;
}
// every section of one pack as one target, the way 0.9.1 packs have always named it: the title and the tick, read only
function saPackAll(packId) {
  const ids = () => new Set(S.csections.filter(s => s.packId === packId).map(s => s.id)), list = () => { const i = ids(); return S.centries.filter(e => i.has(e.sid)); };
  const rec = typeof pksRec === 'function' ? pksRec(packId) : null;
  return { target: 'pack:' + packId, name: (rec && rec.name) || packId, icon: 'layers', kind: 'pack', page: '', packId, fields: () => [{ key: 'title', name: 'Title', type: 'text' }, { key: 'done', name: 'Done', type: 'yes/no' }],
    list, find: id => list().find(e => e.id === id) || null, label: e => e.title, get: (e, k) => (k === 'title' ? e.title : k === 'done' ? !!e.done : undefined) };
}
// the adapter for a CONCRETE target; null when there is no such section (it was deleted, or it is not one OpenTick opens to packs). Slots are resolved first: saSlotTarget
function saAdapter(target) {
  const t = String(target || ''), nat = saNative()[t]; if (nat) return nat;
  let m = /^sec:([a-z0-9-]{1,44})$/.exec(t); if (m) { const s = S.csections.find(x => x.id === m[1]); return s ? saCustom(s) : null; }
  m = /^pack:([a-z0-9-]{1,40})$/.exec(t); if (m) return typeof pksRec === 'function' && (pksRec(m[1]) || S.csections.some(s => s.packId === m[1])) ? saPackAll(m[1]) : null;
  return null;
}

/* ---------- slots: the section a pack's "slot" means on THIS account ---------- */
// bindings live on the pack's record ({ slotName: target }): synced with it, decided only by the person. A deleted section leaves the slot unbound (never silently re-bound).
const saSlotName = t => { const m = /^slot:([a-z0-9-]{1,24})$/.exec(String(t || '')); return m ? m[1] : ''; };
function saSlotTarget(packId, slot) {
  const name = saSlotName(slot) || slot, r = typeof pksRec === 'function' ? pksRec(packId) : null, t = r && r.slots && r.slots[name];
  return t && saAdapter(t) ? t : '';
}
const saConcrete = (packId, target) => (saSlotName(target) ? saSlotTarget(packId, target) : target); // '' = a slot nobody has bound (yet)
// bind (or unbind with '') a slot. Anything the pack was allowed through that slot is revoked first: a different section is a different decision (it never widens silently)
function saBindSlot(packId, slot, target) {
  const r = pksRec(packId), name = saSlotName(slot) || slot; if (!r || !/^[a-z0-9-]{1,24}$/.test(name)) return false;
  if (target && !saAdapter(target)) return false; if ((r.slots || {})[name] === (target || undefined)) return true;
  for (const k of Object.keys((pkpRec(packId) || { caps: {} }).caps)) if (k.startsWith('slot:' + name + '.') && pkpState(pkpRec(packId).caps[k]) === 'granted') pkpRevoke(packId, k, 'r');
  r.slots = { ...(r.slots || {}) }; if (target) r.slots[name] = target; else delete r.slots[name]; if (!Object.keys(r.slots).length) delete r.slots;
  pkAudit({ packId, op: 'bind-slot', target: target || '', rec: name, ok: true, cap: 'slot:' + name }); save(); return true;
}
// the slots a pack declares: [{ id, name, reason, accepts }] from the manifest kept on its record
const saSlotsOf = packId => { const r = typeof pksRec === 'function' ? pksRec(packId) : null; return (r && r.perms && r.perms.slots) || []; };

/* ---------- discovery: what exists, as a person (the picker) or an installed pack that was allowed to ask would see it ---------- */
// every section OpenTick can open to a pack or a reference: the built-in ones that have an adapter, then each custom / pack section. `unavailable` says what is NOT offered, and why.
function saTargets(o = {}) {
  const out = [];
  for (const a of Object.values(saNative())) out.push({ target: a.target, name: a.name, icon: a.icon, kind: 'native', page: a.page, packId: '' });
  for (const s of S.csections) { const hidden = typeof pksHidden === 'function' && pksHidden(s); if (hidden && !o.all) continue; out.push({ target: 'sec:' + s.id, name: s.name, icon: s.icon || 'layers', kind: s.packId ? 'pack' : 'custom', page: s.id, packId: s.packId || '', hidden }); }
  return out;
}
const saUnavailable = () => [['Deleting a task list', 'only you decide what happens to the tasks in it'], ['Settings other than a short list (theme, time format, week start, date style, spacing, effects, sound, volume)', 'never offered to anything'], ['Backups, sync, passwords, keys, encryption, library account, diagnostics', 'never offered to anything']];
const saLabel = (target, id) => { const a = saAdapter(target), r = a && a.find(id); return r ? (a.label(r) || 'Untitled') : ''; };
function saGet(ad, rec, keys) { const o = { id: rec.id }; for (const k of keys) { const v = ad.get(rec, k); if (v !== undefined) o[k] = v; } return o; }
// which fields a SEARCH looks in when a person (not a pack) is searching: the title and short text-like fields
const saSearchKeys = ad => ad.fields().filter(f => !f.detail && (f.key === 'title' || ['text', 'choice', 'choices', 'tags'].includes(f.type))).map(f => f.key);
// records of one section matching what was typed: [{ id, label, ref }] (a search is by words; every word must be found)
function saSearch(target, query, o = {}) {
  const ad = saAdapter(target); if (!ad) return [];
  const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6), keys = o.keys || saSearchKeys(ad), lim = Math.max(1, Math.min(100, o.limit | 0 || 30));
  const text = r => keys.map(k => { const v = ad.get(r, k); return Array.isArray(v) ? v.join(' ') : v == null || typeof v === 'object' ? '' : String(v); }).join(' ').toLowerCase();
  const rows = ad.list().map(r => ({ r, label: ad.label(r) || 'Untitled' })).filter(x => !words.length || words.every(w => text(x.r).includes(w) || x.label.toLowerCase().includes(w)));
  const rank = words.length ? x => (x.label.toLowerCase().startsWith(words[0]) ? 0 : 1) : () => 0;
  rows.sort((a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label));
  return rows.slice(0, lim).map(x => ({ id: x.r.id, label: x.label, ref: saRefMake(ad.target, x.r.id) }));
}

/* ---------- references ---------- */
// what a reference points at NOW: state 'ok' | 'missing' (the record is gone) | 'nosection' (the section is gone) | 'hidden' (its pack is switched off) | 'invalid'
function saResolve(v) {
  const p = saRefParse(v); if (!p) return { state: 'invalid', ref: String(v == null ? '' : v) };
  const ad = saAdapter(p.target); if (!ad) return { state: 'nosection', ...p, ref: v };
  if (ad.hidden) return { state: 'hidden', ...p, ref: v, name: ad.name };
  const r = ad.find(p.id); if (!r) return { state: 'missing', ...p, ref: v, name: ad.name, page: ad.page };
  return { state: 'ok', ...p, ref: v, name: ad.name, page: ad.page, label: ad.label(r) || 'Untitled', icon: ad.icon };
}
// the section a reference FIELD points at right now ('' when it is a slot nobody has bound, or a section that is gone)
function saFieldTarget(s, f) {
  const to = f && f.ref ? f.ref.to : ''; if (!to) return ''; const t = saSlotName(to) ? (s && s.packId ? saSlotTarget(s.packId, to) : '') : to;
  return t && saAdapter(t) ? t : '';
}
// why a reference field cannot be filled in right now, in words ('' when it can)
function saFieldWhy(s, f) {
  const to = f && f.ref ? f.ref.to : ''; if (!to) return 'This field does not say which section it points at yet.';
  if (saSlotName(to)) { const sl = saSlotsOf(s.packId).find(x => x.id === saSlotName(to)); if (!saSlotTarget(s.packId, to)) return `Choose which section “${sl ? sl.name : saSlotName(to)}” means (Settings → Sections and packs → ${(typeof pksRec === 'function' && pksRec(s.packId) || {}).name || 'the pack'}).`; return ''; }
  return saAdapter(to) ? '' : 'The section this field points at is gone.';
}
// everything that refers to one record: entries of custom sections whose reference fields hold it, and entries a pack linked to it. Used before something is deleted, and by tests.
function saBacklinks(target, id) {
  const ref = saRefMake(target, id), out = [];
  for (const s of S.csections) {
    const rf = s.fields.filter(f => f.type === 'reference');
    for (const e of S.centries) {
      if (e.sid !== s.id) continue;
      for (const f of rf) if (saRefList(e.vals[f.id]).includes(ref)) out.push({ section: s, entry: e, field: f, via: 'field' });
      if ((e.links || []).some(l => l.t === target && l.id === id)) out.push({ section: s, entry: e, field: null, via: 'link' });
    }
  }
  return out;
}
// references that no longer resolve in one section (for a message, never an automatic clean-up: the person decides)
function saBroken(s) {
  const out = [];
  for (const e of S.centries) { if (e.sid !== s.id) continue; for (const f of s.fields) if (f.type === 'reference') for (const r of saRefList(e.vals[f.id])) { const x = saResolve(r); if (x.state === 'missing' || x.state === 'nosection') out.push({ entry: e, field: f, ref: r, state: x.state }); } }
  return out;
}
