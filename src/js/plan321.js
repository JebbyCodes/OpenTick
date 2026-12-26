/* The 3-2-1 plan (0.12.0): more than one place for your backups, and a check that the places are really independent.
   The rule (US-CERT / CISA, NIST SP 800-209, BSI 200-4): 3 copies of your data, on 2 kinds of storage, with 1 of them somewhere else (and, against ransomware, at least one
   that cannot be changed or deleted from the device). OpenTick's automatic backup (backup.js) makes one file on a schedule and puts it in a MAIN place. This file adds EXTRA places:
   after the main backup has been written and checked, the very same file (same bytes, same SHA-256) is copied to every extra place, read back from there and checked again.

   What each extra place is for (its ROLE):
   • Backup   keeps its own versions: the newest N (as many as the main place, or 10 / 30 / 50 / 100), and only OpenTick's own backup files are ever deleted there.
   • Mirror   keeps the same newest files as the main place, as a sync would. It is NOT counted as a backup: a bad edit or a deletion that reaches the main place reaches it too.
   • Archive  adds at most one copy a month and never deletes any. For "I can go back a year".
   "Backup of a backup" and "backup that is synced to another provider" are these: every file goes to every place, and "Copy newest now" fills a new place from the main one.

   The check (planCheck) is plain arithmetic over what this device knows, and says so:
   • copies: the live data + every place that really holds a recent, error-free backup or archive (a mirror does not count) → needs 3
   • kinds of storage: this device / a drive or NAS / a cloud or remote server (declared per place, with a sensible default) → needs 2
   • off-site: at least one such copy is at a cloud or remote server → needs 1
   and it warns about: a mirror standing in for a backup; a place that shares an account with your sync (one stolen login reaches both); unencrypted copies that leave the device;
   a place that failed or has not received a copy for a long time; a place that has never been restore-tested (or not for 30 days); no copy marked immutable.
   "Immutable" is something YOU declare (object lock / WORM bucket, a drive that is unplugged): OpenTick cannot see it, so it never claims it.

   Everything about the plan is this device's own (localStorage 'opentick.plan.v1', no secrets): never in S, an export, a sync file or a backup. A failed extra place never fails the main backup
   or deletes anything; it is retried later with growing waits (15 min, 30, 60, then hourly). Honest limits: one connection per kind of place (one WebDAV server, one S3 bucket, one folder,
   one Google / Microsoft / Dropbox account); a copy is made only while OpenTick runs; no bandwidth limit or resumable upload (backup files are small and are sent in one request);
   sync itself still talks to one provider at a time (extra places receive backups, not live sync). */
const PLAN_KEY = 'opentick.plan.v1';
const PLAN = { busy: false };
const PLAN_DESTS = ['app', 'folder', 'gdrive', 'onedrive', 'dropbox', 'webdav', 's3'];
const PLAN_ROLES = [['backup', 'Backup: its own versions'], ['mirror', 'Mirror: the same files as the main place'], ['archive', 'Archive: one a month, kept for good']];
const PLAN_ROLE_NAME = { backup: 'Backup', mirror: 'Mirror', archive: 'Archive' };
const PLAN_MEDIA = [['device', 'This device'], ['near', 'A drive or NAS in the same place'], ['away', 'Elsewhere: cloud or a remote server']];
const PLAN_MEDIA_NAME = { device: 'this device', near: 'a drive or NAS', away: 'cloud or remote server' };
const PLAN_KEEP = [[0, 'as many as the main place'], [10, 'the last 10'], [30, 'the last 30'], [50, 'the last 50'], [100, 'the last 100']];
const PLAN_TEST_DAYS = 30;

function planNorm(o) {
  const d = o && typeof o === 'object' ? o : {}, num = v => (+v > 0 ? +v : 0), str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
  const seen = new Set(), extra = (Array.isArray(d.extra) ? d.extra : []).filter(t => t && PLAN_DESTS.includes(t.dest) && !seen.has(t.dest) && seen.add(t.dest)).slice(0, 8).map(t => ({
    dest: t.dest, role: ['backup', 'mirror', 'archive'].includes(t.role) ? t.role : 'backup', keep: [0, 10, 30, 50, 100].includes(+t.keep) ? +t.keep : 0,
    last: num(t.last), src: str(t.src, 80), file: str(t.file, 80), hash: str(t.hash, 64), size: num(t.size), err: str(t.err, 300), fails: num(t.fails), next: num(t.next), tested: num(t.tested), testOk: !!t.testOk, testMsg: str(t.testMsg, 300),
  }));
  const meta = {}; for (const k of PLAN_DESTS) { const m = d.meta && d.meta[k]; if (m && typeof m === 'object') meta[k] = { media: ['device', 'near', 'away'].includes(m.media) ? m.media : '', immutable: !!m.immutable }; }
  const hist = (Array.isArray(d.hist) ? d.hist : []).slice(-30).map(h => ({ t: num(h && h.t), ok: !!(h && h.ok), file: str(h && h.file, 80), kind: str(h && h.kind, 12), results: (Array.isArray(h && h.results) ? h.results : []).slice(0, 10).map(r => ({ dest: str(r && r.dest, 12), ok: !!(r && r.ok), err: str(r && r.err, 160), skipped: str(r && r.skipped, 80) })) }));
  return { v: 1, extra, meta, hist };
}
const planState = () => { try { return planNorm(JSON.parse(localStorage.getItem(PLAN_KEY))); } catch (e) { return planNorm(null); } };
function planSave(st) { try { localStorage.setItem(PLAN_KEY, JSON.stringify(planNorm(st))); } catch (e) { /* storage full: the next run says so */ } }
function planEdit(fn) { const st = planState(); fn(st); planSave(st); return planState(); }
const planExtras = () => { const p = bkCfg().dest; return planState().extra.filter(t => t.dest !== p && BK_DEST[t.dest]); };

function planMediaDefault(dest) {
  if (dest === 'app' || dest === 'folder') return 'device'; // an external drive or a NAS share is declared by the person
  if (dest === 'webdav' || dest === 's3') { const c = bksCfg()[dest]; let h = ''; try { h = new URL(dest === 'webdav' ? c.url : c.endpoint).hostname; } catch (e) { /* not set up */ } return h && bksPrivateHost(h) ? 'near' : 'away'; }
  return 'away';
}
const planMetaOf = (dest, st = planState()) => { const m = st.meta[dest] || {}; return { media: m.media || planMediaDefault(dest), immutable: !!m.immutable }; };
const planHost = u => { try { return new URL(u).host.toLowerCase(); } catch (e) { return ''; } };
// who owns the login a place uses, so two places that one stolen login reaches can be told apart from independent ones
function planAccount(dest) {
  if (dest === 'webdav') { const c = bksCfg().webdav; return 'webdav:' + planHost(c.url) + '|' + c.user; }
  if (dest === 's3') { const c = bksCfg().s3; return 's3:' + planHost(c.endpoint) + '|' + c.access; }
  if (dest === 'app') return 'app'; if (dest === 'folder') { const c = bkLocal(); return 'folder:' + (c.dir || c.dirName); }
  return dest + ':' + (typeof clCfg === 'function' ? clCfg(dest).acct || '' : '');
}
function planSyncAccount() {
  try {
    if (typeof Sync === 'undefined' || !Sync.on) return null; const c = Sync.cfg || {};
    if (c.provider === 'webdav' && c.webdav) return { key: 'webdav:' + planHost(c.webdav.url) + '|' + (c.webdav.user || ''), what: 'your sync (WebDAV)' };
    if (c.provider === 's3' && c.s3) return { key: 's3:' + planHost(c.s3.endpoint) + '|' + (c.s3.access || ''), what: 'your sync (S3)' };
  } catch (e) { /* no sync */ }
  return null;
}

// the places of the plan, main first: what this device knows about each
function planRows() {
  const bl = bkLocal(), c = bkCfg(), st = planState(), out = [];
  if (c.dest && c.dest !== 'none' && BK_DEST[c.dest]) { const P = BK_DEST[c.dest]; out.push({ dest: c.dest, primary: true, role: 'backup', keep: 0, label: P.label, ...planMetaOf(c.dest, st), connected: P.connected(), last: bl.last, err: bl.err, fails: bl.fails, next: bl.next, tested: bl.tested, testOk: bl.testOk, testMsg: bl.testMsg, file: bl.file, size: bl.size, hash: bl.hash, on: !!bl.on }); }
  for (const t of planExtras()) out.push({ ...t, primary: false, label: BK_DEST[t.dest].label, ...planMetaOf(t.dest, st), connected: BK_DEST[t.dest].connected(), on: !!bl.on });
  for (const r of out) r.good = !!(r.connected && r.last && !r.err && r.on);
  return out;
}

/* ---------- the check (pure over planRows(); tested) ---------- */
function planCheck(rows = planRows(), now = Date.now()) {
  const items = [], add = (id, level, text) => items.push({ id, level, text }), freq = bkEvery(), D = 86400e3;
  if (!rows.length) { add('none', 'bad', 'No place for backups is set up yet, so your data exists once.'); return { ok: false, copies: 1, media: ['device'], offsite: 0, immutable: 0, items }; }
  const real = rows.filter(r => r.good && r.role !== 'mirror'), copies = 1 + real.length, media = new Set(['device']); for (const r of real) media.add(r.media);
  const away = real.filter(r => r.media === 'away'), imm = real.filter(r => r.immutable), mk = k => PLAN_MEDIA_NAME[k];
  add('copies', copies >= 3 ? 'ok' : 'bad', copies >= 3 ? `${copies} copies: your live data and ${real.length} backup${real.length === 1 ? '' : 's'}.` : `${copies === 1 ? 'Only 1 copy' : 'Only ' + copies + ' copies'} of your data (the rule asks for 3): your live data and ${real.length ? real.length + ' backup' : 'no backup that has worked yet'}. Add another place.`);
  add('media', media.size >= 2 ? 'ok' : 'bad', media.size >= 2 ? `${media.size} kinds of storage: ${[...media].map(mk).join(', ')}.` : 'Every copy is on the same kind of storage, so one failure of it takes them all. Add a drive or NAS, or a cloud or server copy.');
  add('offsite', away.length ? 'ok' : 'bad', away.length ? `${away.length} copy${away.length === 1 ? ' is' : ' are'} off-site (a cloud or remote server).` : 'No copy is off-site. A fire, a theft or a flood where your device is would take every copy with it. Add a cloud account or a server somewhere else.');
  const sy = planSyncAccount();
  for (const r of rows) {
    const nm = r.label + (r.primary ? ' (main place)' : '');
    if (r.role === 'mirror') add('mirror:' + r.dest, 'warn', `${nm} is a mirror. It follows the main place, including a bad edit or a deletion that reaches it, so it is not counted as a backup copy.`);
    if (!r.connected) add('conn:' + r.dest, 'warn', `${nm} is not connected, so nothing is being copied there.`);
    else if (r.err) add('err:' + r.dest, 'bad', `${nm}: the last copy failed: ${r.err}`);
    else if (!r.last) add('wait:' + r.dest, 'warn', `${nm} has not received a copy yet.`);
    else if (r.on && now - r.last > (r.role === 'archive' ? 40 * D : 3 * freq + D)) add('stale:' + r.dest, 'warn', `${nm} has not received a new backup since ${bkWhen(r.last)}.`);
    if (r.good && r.role !== 'mirror') {
      if (!r.tested) add('test:' + r.dest, 'warn', `${nm} has never had a restore test. A backup nobody has opened is a hope, not a backup. Press “Test restore”.`);
      else if (!r.testOk) add('test:' + r.dest, 'bad', `The last restore test of ${nm} did not pass: ${r.testMsg || ''}`);
      else if (now - r.tested > PLAN_TEST_DAYS * D) add('test:' + r.dest, 'warn', `The last restore test of ${nm} was more than ${PLAN_TEST_DAYS} days ago.`);
    }
    if (sy && planAccount(r.dest) === sy.key) add('shared:' + r.dest, 'warn', `${nm} uses the same server and login as ${sy.what}. One stolen or locked login would reach both, so they are not independent.`);
    if (r.media === 'away' && !vaultScope('backup')) add('plain:' + r.dest, 'warn', `Copies sent to ${nm} are not encrypted (Backups encryption is off), so the service could read them.`);
  }
  if (!imm.length) add('immutable', 'warn', 'No copy is marked as immutable or offline. CISA and NIST advise keeping at least one copy that ransomware or a stolen login cannot change or delete: a bucket with object lock, a write-once store, or a drive that is unplugged. Mark one below if you have set that up; OpenTick cannot see it.');
  return { ok: copies >= 3 && media.size >= 2 && away.length >= 1, copies, media: [...media], offsite: away.length, immutable: imm.length, items };
}

/* ---------- copying ---------- */
const planMonth = n => { const t = backupNameTime(n); return t == null ? '' : new Date(t).toISOString().slice(0, 7); };
async function planWithLock(fn) { if (BK.busy || !bkLock()) return null; BK.busy = true; bkPaint(); try { return await fn(); } finally { BK.busy = false; bkUnlock(); bkPaint(); } }
function planHist(file, results, kind) {
  planEdit(st => { st.hist.push({ t: Date.now(), ok: results.every(r => r.ok), file, kind: kind || '', results: results.map(r => ({ dest: r.dest, ok: r.ok, err: r.err || '', skipped: r.skipped || '' })) }); st.hist = st.hist.slice(-30); });
}
// send one file to one place and check that it arrived whole. → { name, size, warn } | { skipped }. Throws bkErr.
async function planSendTo(t, Q, name, text, hash, sealed) {
  if (!Q.connected()) throw bkErr('nodir', 'Not connected.');
  if (!sealed && Q.needsEncryption && !bkLocal().plainOk) throw bkErr('cfg', 'Copies sent to this place must be encrypted before they leave your device. Turn on encryption for Backups, or confirm unencrypted copies for it.');
  await Q.ready(false);
  let have = await Q.list(); const bytes = bkBytes(text).length;
  if (t.role === 'archive') { const mo = planMonth(name); if (mo && have.some(f => BK_RE.test(f.name) && planMonth(f.name) === mo)) return { skipped: 'This month’s archive copy is already there.' }; }
  let nm = name; const same = have.find(f => f.name === nm);
  if (same) { let h2 = ''; try { h2 = await sha256hex(await Q.get(same)); } catch (e) { h2 = ''; } if (h2 === hash) return { name: nm, size: bytes, warn: '' }; for (let i = 0; i < 60 && have.some(f => f.name === nm); i++) nm = backupName(backupNameTime(nm) + 1000, sealed); } // a different file with that name: ours gets the next free second
  const r = await Q.put(nm, text);
  have = await Q.list(); const it = have.find(f => f.name === nm); let back = ''; if (it) { try { back = await Q.get(it); } catch (e) { back = ''; } }
  if (!it || await sha256hex(back) !== hash) { if (it) { try { await Q.del(it); } catch (e) { /* it may not exist */ } } throw bkErr('io', 'The copy that arrived did not match what was sent (its checksum differs, or it could not be read back), so it was removed. The earlier copies there are untouched.'); }
  const warn = t.role === 'archive' ? '' : await bkPrune(Q, have, t.keep || bkCfg().keep);
  return { name: nm, size: (r && r.size) || bytes, warn };
}
async function planRunTarget(t, text, srcName, hash, sealed) {
  const Q = BK_DEST[t.dest], now = Date.now(), set = f => planEdit(st => { const x = st.extra.find(y => y.dest === t.dest); if (x) f(x); });
  try {
    const r = await planSendTo(t, Q, srcName, text, hash, sealed);
    if (r.skipped) { set(x => { x.src = srcName; x.err = ''; x.fails = 0; x.next = 0; if (!x.last) x.last = Date.now(); }); return { dest: t.dest, ok: true, skipped: r.skipped }; }
    set(x => { Object.assign(x, { last: Date.now(), src: srcName, file: r.name, hash, size: r.size, err: '', fails: 0, next: 0 }); });
    logI('backup', 'copied to another place', { dest: t.dest, role: t.role, bytes: r.size, verified: true });
    return { dest: t.dest, ok: true, warn: r.warn || '' };
  } catch (e) {
    const kind = (e && e.bk) || 'io', msg = String((e && e.message) || e).slice(0, 300), fails = t.fails + 1;
    set(x => { x.err = msg; x.fails = fails; x.next = now + (kind === 'perm' || kind === 'locked' ? 15 * 60e3 : bkBackoff(fails)); });
    (kind === 'io' ? logE : logW)('backup', 'copy to another place failed', { dest: t.dest, role: t.role, kind, fails, reason: kind === 'io' ? '' : msg, err: kind === 'io' ? e : null });
    if (typeof nfEmit === 'function') nfEmit('backup-failed', { dest: t.dest, where: 'extra', reason: msg });
    return { dest: t.dest, ok: false, err: msg };
  }
}
// the main backup was just written and checked: the same file to every other place
async function planFanOut(o) {
  const T = planExtras(), res = { total: T.length, ok: 0, failed: 0, results: [] }; if (!T.length) return res;
  PLAN.busy = true;
  try {
    for (const t of T) { const r = await planRunTarget(t, o.built.text, o.name, o.hash, o.built.sealed); res.results.push(r); if (r.ok) res.ok++; else res.failed++; }
    planHist(o.name, [{ dest: bkCfg().dest, ok: true }, ...res.results]);
    for (const t of planExtras()) if (t.last && !t.err && t.role !== 'mirror' && Date.now() - t.tested > 7 * 86400e3) { try { await planDrill(t, true); } catch (e) { /* it records its own result */ } } // a restore drill about once a week
  } finally { PLAN.busy = false; }
  return res;
}
// places that have not got the newest main backup (a place just added, one that failed, one that was offline): copy it from the main place. o.only / o.force: one place, now.
async function planCatchUp(P, c, o = {}) {
  if (PLAN.busy || !c.file) return null; const now = Date.now();
  let T = planExtras().filter(t => BK_DEST[t.dest].connected() && t.src !== c.file && (o.force || t.next <= now)); if (o.only) T = T.filter(t => t.dest === o.only);
  if (!T.length) return null;
  PLAN.busy = true;
  try {
    const it = (await P.list()).find(f => f.name === c.file); if (!it) return null;
    const text = await P.get(it), hash = await sha256hex(text), sealed = /-encrypted\.json$/.test(c.file), results = [];
    for (const t of T) results.push(await planRunTarget(t, text, c.file, hash, sealed));
    planHist(c.file, results, 'catch-up'); return results;
  } catch (e) { logW('backup', 'the other places could not be brought up to date', { reason: String((e && e.message) || e).slice(0, 160) }); return null; }
  finally { PLAN.busy = false; }
}
async function planTick() {
  const c = bkCfg(), P = BK_DEST[c.dest]; if (!c.on || !P || !P.connected() || !c.file || PLAN.busy || BK.busy || Vault.locked) return;
  if (!planExtras().some(t => BK_DEST[t.dest].connected() && t.src !== c.file && t.next <= Date.now())) return;
  await planWithLock(() => planCatchUp(P, c));
}
async function planDrill(t, silent) {
  const r = await backupRestoreTest({ silent: !!silent, P: BK_DEST[t.dest], record: false, expect: { file: t.file, hash: t.hash }, destKey: t.dest });
  planEdit(st => { const x = st.extra.find(y => y.dest === t.dest); if (x) Object.assign(x, { tested: Date.now(), testOk: !!(r.ok && !r.partial), testMsg: String(r.msg || '').slice(0, 300) }); });
  return r;
}
async function planTest(dest) {
  if (dest === bkCfg().dest) return backupRestoreTest({});
  const t = planExtras().find(x => x.dest === dest); if (!t) return { ok: false, msg: 'That place is not in the plan.' };
  const r = await planDrill(t, false); bkPaint(); return r;
}
// what the next run would do, without doing it (it only LOOKS at each place)
async function planDry() {
  const c = bkCfg(), sealed = vaultScope('backup'), name = backupName(Date.now(), sealed), out = [];
  for (const r of planRows()) {
    const Q = BK_DEST[r.dest], row = { dest: r.dest, label: r.label, role: r.role, primary: r.primary, name, actions: [], problems: [] };
    if (!Q.connected()) { row.problems.push('Not connected, so nothing would be copied here.'); out.push(row); continue; }
    if (!sealed && Q.needsEncryption && !bkLocal().plainOk) row.problems.push('Would not run: copies sent here must be encrypted first.');
    if (sealed && (Vault.locked || !Vault.key)) row.problems.push('Would not run until encryption is unlocked.');
    try {
      const mine = (await Q.list()).filter(f => BK_RE.test(f.name));
      if (r.role === 'archive') row.actions.push(mine.some(f => planMonth(f.name) === planMonth(name)) ? 'Would skip: this month’s archive copy is already there.' : `Would add ${name} and keep it for good.`);
      else { const keep = r.primary ? c.keep : (r.keep || c.keep), del = Math.max(0, mine.length + 1 - Math.max(1, keep)); row.actions.push(`Would add ${name}.`); row.actions.push(del ? `Would delete the ${del} oldest backup${del === 1 ? '' : 's'} (keeping ${keep}).` : `Would keep all ${mine.length + 1} (the limit is ${keep}).`); }
    } catch (e) { row.problems.push('Could not look there: ' + String((e && e.message) || e).slice(0, 160)); }
    out.push(row);
  }
  return out;
}
async function planAdopt(dest) {
  BK.adding = '';
  if (!BK_DEST[dest]) { bkPaint(); return 'That place is not available here.'; }
  if (dest === bkCfg().dest) { bkPaint(); return 'That is already the main place.'; }
  if (!BK_DEST[dest].connected()) { bkPaint(); return 'That place is not connected yet.'; }
  planEdit(st => { if (!st.extra.some(t => t.dest === dest)) st.extra.push({ dest, role: 'backup', keep: 0 }); });
  logI('backup', 'a place was added to the 3-2-1 plan', { dest });
  const c = bkCfg(), P = BK_DEST[c.dest]; let msg = `${BK_DEST[dest].label} added.`;
  if (c.on && P && P.connected() && c.file) { const r = await planWithLock(() => planCatchUp(P, c, { only: dest, force: true })), x = r && r.find(y => y.dest === dest); msg += x ? (x.ok ? ' The newest backup was copied there and checked.' : ' The first copy failed: ' + x.err.slice(0, 90)) : ' It gets the next backup.'; }
  else msg += ' It gets the next backup.';
  bkPaint(); return msg;
}
function planRemove(dest) { planEdit(st => { st.extra = st.extra.filter(t => t.dest !== dest); }); if (BK.adding === dest) BK.adding = ''; bkPaint(); }

/* ---------- settings ---------- */
const planWhere = r => { const P = BK_DEST[r.dest]; try { return P.where ? P.where() : ''; } catch (e) { return ''; } };
function planStatus(r) {
  if (!r.connected) return 'Not connected.';
  const out = [];
  out.push(r.last ? `Last copy: ${bkWhen(r.last)}${r.file ? ' · ' + r.file : ''}${r.size ? ' · ' + bkSize(r.size) : ''}${r.primary || r.hash ? ' · checksum verified' : ''}` : 'No copy yet.');
  if (r.tested) out.push(`Restore test ${r.testOk ? 'passed' : 'did not pass'} (${bkWhen(r.tested)})`);
  if (r.err && !r.primary) out.push(`Problem: ${r.err}${r.next ? ' · next try ' + bkWhen(r.next) : ''}`);
  return out.join(' · ');
}
const planAddable = () => { const used = new Set([bkCfg().dest, ...planExtras().map(t => t.dest)]); return PLAN_DESTS.filter(k => BK_DEST[k] && !used.has(k) && BK_DEST[k].support().ok); };
function planAddHtml() {
  const k = BK.adding, P = k && BK_DEST[k]; if (!P) return '';
  let body = '';
  if (k === 'app') body = '<p class="hint">Copies are kept inside OpenTick on this device. Nothing to set up.</p>';
  else if (k === 'folder') { const w = P.where(); body = `<div class="mrow tight"><span class="hint">${w ? 'Folder: <b>' + esc(w) + '</b>' : 'No folder chosen yet.'}</span><button class="btn sm" data-m="bk-pick">${ic('folder', 13)} ${w ? 'Change folder…' : 'Choose folder…'}</button></div>`; }
  else body = P.settingsHtml ? P.settingsHtml(bkLocal()) : '';
  return `<div class="plan-add" role="group" aria-label="Set up ${esc(P.label)}"><b>Setting up: ${esc(P.label)}</b>${body}<div class="mrow tight"><button class="btn pri sm" data-m="bk-plan-adopt"${P.connected() ? '' : ' disabled'}>Add this place</button><button class="btn sm" data-m="bk-plan-cancel">Cancel</button></div></div>`;
}
function planRowHtml(r) {
  const d = esc(r.dest), tag = r.primary ? 'Main place' : PLAN_ROLE_NAME[r.role], sel = (k, list, v) => `<select data-plan="${k}" data-dest="${d}" aria-label="${esc(r.label)}: ${k === 'media' ? 'kind of storage' : k === 'role' ? 'role' : 'how many to keep'}">${opts(list, v)}</select>`;
  return `<div class="plan-row" data-dest="${d}"><div class="plan-h"><b>${esc(r.label)}</b> <span class="plan-tag">${esc(tag)}</span></div>`
    + (planWhere(r) ? `<div class="hint plan-w">${esc(planWhere(r))}</div>` : '') + `<div class="hint plan-s">${esc(planStatus(r))}</div>`
    + `<div class="plan-f">` + (r.primary ? '' : `<label>Role${sel('role', PLAN_ROLES, r.role)}</label>`)
    + `<label>Kind of storage${sel('media', PLAN_MEDIA, r.media)}</label>`
    + (!r.primary && r.role === 'backup' ? `<label>Keep${sel('keep', PLAN_KEEP, r.keep)}</label>` : '') + '</div>'
    + `<label class="chkl plan-imm"><input type="checkbox" data-plan="immutable" data-dest="${d}"${r.immutable ? ' checked' : ''}> I have set this up so copies here cannot be changed or deleted (object lock, write-once, or an unplugged drive)</label>`
    + (r.primary ? '' : `<div class="mrow tight"><button class="btn sm" data-m="bk-plan-copy" data-dest="${d}"${r.connected && !BK.busy ? '' : ' disabled'}>Copy newest now</button><button class="btn sm" data-m="bk-plan-test" data-dest="${d}"${r.connected && r.last ? '' : ' disabled'}>Test restore</button><button class="btn sm" data-m="bk-plan-remove" data-dest="${d}">Remove</button></div>`) + '</div>';
}
function planHistHtml() {
  const h = planState().hist.slice(-6).reverse(); if (!h.length) return '';
  const nm = d => (BK_DEST[d] ? BK_DEST[d].label : d);
  return `<details class="plan-hist"><summary>Recent copy jobs</summary><ul class="hint">${h.map(j => `<li>${esc(bkWhen(j.t))} · ${esc(j.file)}${j.kind ? ' (' + esc(j.kind) + ')' : ''}: ${j.results.map(r => esc(nm(r.dest)) + (r.ok ? (r.skipped ? ' skipped' : ' ✓') : ' ✗ ' + esc(r.err.slice(0, 80)))).join(' · ')}</li>`).join('')}</ul></details>`;
}
function planHtml(c) {
  const main = BK_DEST[c.dest];
  let h = '<div class="bk-plan" id="bkplan"><h4 class="mh">More copies: the 3-2-1 plan</h4><p class="hint">A backup in one place is one fire, one theft or one hacked account away from being lost with everything else. The 3-2-1 rule asks for <b>3</b> copies of your data, on <b>2</b> kinds of storage, with <b>1</b> of them somewhere else. Add places here: every backup is copied to each of them, read back and checked.</p>';
  if (!main) return h + '<p class="hint">Choose where backups go first (above); more places can be added after that.</p></div>';
  const rows = planRows(), chk = planCheck(rows), mark = { ok: 'Met', warn: 'Note', bad: 'Not met' };
  h += `<p class="plan-verdict ${chk.ok ? 'ok' : 'bad'}" role="status" aria-live="polite"><b>${chk.ok ? '3-2-1 is met' : '3-2-1 is not met yet'}</b> · ${chk.copies} of 3 copies · ${chk.media.length} of 2 kinds of storage · ${Math.min(1, chk.offsite)} of 1 off-site</p>`
    + `<ul class="plan-list">${chk.items.map(i => `<li class="plan-${i.level}"><b>${i.level === 'bad' && /^(err|test)/.test(i.id) ? 'Problem' : mark[i.level]}:</b> ${esc(i.text)}</li>`).join('')}</ul>`
    + rows.map(planRowHtml).join('')
    + (!vaultScope('backup') && rows.some(r => BK_DEST[r.dest].needsEncryption) ? `<label class="chkl plan-plain"><input type="checkbox" data-bks="plainok" data-kind="plan"${bkLocal().plainOk ? ' checked' : ''}> Let unencrypted backups leave this device for cloud and server places. Better: turn on encryption for Backups (Data &amp; sync), so these places only ever hold files they cannot read.</label>` : '')
    + planAddHtml();
  const addable = planAddable();
  if (!BK.adding) h += `<div class="mrow tight"><label>Add a place<select data-plan="add" aria-label="Add a place for copies"><option value="">Choose…</option>${addable.map(k => `<option value="${k}">${esc(BK_DEST[k].label)}</option>`).join('')}</select></label><button class="btn sm" data-m="bk-plan-dry"${rows.length ? '' : ' disabled'}>Dry run: show what the next backup would do</button></div>`;
  h += '<div id="plan-dry" aria-live="polite"></div>' + planHistHtml()
    + '<details class="bk-limits"><summary>What the plan can and cannot do</summary><ul class="hint"><li>Every backup file is copied, unchanged, to each place and read back to compare its checksum. A place that fails never stops the main backup, and is retried later.</li><li>A <b>mirror</b> is not a backup: it repeats what the main place has, including mistakes. It does not count towards the 3 copies.</li><li><b>Immutable</b> is your own statement. OpenTick cannot see whether a bucket has object lock or whether a drive is unplugged, so it does not claim it.</li><li>One place of each kind: one folder, one WebDAV server, one S3 bucket, one account each for Google Drive, OneDrive and Dropbox. Anything else (SFTP, FTP, other cloud apps) can be reached through a WebDAV or S3 gateway, or by letting a sync app such as Syncthing watch the backup folder.</li><li>Copies are made while OpenTick is open. There is no bandwidth limit or resumable upload: a backup is one small file sent in one request.</li><li>Sync still uses one provider at a time. Extra places get backups, not live sync.</li></ul></details></div>';
  return h;
}
function planChange(el) {
  const k = el.dataset.plan, dest = el.dataset.dest; if (!k) return false;
  if (k === 'add') { BK.adding = PLAN_DESTS.includes(el.value) && BK_DEST[el.value] ? el.value : ''; bkPaint(); return true; }
  if (!PLAN_DESTS.includes(dest)) return true;
  if (k === 'media') { planEdit(st => { st.meta[dest] = { ...(st.meta[dest] || {}), media: el.value }; }); bkPaint(); return true; }
  if (k === 'immutable') { planEdit(st => { st.meta[dest] = { ...(st.meta[dest] || {}), immutable: !!el.checked }; }); bkPaint(); return true; }
  if (k === 'role' || k === 'keep') { planEdit(st => { const t = st.extra.find(x => x.dest === dest); if (t) { if (k === 'role') t.role = el.value; else t.keep = +el.value; } }); bkPaint(); return true; }
  return true;
}
function planAct(a, b, m) {
  if (!/^bk-plan-/.test(a)) return false; const dest = b && b.dataset && b.dataset.dest;
  if (a === 'bk-plan-adopt') { (async () => { toast(await planAdopt(BK.adding)); })(); return true; }
  if (a === 'bk-plan-cancel') { BK.adding = ''; bkPaint(); return true; }
  if (a === 'bk-plan-copy') { (async () => { const c = bkCfg(), P = BK_DEST[c.dest]; if (!P || !c.file) { toast('There is no backup in the main place yet'); return; } toast('Copying the newest backup…'); const r = await planWithLock(() => planCatchUp(P, c, { only: dest, force: true })), x = r && r.find(y => y.dest === dest); toast(x ? (x.ok ? 'Copied and checked' : 'Copy failed: ' + x.err.slice(0, 90)) : 'Nothing to copy: that place already has the newest backup'); })(); return true; }
  if (a === 'bk-plan-test') { (async () => { toast('Testing the newest copy…'); const r = await planTest(dest); toast(r.ok ? 'That copy can be restored' : 'Restore test failed: ' + String(r.msg).slice(0, 100)); })(); return true; }
  if (a === 'bk-plan-remove') { (async () => { if (await askConfirm('Stop copying backups to this place? The copies already there stay where they are, and the connection is kept.', 'Remove')) { planRemove(dest); toast('Removed from the plan'); } })(); return true; }
  if (a === 'bk-plan-dry') { (async () => { const box = $('#plan-dry', m || document); if (!box) return; box.innerHTML = '<p class="hint">Looking…</p>'; const rows = await planDry(); box.innerHTML = `<div class="plan-dry"><b>Dry run: nothing was written or deleted</b>${rows.map(r => `<div><b>${esc(r.label)}</b> (${esc(r.primary ? 'main place' : PLAN_ROLE_NAME[r.role])})<ul class="hint">${[...r.actions, ...r.problems].map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`).join('')}</div>`; })(); return true; }
  return false;
}
// rows for the diagnostics report: no names, addresses or paths unless identifiers were asked for
function bpDiag(ids) {
  const rows = planRows(), chk = planCheck(rows), out = [];
  out.push(['plan321', '3-2-1 plan', rows.length ? (chk.ok ? 'met' : 'not met') : 'no backup place']);
  out.push(['planCounts', 'Copies · kinds of storage · off-site', `${chk.copies} · ${chk.media.length} · ${chk.offsite}`]);
  rows.forEach((r, i) => out.push(['place' + (i + 1), 'Backup place ' + (i + 1), `${r.dest} · ${r.primary ? 'main' : r.role} · ${r.media} · ${!r.connected ? 'not connected' : r.good ? 'ok' : r.err ? 'failing' : 'waiting'}${r.immutable ? ' · declared immutable' : ''}`]));
  for (const kind of ['webdav', 's3']) { const c = bksCfg()[kind]; if (c.ok) { out.push(['srv_' + kind, 'Backup server: ' + kind, c.caps ? bksCapsLine(c.caps).replace('Checked: ', '') : 'connected']); if (ids) out.push(['srvhost_' + kind, 'Backup server host: ' + kind, planHost(kind === 'webdav' ? c.url : c.endpoint)]); } }
  out.push(['credStore', 'Where server and notifier logins are kept', typeof secretWhere === 'function' ? secretWhere() : 'this device’s storage']);
  return out;
}
