/* OpenTick pack updates (0.10): a pack you already have is UPDATED in place, never copied, and the library can be checked for newer versions.

   • One pack, one copy. A pack's id says which pack it is. Adding a pack whose id is already here updates it: its sections, fields and entries are
     matched by the stable keys the pack gives them (a section's `key`, a field's `key`, an entry's `key`), the pack's definitions replace the old ones,
     and EVERYTHING YOU MADE STAYS: your entries and what you typed in them, your own fields, your choice of view, sort and grouping (kept whenever you
     changed it away from what the pack had set), your permission decisions. Entries the pack ships with a `key` that you do not have yet are added;
     entries you already have are never touched. A section or field that the new version no longer has is kept as yours.
   • Never an error because of a version: a pack made for a newer or older OpenTick opens with a warning (packs.js), and an older version than the
     one installed asks first.
   • Update checks are OFF by default. When you turn them on (or press "Check now"), OpenTick asks the library for its one index file (the same request
     the browser makes) and compares version numbers here on your device. Nothing about you or your packs is sent: no id, no list of what you have, no
     counter. "Install without asking" is a second switch, also off, and it only ever installs an update that asks for no new permission.
   Everything here is a function declaration or used only at run time. */
const PKU_DAY = 20 * 36e5;
const pkuJ = JSON.stringify;
const pkuVer = v => (typeof v === 'string' && /^[0-9A-Za-z.+-]{1,30}$/.test(v) ? v : '');
function pkuNorm(u) { // settings.pkUpd (this device only)
  u = u && typeof u === 'object' ? u : {}; const found = {};
  for (const [k, v] of Object.entries(u.found && typeof u.found === 'object' ? u.found : {}).slice(0, 60)) if (/^[a-z0-9-]{1,40}$/.test(k) && pkuVer(v)) found[k] = v;
  return { check: u.check === true, auto: u.check === true && u.auto === true, last: Number.isFinite(+u.last) && +u.last > 0 ? +u.last : 0, found };
}
const pkuSettings = () => (S.settings.pkUpd && typeof S.settings.pkUpd === 'object' ? S.settings.pkUpd : (S.settings.pkUpd = pkuNorm({})));

// ---------- what is installed, and how a pack lines up with it ----------
function pkuHave(id) { // the newest version this pack's record or sections remember
  const rec = pksRec(id); let v = '';
  for (const x of [rec && rec.version, ...pksSections(id).map(s => s.packVer)]) if (x && (!v || updNewer(x, v))) v = x;
  return v;
}
const pkuSecMatch = (have, used, ps) => have.find(s => !used.has(s.id) && s.pk === ps.key) || have.find(s => !used.has(s.id) && s.name === ps.name) || null;
const pkuFieldMatch = (fields, used, f) => fields.find(x => !used.has(x.id) && x.pk === f.key) || fields.find(x => !used.has(x.id) && !x.pk && x.name === f.name && x.type === f.type) || null;
const pkuPk = id => id && id !== 'pack';
// -> { mode: 'new' | 'update' | 'same' | 'older', from, changes: [words], otherAuthor }
function pkuPlan(pack) {
  const rec = pkuPk(pack.id) ? pksRec(pack.id) : null, have = pkuPk(pack.id) ? pksSections(pack.id) : [];
  if (!rec && !have.length) return { mode: 'new', from: '', changes: [] };
  const from = pkuHave(pack.id), to = pack.version, changes = [], used = new Set();
  const mode = from && to && updNewer(from, to) ? 'older' : from && to && !updNewer(to, from) ? 'same' : 'update';
  for (const ps of pack.sections) {
    const cur = pkuSecMatch(have, used, ps); if (!cur) { changes.push(`New section “${ps.name}”`); continue; } used.add(cur.id);
    const fu = new Set(), nf = ps.fields.filter(f => { const m = pkuFieldMatch(cur.fields, fu, f); if (m) fu.add(m.id); return !m; }).length;
    const have2 = new Set(xsEntries(cur).map(e => e.pk).filter(Boolean)), ne = ps.entries.filter(e => e.key && !have2.has(e.key)).length;
    const bits = [nf ? plural(nf, 'new field') : '', ne ? plural(ne, 'new entry').replace('entrys', 'entries') : '', ps.ui ? 'its look and layout' : ''].filter(Boolean);
    changes.push(`“${cur.name}”: ${bits.length ? bits.join(', ') : 'definitions refreshed'}`);
  }
  for (const s of have) if (!used.has(s.id)) changes.push(`“${s.name}” is not in this version; you keep it as it is`);
  for (const t of pack.themes) changes.push(`${customTheme('custom:' + themeSlug(t.name)) ? 'Updated' : 'New'} theme “${t.name}”`);
  if (typeof pkxPlan === 'function') changes.push(...pkxPlan(pack)); // extra fields and buttons (their own files)
  if (typeof qbPlan === 'function') changes.push(...qbPlan(pack));
  if (typeof icoPlan === 'function') changes.push(...icoPlan(pack));
  if (typeof pkjPlan === 'function') changes.push(...pkjPlan(pack)); // panels (packjs.js)
  if (typeof pkdPlan === 'function') changes.push(...pkdPlan(pack)); // the drawing kit (packdraw.js)
  const rr = pksRec(pack.id);
  return { mode, from, changes, otherAuthor: !!(rr && rr.author && pack.author && rr.author !== pack.author) };
}

// ---------- one section of a pack, in the app's own words ----------
// reference fields (0.10.1): the choice a pack file names becomes a real one. 'section:<key>' is the id this install gave (or already had) that section; 'self' and a slot are settled by xsNormalise / the person
function pkuRefTo(to, secIds) { const t = String(to || ''); if (t.startsWith('section:')) return secIds[t.slice(8)] ? 'sec:' + secIds[t.slice(8)] : ''; return t; }
// the id every section of this pack will have: an existing one when it is matched, a new one otherwise (a field may point at a section that comes later in the file)
function pkuSecIds(pack, have) { const out = {}, used = new Set(); for (const ps of pack.sections) { const cur = have.length ? pkuSecMatch(have, used, ps) : null; if (cur) used.add(cur.id); out[ps.key] = cur ? cur.id : 'x-' + uid(); } return out; }
// the entries an install makes, collected so their references ('@<entry key>' in the file) can be turned into real ones once every entry has an id
let PKU_FRESH = null;
function pkuResolveRefs(pack) {
  const fresh = PKU_FRESH || []; PKU_FRESH = null; if (!fresh.length) return;
  const byKey = {}; for (const s of pksSections(pack.id)) if (s.pk) byKey[s.pk] = s;
  const to = (sk, ek) => { const s = byKey[sk], e = s && S.centries.find(x => x.sid === s.id && x.pk === ek); return e ? 'sec:' + s.id + '/' + e.id : ''; };
  for (const e of fresh) {
    const s = S.csections.find(x => x.id === e.sid); if (!s) continue;
    for (const f of s.fields) if (f.type === 'reference' && e.vals[f.id] != null) {
      const one = x => { const m = /^@([\w-]{1,40})(?:\/([\w-]{1,40}))?$/.exec(x); return m ? (m[2] ? to(m[1], m[2]) : to(s.pk, m[1])) : (saRefParse(x) ? x : ''); }, v = e.vals[f.id], l = (Array.isArray(v) ? v : [v]).map(one).filter(Boolean);
      if (l.length) e.vals[f.id] = f.ref && f.ref.multi ? l : l[0]; else delete e.vals[f.id]; // (what points at nothing is left out, never kept as text)
    }
  }
}
function pkuSpec(pack, ps, ids, secIds) {
  const spec = {
    name: ps.name, icon: ps.icon, color: ps.color || '#4772fa', title: ps.title, view: ps.view, checkable: ps.checkable, group: ids[ps.group] || '',
    sort: ps.sort.f === 'created' || ps.sort.f === 'title' ? { ...ps.sort } : { f: ids[ps.sort.f] || 'created', dir: ps.sort.dir },
    fields: pkfInstallFields(ps, ids, secIds).map((f, i) => ({ ...f, pk: ps.fields[i].key })), ...pkfInstallExtras(ps, ids),
    actions: ps.actions ? packMapTok(ps.actions, ids) : undefined, related: ps.related, reminders: ps.reminders ? pkrMapDefs(ps.reminders, ids) : undefined, sync: ps.sync && typeof pksyMapIds === 'function' ? pksyMapIds(ps.sync, ids) : undefined,
    ui: ps.ui && typeof pkuInstall === 'function' ? pkuInstall(ps.ui, ids) : undefined, pack: pack.name, packId: pack.id, packVer: pack.version, pk: ps.key,
  };
  return spec;
}
const pkuSnap = spec => ({ name: spec.name, icon: spec.icon, color: spec.color, title: spec.title, view: spec.view, checkable: spec.checkable, sort: spec.sort, group: spec.group }); // what the pack chose, so a later update can tell what YOU changed
const pkuEntry = (s, pe, i, ids, now) => { const vals = {}; for (const [k, v] of Object.entries(pe.vals)) if (ids[k]) vals[ids[k]] = v; const e = xeNormalise({ id: uid(), sid: s.id, title: pe.title, vals, notes: pe.notes, done: pe.done, created: now - i, ...(pe.key ? { pk: pe.key } : {}) }); if (PKU_FRESH) PKU_FRESH.push(e); return e; };

// the bookkeeping of a pack's section when it is read (xsNormalise calls this): its key, and what the pack chose; the pack's own look is cleaned by packui.js
function pkuNormSection(s) {
  const str = (v, n) => String(v == null ? '' : v).slice(0, n), d = s.pkd && typeof s.pkd === 'object' ? s.pkd : null;
  if (typeof s.pk === 'string' && /^[\w-]{1,24}$/.test(s.pk)) { /* kept */ } else delete s.pk;
  if (d && s.pk) { const so = d.sort && typeof d.sort === 'object' ? d.sort : {}; s.pkd = { name: str(d.name, 40), icon: str(d.icon, 40), color: str(d.color, 20), title: str(d.title, 30), view: ['list', 'cards', 'table', 'board'].includes(d.view) ? d.view : 'list', checkable: !!d.checkable, sort: { f: str(so.f || 'created', 24), dir: so.dir === 'asc' ? 'asc' : 'desc' }, group: str(d.group, 24) }; } else delete s.pkd;
  const u = typeof pkuUiNorm === 'function' ? pkuUiNorm(s.ui, s.fields) : null; if (u) s.ui = u; else delete s.ui;
}
// a new section from the pack
function pkuAddSection(pack, ps, now, secIds) {
  const ids = {}; for (const f of ps.fields) ids[f.key] = xsFid();
  const spec = pkuSpec(pack, ps, ids, secIds || {}), s = xsNormalise({ id: (secIds && secIds[ps.key]) || 'x-' + uid(), created: now, ...spec }); s.pkd = pkuSnap(s);
  S.csections.push(s); let n = 0;
  ps.entries.forEach((pe, i) => { S.centries.push(pkuEntry(s, pe, i, ids, now)); n++; });
  return { s, entries: n };
}
// an existing section, brought up to the pack's version
function pkuMergeSection(cur, pack, ps, now, secIds) {
  const ids = {}, used = new Set();
  for (const f of ps.fields) { const m = pkuFieldMatch(cur.fields, used, f); if (m) { ids[f.key] = m.id; used.add(m.id); } else ids[f.key] = xsFid(); }
  const spec = pkuSpec(pack, ps, ids, secIds || {}), d = cur.pkd;
  for (const k of ['name', 'icon', 'color', 'title', 'view', 'checkable', 'sort', 'group']) if (d && pkuJ(cur[k]) === pkuJ(d[k])) cur[k] = spec[k]; // unchanged by you: follows the pack. Changed by you (or no record of the pack's choice): yours.
  cur.fields = [...spec.fields, ...cur.fields.filter(f => !spec.fields.some(x => x.id === f.id))].slice(0, 24); // the pack's fields in the pack's order, then yours
  cur.fgroups = spec.fgroups; cur.tpls = spec.tpls; cur.actions = spec.actions; cur.related = spec.related; cur.reminders = spec.reminders; cur.sync = spec.sync; cur.ui = spec.ui;
  cur.pack = spec.pack; cur.packVer = spec.packVer; cur.pk = spec.pk; cur.pkd = pkuSnap(xsNormalise({ ...JSON.parse(pkuJ(spec)), id: 'x-tmp' })); // (the pack's own choices, cleaned the way the section's are, so they compare equal later)
  xsNormalise(cur);
  const has = new Set(xsEntries(cur).map(e => e.pk).filter(Boolean)); let n = 0;
  ps.entries.forEach((pe, i) => { if (pe.key && !has.has(pe.key)) { S.centries.push(pkuEntry(cur, pe, i, ids, now)); n++; } });
  return n;
}
// the whole pack, over what is here. Returns what packInstall returns, plus `updated`.
function packUpdate(pack, src = {}) {
  const now = Date.now(), have = pksSections(pack.id), used = new Set(), made = [], updated = [], secIds = pkuSecIds(pack, have); let entries = 0; PKU_FRESH = [];
  try {
    for (const ps of pack.sections) {
      const cur = pkuSecMatch(have, used, ps);
      if (!cur) { const r = pkuAddSection(pack, ps, now, secIds); made.push(r.s); entries += r.entries; continue; }
      used.add(cur.id); entries += pkuMergeSection(cur, pack, ps, now, secIds); updated.push(cur);
    }
  } finally { pkuResolveRefs(pack); }
  const themes = pkuThemes(pack), extra = typeof packExtras === 'function' ? packExtras(pack) : {};
  (S.settings.packsDone = S.settings.packsDone && typeof S.settings.packsDone === 'object' ? S.settings.packsDone : {})[pack.id] = { v: pack.version, at: now };
  pksRecordInstall(pack, made, src); if (typeof icoSync === 'function') icoSync(true); save();
  if (typeof nfEmit === 'function') nfEmit('pack-updated', { key: pack.id + '@' + (pack.version || '') });
  logI('packs', 'pack updated', { pack: pkLogId(pack, src), version: pack.version, source: src.kind || 'file', added: made.length, updated: updated.length });
  histNote('import', `Pack “${pack.name}” updated${pack.version ? ' to v' + pack.version : ''}: ` + [updated.length && plural(updated.length, 'section') + ' updated', made.length && plural(made.length, 'section') + ' added'].filter(Boolean).join(', '), 'pack');
  if (typeof lacctChanged === 'function') lacctChanged();
  return { sections: made, updated, entries, themes, ...extra };
}
function pkuThemes(pack) { let n = 0; for (const t of pack.themes) { try { themeImport(pkuThemeText(t), t.name, false, pack.id); n++; } catch (e) { /* a bad theme must not stop the sections */ } } return n; }
const pkuThemeText = t => pkuJ({ name: t.name, base: t.base, vars: t.vars, ...(t.css ? { css: t.css } : {}), ...(t.options ? { options: t.options } : {}), ...(t.look || {}) });

// ---------- checking the library ----------
async function pkuCheck() {
  const u = pkuSettings(), mine = S.packs.filter(r => r.state !== 'removed' && r.source && r.source.kind === 'library');
  if (!mine.length) { u.found = {}; u.last = Date.now(); save(); return []; }
  const idx = await pkIndex(true), found = {};
  for (const r of mine) { const e = idx.packs.find(p => p.id === r.packId); if (e && e.version && updNewer(e.version, pkuHave(r.packId) || '0.0.0')) found[r.packId] = e.version; }
  u.found = found; u.last = Date.now(); save(); logI('packs', 'checked for pack updates', { packs: mine.length, newer: Object.keys(found).length }); return Object.keys(found);
}
// would installing this need the person to decide anything? (a new permission, a wider one, a warning, another author, a switched-off pack)
function pkuSilentOk(pack, warnings) {
  if (warnings && warnings.length) return false;
  const plan = pkuPlan(pack), rec = pksRec(pack.id); if (plan.mode !== 'update' || plan.otherAuthor || !rec || rec.state !== 'installed') return false;
  const d = pkpDiff(pack); return d.rows.every(r => r.tag === 'same' || r.was === 'denied' || r.was === 'revoked'); // (something they already said no to stays a no)
}
async function pkuFetch(id) { const e = (await pkIndex()).packs.find(p => p.id === id); if (!e) throw pkErr('That pack is not in the library any more.'); return pkFetchPack(e); }
function pkuApply(r) { // what the "Update" button does, when nothing needs a decision
  pkpApplyDecisions(r.pack, {}); const out = packInstall(r.pack, { kind: 'library', code: r.entry.code, sha256: r.entry.sha, size: r.entry.size }); delete pkuSettings().found[r.pack.id]; return out;
}
async function pkuRun(manual) { // check, and (only when allowed) install the quiet ones; says what it did
  const found = await pkuCheck(), u = pkuSettings(), done = [];
  if (found.length && u.auto) for (const id of found) { try { const r = await pkuFetch(id); if (pkuSilentOk(r.pack, r.warnings)) { pkuApply(r); done.push(r.pack.name); } else logI('packs', 'an update needs the person to look at it', { pack: id }); } catch (e) { logW('packs', 'an automatic update could not be applied', { pack: id, err: e && e.pk ? null : e }); /* the next check tries again */ } }
  if (done.length) { save(); render(); toast(`Updated ${done.slice(0, 3).join(', ')}${done.length > 3 ? ' and more' : ''}`); }
  const left = Object.keys(u.found).length;
  if (left && !manual) toast(`${plural(left, 'pack update')} available`, { label: 'Review', fn: () => openSettings('sections') });
  return { found: found.length, done: done.length, left };
}

// ---------- Settings → Sections & packs ----------
function pkuSettingsHtml() {
  const u = pkuSettings(), rows = Object.keys(u.found).map(id => { const r = pksRec(id); return r ? `<div class="pk-r pks-r"><span class="pk-ic">${ic('refresh', 18)}</span><span class="pk-n"><b>${esc(r.name)}</b><small>v${esc(pkuHave(id) || '?')} → v${esc(u.found[id])}</small></span><button type="button" class="btn sm pri" data-m="pkuone" data-id="${esc(id)}">Update…</button></div>` : ''; }).join('');
  return `<h4 class="mh">Pack updates</h4><p class="hint" style="margin-top:0">${ic('shield', 13)} OpenTick does not look for updates unless you ask. A check downloads the library’s list (one file, like opening its website) and compares version numbers on your device. Nothing about you or your packs is sent, and there is no tracking.</p>`
    + `<div class="mrow tight"><label class="chkl"><input type="checkbox" data-pku="check"${u.check ? ' checked' : ''}> Check for pack updates automatically (about once a day)</label></div>`
    + `<div class="mrow tight"><label class="chkl"><input type="checkbox" data-pku="auto"${u.auto ? ' checked' : ''}${u.check ? '' : ' disabled'}> Install updates without asking, only when they need no new permission</label></div>`
    + `<div class="ct-acts"><button type="button" class="btn" data-m="pkucheck">${ic('refresh', 14)} Check now</button>${rows ? '<button type="button" class="btn pri" data-m="pkuall">Update all…</button>' : ''}</div>`
    + `<p class="hint" id="pku-msg" role="status">${u.last ? 'Last checked ' + esc(fmtStamp(u.last, { year: true })) + (rows ? '' : ' · everything is up to date') : 'Not checked yet.'}</p>${rows ? `<div class="pk-rows">${rows}</div>` : ''}`;
}
function pkuSettingsAct(a, b, m, back) { // returns true at once when the click is ours; the work then goes on by itself
  if (a === 'pkucheck') {
    const msg = $('#pku-msg', m); if (msg) msg.textContent = 'Asking the library…'; b.disabled = true;
    pkuRun(true).then(r => { if (m.isConnected) { closeModal(); openSettings('sections'); toast(r.left ? `${plural(r.left, 'pack update')} available` : 'Your library packs are up to date'); } })
      .catch(e => { b.disabled = false; if (msg) msg.textContent = e && e.pk ? e.message : 'Could not reach the library. Are you online?'; });
    return true;
  }
  if (a === 'pkuone') { const id = b.dataset.id; closeModal(); pkuFetch(id).then(r => packPreview(r.pack, r.warnings, back, r.entry, { done: () => { delete pkuSettings().found[id]; save(); } })).catch(e => { toast(e && e.pk ? e.message : 'Could not get the update'); back(); }); return true; }
  if (a === 'pkuall') { closeModal(); pkuAll(back); return true; }
  return false;
}
async function pkuAll(back) { // one after the other: the quiet ones go in, the rest open their preview and wait for the person
  for (const id of Object.keys(pkuSettings().found)) {
    let r; try { r = await pkuFetch(id); } catch (e) { toast(e && e.pk ? e.message : 'Could not get an update'); continue; }
    if (pkuSilentOk(r.pack, r.warnings)) { pkuApply(r); save(); continue; }
    const went = await new Promise(res => packPreview(r.pack, r.warnings, () => res(false), r.entry, { done: () => res(true), label: `Update ${Object.keys(pkuSettings().found).indexOf(id) + 1} of ${Object.keys(pkuSettings().found).length}` }));
    if (went) delete pkuSettings().found[id]; else break; // Cancel stops the rest
  }
  save(); render(); back();
}
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') document.addEventListener('change', e => {
  const el = e.target; if (!el || !el.dataset || !el.dataset.pku || !$('#modal .set-n')) return;
  const u = pkuSettings(); u[el.dataset.pku] = el.checked; if (!u.check) u.auto = false; save();
  const au = $('[data-pku=auto]'); if (au) { au.disabled = !u.check; au.checked = u.auto; }
  if (el.dataset.pku === 'check' && el.checked) pkuRun(true).then(() => { const x = $('#modal .set-n') && $('[data-stab=sections]'); if (x) { /* the list is repainted when the tab is opened again */ } }).catch(() => {});
});
// the optional daily check, a few seconds after start (never in the widget, never while locked, never when switched off)
if (typeof setTimeout === 'function' && typeof location !== 'undefined') {
  const go = n => { try { const u = S && S.settings && S.settings.pkUpd; if (!u || !u.check || (typeof WIDGET !== 'undefined' && WIDGET) || Date.now() - u.last < PKU_DAY) return; if (typeof Vault !== 'undefined' && Vault.locked) { if (n < 40) setTimeout(() => go(n + 1), 15000); return; } pkuRun(false).catch(() => {}); } catch (e) { /* a failed check is silent */ } };
  setTimeout(() => go(0), 8000);
}
