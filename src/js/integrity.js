/* OpenTick integrity: Settings -> Data integrity. "Check my data" answers, in plain words, whether everything you made is still here and still safe:
     saved copy     what is stored on this device is the same as what you see (and how full the storage is)
     structure      every record is complete, nothing is listed twice
     links          tasks point at lists, timetable slots and classes that still exist
     attachments    every attached file is still in the device's file store
     counts         nothing has quietly shrunk: today's counts against the highest this device has seen and against the newest restore point
     backups        a restore point exists, how old it is, and that the ones kept can be read
     encryption     whether device / sync / backup encryption is on and working (a sealed round trip is tried)
     sync           whether sync is connected and the last time it worked
     storage        the room left for this app (and, on the web, whether the browser promised to keep it)
     clock          no record is dated in the future (that would let it win every sync)
   Checks only read (apart from a harmless probe key). A repair takes a restore point first, changes only what is plainly broken, and is written to
   History. The results, the highest counts seen and the last 20 runs are kept on this device only (localStorage "opentick.integrity.v1": never synced,
   never part of the data, so a check can not change what sync or a backup carries). */
const INTEG_KEY = 'opentick.integrity.v1';
const INTEG_COLLS = [['tasks', 'tasks'], ['lists', 'lists'], ['notes', 'notes'], ['habits', 'habits'], ['projects', 'projects'], ['school', 'class items'], ['contacts', 'contacts'], ['templates', 'templates'], ['countdowns', 'countdowns'], ['boards', 'boards'], ['slots', 'timetable slots'], ['tags', 'tags'], ['centries', 'section entries'], ['drawings', 'drawings']];
function integLoad() { try { const o = JSON.parse(localStorage.getItem(INTEG_KEY)); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; } }
function integStore(o) { try { localStorage.setItem(INTEG_KEY, JSON.stringify(o)); } catch (e) { /* storage full: the check still ran */ } }
function integCount(c) { const a = S[c] || []; return c === 'tasks' ? a.filter(t => !t.deleted && !t.log).length : a.length; }
function integReset() { const o = integLoad(); o.peak = {}; integStore(o); } // after a deliberate "delete everything"
const integKB = n => (n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB' : (n / 1048576).toFixed(1) + ' MB');

async function integChecks() {
  const R = [], add = (id, level, title, detail, fix) => R.push({ id, level, title, detail, fix: fix || null });
  try { flush(); } catch (e) { /* locked */ }
  const o = integLoad(), now = Date.now(), peak = o.peak || {}; let size = 0;
  // ---- the saved copy ----
  try {
    const probe = 'opentick.integrity.probe'; localStorage.setItem(probe, String(now)); const back = localStorage.getItem(probe) === String(now); localStorage.removeItem(probe);
    if (!back) add('storage', 'bad', 'This device does not keep what is written to it', 'A test value could not be read back. Back up now, and export your data from Settings → Backups & restore.', { id: 'backup', label: 'Make a restore point' });
    else if (Vault.locked) add('storage', 'warn', 'Your data is locked', 'Unlock OpenTick to check the saved copy.');
    else if (vaultOn() && vaultScope('local')) {
      const raw = localStorage.getItem(VAULT_ENC); size = raw ? raw.length : 0;
      if (!raw) add('storage', 'bad', 'The encrypted copy is missing from this device', 'Encryption is on but no encrypted data was found. Restore from a backup or sync.', { id: 'backup', label: 'Make a restore point' });
      else {
        let same = null; try { if (Vault.key) { const d = await vaultLoadLocal(); same = fingerprint(d) === fingerprint(snapshot()); } } catch (e) { same = false; }
        if (same === false) add('storage', 'bad', 'The encrypted copy on this device does not match what you see', 'Saving again usually fixes it.', { id: 'resave', label: 'Save again' });
        else add('storage', 'ok', 'Saved on this device, encrypted', integKB(size) + ' sealed' + (same ? ' · reads back exactly as shown' : ''));
      }
    } else {
      const raw = localStorage.getItem(KEY); size = raw ? raw.length : 0; let parsed = null; try { parsed = JSON.parse(raw); } catch (e) { parsed = null; }
      if (!parsed) add('storage', 'bad', 'The saved copy on this device can not be read', 'Save again; if that does not help, restore the newest restore point.', { id: 'resave', label: 'Save again' });
      else if (fingerprint(parsed) !== fingerprint(snapshot())) add('storage', 'bad', 'The saved copy does not match what you see', 'Something changed that was not written. Saving again usually fixes it.', { id: 'resave', label: 'Save again' });
      else add('storage', 'ok', 'Saved on this device', integKB(size) + ' · reads back exactly as shown');
    }
  } catch (e) { add('storage', 'bad', 'This device’s storage could not be checked', String((e && e.message) || e)); }
  if (size > 4.2e6) add('size', 'bad', 'Storage on this device is almost full', 'The storage area OpenTick uses on this device holds about 5 MB. Export a backup, then delete things you no longer need, or move large notes into attachments.', null);
  else if (size > 3e6) add('size', 'warn', 'Storage on this device is getting full', integKB(size) + ' of about 5 MB is used by your data. Make a backup soon.', { id: 'backup', label: 'Make a restore point' });
  // ---- structure ----
  const dupes = [], noId = [], junk = [], odd = [];
  for (const c of COLL) {
    const a = S[c]; if (a === undefined) continue;
    if (!Array.isArray(a)) { odd.push(c); continue; }
    const seen = new Set();
    a.forEach((r, i) => { if (!r || typeof r !== 'object' || Array.isArray(r)) junk.push([c, i]); else if (typeof r.id !== 'string' || !r.id) noId.push([c, i]); else if (seen.has(r.id)) dupes.push([c, r.id]); else seen.add(r.id); });
  }
  const badTask = S.tasks.filter(t => t && typeof t === 'object' && (typeof t.title !== 'string' || (t.tags != null && !Array.isArray(t.tags)) || (t.subtasks != null && !Array.isArray(t.subtasks)) || (t.due && !/^\d{4}-\d\d-\d\d$/.test(String(t.due))) || (t.time && !validHM(t.time)))).length;
  if (odd.length || junk.length || noId.length || dupes.length || badTask) {
    const parts = [odd.length && `${odd.length} list${odd.length > 1 ? 's' : ''} of records damaged`, junk.length && plural(junk.length, 'empty or broken entry'), noId.length && plural(noId.length, 'record') + ' without an id', dupes.length && plural(dupes.length, 'record') + ' listed twice', badTask && plural(badTask, 'task') + ' with a field of the wrong kind'].filter(Boolean);
    add('structure', 'warn', 'Some records are not quite right', parts.join(' · ') + '. A repair keeps every record and only fixes what is plainly wrong.', { id: 'structure', label: 'Repair safely' });
  } else add('structure', 'ok', 'Every record is complete', plural(COLL.reduce((n, c) => n + (Array.isArray(S[c]) ? S[c].length : 0), 0), 'record') + ' checked, none listed twice');
  // ---- links ----
  const listIds = new Set(S.lists.map(l => l.id)), slotIds = new Set(S.slots.map(s => s.id)), schoolIds = new Set((S.school || []).map(s => s.id));
  const lostList = S.tasks.filter(t => t && t.listId && !listIds.has(t.listId)), lostSlot = S.tasks.filter(t => t && t.slotId && !slotIds.has(t.slotId)), lostClass = S.tasks.filter(t => t && t.subjectId && !schoolIds.has(t.subjectId));
  if (lostList.length || lostSlot.length || lostClass.length) add('links', 'warn', 'Some tasks point at something that is gone', [lostList.length && plural(lostList.length, 'task') + ' in a list that no longer exists (they will move to your Inbox)', lostSlot.length && plural(lostSlot.length, 'task') + ' on a timetable slot that is gone', lostClass.length && plural(lostClass.length, 'task') + ' of a class that is gone'].filter(Boolean).join(' · '), { id: 'links', label: 'Reconnect' });
  else add('links', 'ok', 'Everything is connected', 'Tasks, lists, timetable slots and classes all point at things that exist');
  // ---- attachments ----
  try {
    const refs = [...S.tasks, ...S.notes, ...S.slots].flatMap(x => (x && Array.isArray(x.files) ? x.files : []).map(f => f && f.id).filter(Boolean));
    if (!refs.length) add('files', 'ok', 'No attached files', 'Nothing to check');
    else {
      const keys = new Set(((await idb('readonly', s => s.getAllKeys())) || []).map(String)), lost = refs.filter(id => !keys.has('file:' + id));
      add('files', lost.length ? 'bad' : 'ok', lost.length ? plural(lost.length, 'attached file') + ' can not be found on this device' : `All ${plural(refs.length, 'attached file')} are here`, lost.length ? 'The note or task still lists them but their contents are not stored on this device (a different browser profile, or storage that was cleared). Sync or restore from a backup made where they exist, or attach them again.' : 'Every attachment listed is stored on this device');
    }
  } catch (e) { add('files', 'warn', 'Attachments could not be checked', 'The file store is not available right now.'); }
  // ---- counts ----
  const cur = {}; INTEG_COLLS.forEach(([c]) => { cur[c] = integCount(c); });
  const drops = INTEG_COLLS.filter(([c]) => (peak[c] || 0) >= 10 && cur[c] < (peak[c] || 0) * 0.6 && (peak[c] || 0) - cur[c] >= 5);
  let snaps = []; try { snaps = await snapList(); } catch (e) { snaps = []; }
  let snapDrop = [], snapWhen = 0;
  try {
    const s0 = snaps.find(x => x.at > (o.ackAt || 0) && (!x.sealed || Vault.key)); /* (restore points older than "that was on purpose" are not compared) */
    if (s0) { const v = await idb('readonly', s => s.get(s0.key)), u = await snapUnpack(v, true), d = u && u.data ? JSON.parse(u.data) : null; snapWhen = s0.at; if (d) snapDrop = INTEG_COLLS.filter(([c]) => { const was = c === 'tasks' ? (d.tasks || []).filter(t => !t.deleted && !t.log).length : (d[c] || []).length; return was >= 10 && cur[c] < was * 0.6 && was - cur[c] >= 5; }).map(([c, n]) => [c, n, c === 'tasks' ? d.tasks.filter(t => !t.deleted && !t.log).length : d[c].length]); }
  } catch (e) { /* a sealed or damaged copy: the backups check says so */ }
  if (drops.length || snapDrop.length) add('counts', 'warn', 'Some things have become much fewer', [...drops.map(([c, n]) => `${n}: ${peak[c]} at most, now ${cur[c]}`), ...snapDrop.map(([c, n, was]) => `${n}: ${was} in the restore point of ${new Date(snapWhen).toLocaleDateString()}, now ${cur[c]}`)].join(' · ') + '. If you removed them on purpose, say so. If not, open Backups & restore and look at the restore points.', { id: 'ack', label: 'That was on purpose' });
  else add('counts', 'ok', 'Nothing has gone missing', INTEG_COLLS.filter(([c]) => cur[c]).map(([c, n]) => `${cur[c]} ${n}`).join(' · ') || 'No data yet');
  // ---- backups ----
  const age = snaps.length ? now - snaps[0].at : Infinity, items = (cur.tasks || 0) + (cur.notes || 0);
  if (!snaps.length) add('backup', items >= 5 ? 'warn' : 'ok', 'No restore point yet', 'A restore point is a full copy kept on this device that you can go back to.', { id: 'backup', label: 'Make a restore point' });
  else {
    let unreadable = 0; for (const s of snaps.slice(0, 10)) { if (s.sealed && !Vault.key) unreadable++; else if (s.tasks == null || s.tasks < 0) unreadable++; }
    add('backup', age > 7 * 864e5 && items >= 5 ? 'warn' : unreadable ? 'warn' : 'ok', `${plural(snaps.length, 'restore point')}, the newest ${ago(snaps[0].at)}`, (age > 7 * 864e5 ? 'That is more than a week ago. ' : '') + (unreadable ? plural(unreadable, 'restore point') + ' can not be read right now (sealed, and OpenTick is locked, or damaged). ' : 'All can be read. ') + 'Restore points live on this device; export a file or turn on cloud backup to keep one somewhere else.', age > 7 * 864e5 || !snaps.length ? { id: 'backup', label: 'Make a restore point' } : null);
  }
  // ---- encryption ----
  if (!vaultOn()) add('enc', 'ok', 'Encryption is off', 'Your data is stored in readable form on this device. Turn on a password in Settings → Sync & encryption to seal it.');
  else {
    const sc = ['local', 'sync', 'backup'].filter(vaultScope).map(x => ({ local: 'this device', sync: 'sync', backup: 'backups' }[x])); let rt = null;
    if (Vault.key && !Vault.locked) { try { const t = 'probe ' + now; rt = (await vOpen(await vSeal(t, 'local'), 'local')) === t; } catch (e) { rt = false; } }
    add('enc', Vault.locked ? 'warn' : rt === false ? 'bad' : 'ok', Vault.locked ? 'Encryption is on and OpenTick is locked' : rt === false ? 'Encryption is on but a test seal could not be opened' : 'Encryption is working', `Sealed: ${sc.join(', ') || 'nothing yet'}${rt ? ' · a sealed test value opened again correctly' : ''}`);
  }
  // ---- sync ----
  if (!Sync.on) add('sync', 'ok', 'Sync is not connected', 'Your data lives on this device (and in your restore points). Connect a provider in Settings → Sync & encryption to keep a second copy.');
  else {
    const bad = Sync.state === 'error' || Sync.state === 'offline', stale = Sync.cfg.last && now - Sync.cfg.last > 3 * 864e5;
    add('sync', bad ? 'warn' : stale ? 'warn' : 'ok', bad ? 'Sync is not working right now' : stale ? 'Sync has not run for a while' : 'Sync is connected', `${PROVIDERS[Sync.cfg.provider] ? PROVIDERS[Sync.cfg.provider].name : Sync.cfg.provider}${Sync.cfg.last ? ' · last synced ' + ago(Sync.cfg.last) : ' · not synced yet'}${bad && Sync.msg ? ' · ' + Sync.msg : ''}${vaultScope('sync') ? ' · encrypted' : ''}`, bad || stale ? { id: 'sync', label: 'Sync now' } : null);
  }
  // ---- storage room (wording follows where OpenTick runs: a browser may clear its data when space runs low, an installed app keeps its own) ----
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const e = await navigator.storage.estimate(), app = !!TAURI(), persisted = !app && navigator.storage.persisted ? await navigator.storage.persisted() : null, pct = e.quota ? Math.round(100 * e.usage / e.quota) : 0;
      const title = app ? (pct > 85 ? 'This device is running short of room for OpenTick' : 'OpenTick has room for your data') : persisted === false ? 'The browser may clear this app’s data when space runs low' : 'The browser has room for your data';
      const tail = app ? ' · kept in the app’s own storage (removed if the app is uninstalled or its data is cleared)' : persisted ? ' · protected from automatic clearing' : persisted === false ? ' · not protected' : '';
      add('quota', pct > 85 ? 'bad' : pct > 60 || persisted === false ? 'warn' : 'ok', title, `${integKB(e.usage || 0)} used of ${integKB(e.quota || 0)} (${pct}%)${tail}`, persisted === false && navigator.storage.persist ? { id: 'persist', label: 'Ask the browser to protect it' } : null);
    }
  } catch (e) { /* not available here */ }
  // ---- clock ----
  let maxU = 0; for (const c of COLL) for (const r of (Array.isArray(S[c]) ? S[c] : [])) if (r && typeof r.u === 'number' && r.u > maxU) maxU = r.u;
  if (maxU > now + 10 * 60 * 1000) add('clock', 'warn', 'A record is dated in the future', `The newest change is stamped ${new Date(maxU).toLocaleString()}. If this device’s clock was wrong, that change would win over every real change in sync until then. Check the date and time of this device.`, { id: 'clock', label: 'Restamp to now' });
  else add('clock', 'ok', 'The clock agrees with your data', 'No record is dated in the future');
  // remember the highest counts, and this run
  INTEG_COLLS.forEach(([c]) => { if (cur[c] > (peak[c] || 0)) peak[c] = cur[c]; });
  const bad = R.filter(r => r.level === 'bad').length, warn = R.filter(r => r.level === 'warn').length;
  o.peak = peak; o.at = now; o.results = R.map(r => ({ id: r.id, level: r.level, title: r.title, detail: r.detail, fix: r.fix })); o.runs = [{ at: now, bad, warn, ok: R.length - bad - warn, size }, ...(o.runs || [])].slice(0, 20); integStore(o);
  return R;
}

// ---- repairs: each takes a restore point first (when it changes data), changes only what is plainly broken and says what it did ----
const INTEG_FIX = {
  async backup() { const k = await snapSave(true); return k ? 'A restore point was made.' : 'A restore point could not be made (is OpenTick locked, or storage full?).'; },
  async resave() { flush(); persist(); return 'Saved again.'; },
  async persist() { if (TAURI() || !navigator.storage || !navigator.storage.persist) return 'This only applies to the web version; the app keeps its data in its own storage.'; const ok = await navigator.storage.persist(); return ok ? 'The browser promised to keep this app’s data.' : 'The browser did not agree. Installing OpenTick as an app, or using it often, often makes it say yes.'; },
  async sync() { await syncNow(); return 'Synced.'; },
  async ack() { const o = integLoad(); o.ackAt = Date.now(); o.peak = {}; INTEG_COLLS.forEach(([c]) => { o.peak[c] = integCount(c); }); integStore(o); return 'Noted: these counts are now what is normal.'; },
  async clock() { const now = Date.now(); let n = 0; for (const c of COLL) for (const r of (Array.isArray(S[c]) ? S[c] : [])) if (r && typeof r.u === 'number' && r.u > now + 10 * 60 * 1000) { r.u = now; n++; } save(); return plural(n, 'record') + ' restamped to now.'; },
  async structure() {
    await snapSave(true, 'before-repair'); const done = [];
    let n = 0; for (const c of COLL) { if (S[c] === undefined) continue; if (!Array.isArray(S[c])) { S[c] = []; n++; continue; } const keep = S[c].filter(r => r && typeof r === 'object' && !Array.isArray(r)); if (keep.length !== S[c].length) { n += S[c].length - keep.length; S[c] = keep; } } if (n) done.push(plural(n, 'broken entry') + ' removed');
    n = 0; for (const c of COLL) { const seen = new Set(); for (const r of S[c] || []) { if (typeof r.id !== 'string' || !r.id || seen.has(r.id)) { r.id = uid(); n++; } seen.add(r.id); } } if (n) done.push(plural(n, 'record') + ' given its own id');
    n = 0; for (const t of S.tasks) { if (typeof t.title !== 'string') { t.title = String(t.title == null ? '' : t.title); n++; } if (t.tags != null && !Array.isArray(t.tags)) { t.tags = []; n++; } if (t.subtasks != null && !Array.isArray(t.subtasks)) { t.subtasks = []; n++; } if (t.due && !/^\d{4}-\d\d-\d\d$/.test(String(t.due))) { t.due = null; t.time = null; n++; } if (t.time && !validHM(t.time)) { t.time = null; n++; } } if (n) done.push(plural(n, 'task field') + ' fixed');
    save(); flush(); return done.length ? done.join(', ') + '. A restore point was made first.' : 'Nothing needed changing.';
  },
  async links() {
    await snapSave(true, 'before-repair'); const listIds = new Set(S.lists.map(l => l.id)), slotIds = new Set(S.slots.map(s => s.id)), sc = new Set((S.school || []).map(s => s.id)); let a = 0, b = 0, c = 0;
    for (const t of S.tasks) { if (t.listId && !listIds.has(t.listId)) { t.listId = 'inbox'; t.section = null; a++; } if (t.slotId && !slotIds.has(t.slotId)) { t.slotId = null; b++; } if (t.subjectId && !sc.has(t.subjectId)) { t.subjectId = null; c++; } }
    save(); flush(); return [a && plural(a, 'task') + ' moved to the Inbox', b && plural(b, 'task') + ' taken off a missing slot', c && plural(c, 'task') + ' taken off a missing class'].filter(Boolean).join(', ') + '. A restore point was made first.';
  },
};

// ---- the page ----
const INTEG_ICON = { ok: 'check-circle', warn: 'alert', bad: 'alert' };
function integRowHtml(r) {
  return `<div class="ig-r ig-${r.level}" data-ig-id="${esc(r.id)}"><span class="ig-i" aria-hidden="true">${ic(r.level === 'ok' ? 'check-circle' : 'alert', 18)}</span><div class="ig-t"><b>${esc(r.title)}</b><small>${esc(r.detail || '')}</small></div>${r.fix ? `<button class="btn sm" data-ig-fix="${esc(r.fix.id)}">${esc(r.fix.label)}</button>` : ''}</div>`;
}
function integrityHtml() {
  const o = integLoad(), res = Array.isArray(o.results) ? o.results : null, bad = res ? res.filter(r => r.level === 'bad').length : 0, warn = res ? res.filter(r => r.level === 'warn').length : 0;
  const head = !res ? 'Not checked yet' : bad ? plural(bad, 'thing') + ' need attention' : warn ? plural(warn, 'thing') + ' to look at' : 'Everything checks out', lvl = !res ? 'idle' : bad ? 'bad' : warn ? 'warn' : 'ok';
  const cnt = typeof dataCountsText === 'function' ? dataCountsText() : '', runs = (o.runs || []).slice(0, 6);
  return `<div class="ig"><div class="ig-top ig-${lvl}"><span class="ig-i" aria-hidden="true">${ic(lvl === 'ok' ? 'check-circle' : lvl === 'idle' ? 'shield' : 'alert', 26)}</span><div><b>${esc(head)}</b><small>${o.at ? 'Last checked ' + esc(ago(o.at)) : 'Run a check to see whether your data is complete and safe.'}</small></div><button class="btn pri" data-ig-run>${ic('refresh', 15)} Check my data now</button></div>`
    + `<div class="ig-list" id="ig-list" aria-live="polite">${res ? res.map(integRowHtml).join('') : ''}</div>`
    + `<div class="mrow tight"><label class="chkl"><input type="checkbox" data-ig-auto${o.auto === false ? '' : ' checked'}> Check my data automatically once a day (and say so only if something needs a look)</label></div>`
    + `<div class="ig-act"><button class="btn sm" data-ig-fix="backup">${ic('shield', 14)} Make a restore point</button><button class="btn sm" data-ig-report>${ic('download', 14)} Download a report</button><button class="btn sm" data-ig-open="backups">Backups &amp; restore…</button></div>`
    + `<h4 class="mh">What is here</h4><p class="hint">${esc(cnt)}. Version ${esc(APP_VERSION)}. Nothing in this report contains the text of your tasks or notes.</p>`
    + (runs.length ? `<details class="ig-runs"><summary>Recent checks</summary>${runs.map(r => `<div class="ig-run"><span>${esc(new Date(r.at).toLocaleString())}</span><span>${r.bad ? plural(r.bad, 'problem') : r.warn ? plural(r.warn, 'thing') + ' to look at' : 'all fine'}</span></div>`).join('')}</details>` : '')
    + `<details class="ig-runs"><summary>What is checked</summary><p class="hint">The copy saved on this device against what you see · every record complete and listed once · tasks pointing at lists, slots and classes that exist · attached files present · counts against the highest this device has seen and against the newest restore point · restore points present, recent and readable · encryption working (a sealed test value is opened again) · sync connected · the browser’s room and its promise to keep your data · no record dated in the future. A check only reads; a repair makes a restore point first.</p></details></div>`;
}
async function integRun(m) {
  const list = $('#ig-list', m), btn = $('[data-ig-run]', m); if (btn) { btn.disabled = true; btn.classList.add('busy'); }
  let R = []; try { R = await integChecks(); } catch (e) { logE('integrity', 'the check failed', { err: e }); toast('The check could not finish: ' + (e.message || e)); }
  if (btn) { btn.disabled = false; btn.classList.remove('busy'); }
  setPanelRefresh('integrity'); return R;
}
async function integReport() {
  const o = integLoad(); if (!o.results) await integChecks(); const o2 = integLoad();
  const rep = { app: 'OpenTick', version: APP_VERSION, at: new Date().toISOString(), counts: dataCounts(), collections: Object.fromEntries(INTEG_COLLS.map(([c]) => [c, integCount(c)])), highest: o2.peak || {}, fingerprint: String(fingerprint(snapshot())), encryption: { on: vaultOn(), locked: !!Vault.locked, scopes: Vault.cfg ? Object.keys(Vault.cfg.scopes || {}).filter(vaultScope) : [] }, sync: { connected: !!Sync.on, provider: Sync.on ? Sync.cfg.provider : null, last: Sync.cfg.last || null, state: Sync.state }, checks: (o2.results || []).map(r => ({ id: r.id, level: r.level, title: r.title, detail: r.detail })), runs: o2.runs || [] };
  await saveBlob('opentick-integrity-report.json', new Blob([JSON.stringify(rep, null, 2)], { type: 'application/json' }));
}
// once a day, a minute or so after start: quiet unless something needs a look
async function integrityAuto() {
  try {
    if (typeof WIDGET !== 'undefined' && WIDGET) return; if (Vault.locked) return;
    const o = integLoad(); if (o.auto === false || (o.at && Date.now() - o.at < 20 * 36e5)) return;
    const R = await integChecks(), attention = R.filter(r => r.level !== 'ok');
    if (attention.length) toast(attention.some(r => r.level === 'bad') ? 'Your data check found a problem' : 'Your data check has something to look at', { label: 'Open', fn: () => openSettings('integrity') });
  } catch (e) { /* a check never gets in the way */ }
}
function integrityPanel() {
  // what used to be this page's own content: History's settings and the Danger zone, below the check
  setPanel({ tab: 'integrity', id: 'integ-hist', order: 20, title: '', html: () => (typeof historySettingsHtml === 'function' ? historySettingsHtml() : '') });
  setPanel({ tab: 'integrity', id: 'integ-danger', order: 30, title: 'Danger zone', html: () => `<div class="dgrid"><button class="dz" data-m="wipe">${ic('trash', 18)}<span><b>Delete everything…</b><small>Tasks, lists, notes, habits and more · asks first</small></span></button></div>` });
  setPanel({
    tab: 'integrity', id: 'integrity', order: 1, title: '', html: integrityHtml,
    onClick(e, m) {
      if (e.target.closest('[data-ig-run]')) { integRun(m); return true; }
      const f = e.target.closest('[data-ig-fix]');
      if (f) { const id = f.dataset.igFix, fn = INTEG_FIX[id]; if (!fn) return true; f.disabled = true; fn().then(async msg => { toast(msg); if (typeof histNote === 'function' && ['structure', 'links', 'clock'].includes(id)) histNote('edit', 'Data repaired: ' + msg.replace(/\s*A restore point was made first\./, ''), 'app'); await integRun(m); }).catch(err => { f.disabled = false; toast('That did not work: ' + (err.message || err)); }); return true; }
      if (e.target.closest('[data-ig-report]')) { integReport().catch(err => toast('Could not make the report: ' + (err.message || err))); return true; }
      const op = e.target.closest('[data-ig-open]'); if (op) { const tab = op.dataset.igOpen; const t = $(`.set-n [data-tab="${tab}"], .set-n [data-t="${tab}"]`, m); if (t) t.click(); else openSettings(tab); return true; }
      return false;
    },
    onChange(e) { if (e.target.matches && e.target.matches('[data-ig-auto]')) { const o = integLoad(); o.auto = e.target.checked; integStore(o); return true; } return false; },
  });
}
SET_REG.push(integrityPanel);
