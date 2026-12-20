/* OpenTick packembed: pack format 6 (0.11): PANELS drawn by OpenTick itself, and the place where every panel is put on a page (the sandbox for a pack's own code is packjs.js).
   An embed is a live part of the app inside a pack's page, for example the real Focus timer. The pack says WHAT to show in a few words of data; OpenTick draws it in the colours
   of the current theme and keeps it up to date. An embed shows nothing the pack has not been allowed to see: it asks the same questions as the pack API (pkCan: deny by default,
   the fields the person allowed) and, when the answer is no, shows the reason and a button to review the permissions instead. Buttons on it (start, pause, skip, reset) do what the
   pack API does, so they need the same permission and are written down in the pack's activity list.
     { type: 'focus.timer', controls: true, today: true }           the Focus timer: time left, a ring, Start / Pause, Skip, Reset, and today's sessions
     { type: 'records', target, fields: [..4], limit: 1..20, title }  a live list of records of a section, with the fields the pack may see
     { type: 'value', target, id, field, label, suffix }             one value of one record (a statistic, a setting, a count)
     { type: 'drawing', id | stencil, height }                       a drawing of the person's (needs "read in full" of Drawings) or a stencil from the pack's own kit
     { type: 'text', title, text }                                   some words
   Function declarations only where migrate() can reach them (pkeClean). */
function pkeClean(raw, say) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const T = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n), key = v => (/^[\w:.-]{1,60}$/.test(String(v == null ? '' : v)) ? String(v) : ''), type = String(raw.type || '');
  const num = (v, a, b, d) => { const n = Math.round(+v); return Number.isFinite(n) ? Math.max(a, Math.min(b, n)) : d; };
  if (type === 'focus.timer') return { type, controls: raw.controls !== false, today: raw.today !== false };
  if (type === 'records') { const target = key(raw.target); if (!target) { say('a list of records needs the section it shows (target)'); return null; } const fields = [...new Set((Array.isArray(raw.fields) ? raw.fields : []).map(key).filter(Boolean))].slice(0, 4); return { type, target, fields, limit: num(raw.limit, 1, 20, 8), title: T(raw.title, 60) }; }
  if (type === 'value') { const target = key(raw.target), id = key(raw.id), field = key(raw.field); if (!target || !id || !field) { say('a value needs target, id and field'); return null; } return { type, target, id, field, label: T(raw.label, 40), suffix: T(raw.suffix, 12) }; }
  if (type === 'drawing') { const id = key(raw.id), stencil = key(raw.stencil); if (!id && !stencil) { say('a drawing needs the id of a drawing or the id of a stencil of the pack'); return null; } return { type, ...(stencil && !id ? { stencil } : { id }), height: num(raw.height, 80, 600, 220) }; }
  if (type === 'text') { const text = T(raw.text, 600); if (!text) { say('a text embed needs some text'); return null; } return { type, title: T(raw.title, 60), text }; }
  say(`“${T(type, 24) || 'no type'}” is not an embed OpenTick has (focus.timer, records, value, drawing, text)`); return null;
}
const PKE_NAMES = { 'focus.timer': 'the Focus timer', records: 'a list of records', value: 'a value', drawing: 'a drawing', text: 'some text' };
// "shows the Focus timer, a list of records" for the pack's page
const pkeSummary = list => [...new Set((list || []).filter(p => p.embed).map(p => PKE_NAMES[p.embed.type]).filter(Boolean))].join(', ');

/* ---------- reading, the way the pack API reads (but without writing a line in the activity list for every refresh) ---------- */
// the allowed fields of one record: { ok, record, why, missing } (the fields that are not allowed are named in `missing`, never read)
function pkeRead(packId, target, id, want) {
  const real = saConcrete(packId, target) || target, ad = saAdapter(real); if (!ad) return { ok: false, why: 'That part of OpenTick is not here.' };
  const got = [], miss = []; let why = '';
  for (const f of want) { const g = pkCan(packId, target, 'view_record_summary', { fields: [f], recordId: id }); if (g.ok) got.push(f); else { miss.push(f); why = why || g.why; } }
  if (!got.length) return { ok: false, why: why || 'You have not allowed this.', missing: miss };
  const r = ad.find(id); return { ok: true, record: r ? saGet(ad, r, got) : null, missing: miss };
}
function pkeTable(packId, target, fields, limit) {
  const real = saConcrete(packId, target) || target, ad = saAdapter(real); if (!ad) return { ok: false, why: 'That part of OpenTick is not here.' };
  const l = pkCan(packId, target, 'list_records', {}); if (!l.ok) return { ok: false, why: l.why };
  const want = fields.length ? fields : ['title'], g = pkCan(packId, target, 'view_record_summary', { fields: want }); if (!g.ok) return { ok: false, why: g.why };
  return { ok: true, rows: ad.list().slice(0, limit).map(r => ({ label: String(ad.label(r) || 'Untitled'), ref: saRefParse(saRefMake(real, r.id)) ? saRefMake(real, r.id) : '', rec: saGet(ad, r, want) })), fields: want, ad };
}
const pkeNice = v => { if (v == null || v === '') return ''; if (typeof v === 'boolean') return v ? 'Yes' : 'No'; if (Array.isArray(v)) return v.map(pkeNice).filter(Boolean).join(', '); if (typeof v === 'object') return ''; const s = String(v), r = saRefParse(s); return r ? saLabel(r.target, r.id) || '(gone)' : s; };
const pkeMmss = n => { const s = Math.max(0, Math.round(+n || 0)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
const pkeDenied = (packId, why) => `<div class="pe-no"><span>${ic('shield', 15)} ${esc(why || 'You have not allowed this pack to show that.')}</span><button type="button" class="btn sm" data-act="pnperm" data-pk="${esc(packId)}">Review permissions</button></div>`;

/* ---------- drawing the embeds ---------- */
function pkeTimerParts(packId, e) {
  const r = pkeRead(packId, 'focus', 'timer', ['state', 'mode', 'seconds-left', 'total-seconds', 'running', 'sessions-today', 'minutes-today']); if (!r.ok) return { err: r.why };
  const t = r.record || {}; if (t['seconds-left'] == null || t['total-seconds'] == null) return { err: 'To show the timer, the pack needs to be allowed to see “seconds left” and “length of this period” of the Focus timer.' };
  const running = t.running != null ? !!t.running : t.state != null ? t.state === 'running' : null;
  const can = (f, v) => pkCan(packId, 'focus', 'update_specific_fields', { fields: [f], recordId: 'timer' }).ok;
  return { t, running, left: t['seconds-left'], total: Math.max(1, t['total-seconds']), mode: t.mode, ctl: e.controls !== false && running != null && can('running'), cmd: e.controls !== false && can('command') };
}
const PKE_MODE = { focus: 'Focus', short: 'Short break', long: 'Long break' };
function pkeTimerInner(p) {
  const C = 2 * Math.PI * 52, pr = Math.max(0, Math.min(1, 1 - p.left / p.total));
  return `<svg class="pe-ring" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52" class="pe-rb"/><circle cx="60" cy="60" r="52" class="pe-rf" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - pr)).toFixed(1)}" transform="rotate(-90 60 60)"/></svg>`
    + `<div class="pe-mid"><b class="pe-time" role="timer" aria-label="Time left">${pkeMmss(p.left)}</b><small class="pe-mode">${esc(PKE_MODE[p.mode] || '')}${p.running === false && p.left < p.total ? ' · paused' : ''}</small></div>`;
}
function pkeTimerHtml(packId, e) {
  const p = pkeTimerParts(packId, e); if (p.err) return pkeDenied(packId, p.err);
  const ctl = p.ctl || p.cmd ? `<div class="pe-ctl">${p.ctl ? `<button type="button" class="btn pri" data-act="pketimer" data-pk="${esc(packId)}" data-op="toggle">${p.running ? 'Pause' : 'Start'}</button>` : ''}${p.cmd ? `<button type="button" class="btn" data-act="pketimer" data-pk="${esc(packId)}" data-op="skip">Skip</button><button type="button" class="btn" data-act="pketimer" data-pk="${esc(packId)}" data-op="reset">Reset</button>` : ''}</div>` : '';
  const day = e.today !== false && p.t['sessions-today'] != null ? `<small class="pe-day">${plural(p.t['sessions-today'], 'session')}${p.t['minutes-today'] != null ? ` · ${p.t['minutes-today']} min today` : ' today'}</small>` : '';
  return `<div class="pe-timer" data-pe="timer" data-pk="${esc(packId)}" data-ctl="${p.ctl ? 1 : 0}" data-cmd="${p.cmd ? 1 : 0}"><div class="pe-rw">${pkeTimerInner(p)}</div>${ctl}${day}</div>`;
}
function pkeRecordsHtml(packId, e) {
  const r = pkeTable(packId, e.target, e.fields, e.limit); if (!r.ok) return pkeDenied(packId, r.why);
  const name = (r.ad && r.ad.name) || e.target, rows = r.rows.map(x => { const vals = r.fields.filter(f => f !== 'title').map(f => pkeNice(x.rec[f])).filter(Boolean).join(' · '); return `<li>${x.ref ? `<button type="button" class="pe-row" data-act="srefopen" data-ref="${esc(x.ref)}"><b>${esc(x.label)}</b>${vals ? `<small>${esc(vals)}</small>` : ''}</button>` : `<span class="pe-row"><b>${esc(x.label)}</b>${vals ? `<small>${esc(vals)}</small>` : ''}</span>`}</li>`; }).join('');
  return `<div class="pe-rec" data-pe="records">${e.title ? `<h4>${esc(e.title)}</h4>` : ''}${rows ? `<ul>${rows}</ul>` : `<p class="hint">Nothing in ${esc(name)} yet.</p>`}</div>`;
}
function pkeValueHtml(packId, e) {
  const r = pkeRead(packId, e.target, e.id, [e.field]); if (!r.ok || (r.missing || []).length) return pkeDenied(packId, r.why || 'You have not allowed this pack to see that.');
  if (!r.record) return `<div class="pe-val"><b>–</b><small>${esc(e.label || '')}</small></div>`;
  const v = pkeNice(r.record[e.field]); return `<div class="pe-val" data-pe="value"><b>${esc(v === '' ? '–' : v)}${v !== '' && e.suffix ? `<span class="pe-sfx"> ${esc(e.suffix)}</span>` : ''}</b><small>${esc(e.label || e.field)}</small></div>`;
}
function pkeDrawingHtml(packId, e) {
  let d = null;
  if (e.stencil) d = typeof drFromStencil === 'function' ? drFromStencil(packId, e.stencil) : null;
  else { const g = pkCan(packId, 'drawings', 'view_record_details', { recordId: e.id }); if (!g.ok) return pkeDenied(packId, g.why); d = typeof drById === 'function' ? drById(e.id) : null; }
  if (!d) return `<p class="hint">That drawing is not here.</p>`;
  return `<div class="pe-draw" data-pe="drawing" style="--pe-h:${e.height || 220}px">${drSvgInline(d, { cls: 'pe-dw' })}</div>`;
}
function pkeHtml(packId, e) {
  try {
    return e.type === 'focus.timer' ? pkeTimerHtml(packId, e) : e.type === 'records' ? pkeRecordsHtml(packId, e) : e.type === 'value' ? pkeValueHtml(packId, e) : e.type === 'drawing' ? pkeDrawingHtml(packId, e)
      : e.type === 'text' ? `<div class="pe-txt">${e.title ? `<h4>${esc(e.title)}</h4>` : ''}<p>${esc(e.text)}</p></div>` : '';
  } catch (x) { return `<p class="hint">${ic('alert', 14)} This could not be shown.</p>`; }
}
// the running timers on the page: only what changes is touched (the text, the ring, the label of the button), so a click is never lost to a redraw
function pkeTick() {
  if (typeof document === 'undefined' || document.hidden) return;
  for (const el of document.querySelectorAll('.pe-timer[data-pk]')) {
    const packId = el.dataset.pk, p = pkeTimerParts(packId, { controls: true }); if (p.err) continue;
    if ((p.ctl ? 1 : 0) !== +el.dataset.ctl || (p.cmd ? 1 : 0) !== +el.dataset.cmd) { const h = pkeTimerHtml(packId, { controls: true, today: !!el.querySelector('.pe-day') }); const w = document.createElement('div'); w.innerHTML = h; if (w.firstChild) el.replaceWith(w.firstChild); continue; }
    const rw = el.querySelector('.pe-rw'); if (rw) { const key = pkeMmss(p.left) + '|' + p.mode + '|' + p.running + '|' + Math.round(p.total); if (rw.dataset.k !== key) { rw.dataset.k = key; rw.innerHTML = pkeTimerInner(p); } }
    const tb = el.querySelector('[data-op=toggle]'); if (tb && tb.textContent !== (p.running ? 'Pause' : 'Start')) tb.textContent = p.running ? 'Pause' : 'Start';
    const day = el.querySelector('.pe-day'); if (day && p.t['sessions-today'] != null) { const s = `${plural(p.t['sessions-today'], 'session')}${p.t['minutes-today'] != null ? ` · ${p.t['minutes-today']} min today` : ' today'}`; if (day.textContent !== s) day.textContent = s; }
  }
}

/* ---------- putting the panels on the pages ---------- */
// the panels that belong on the page being shown: [{ r (the pack's record), p (the panel) }]
function pkpnFor(page) {
  const out = [], sec = typeof csecOn === 'function' && csecOn(page) ? xsById(page) : null;
  for (const r of S.packs || []) {
    if (!r || !r.panels || (typeof pksState === 'function' ? pksState(r.packId) : r.state) !== 'installed') continue;
    for (const p of r.panels) if ((p.place.page && p.place.page === page && !sec) || (p.place.section && sec && sec.packId === r.packId && sec.pk === p.place.section)) out.push({ r, p });
  }
  return out;
}
function pkpnHost(r, p) {
  const code = pkjIsCode(p), run = code && pkjAllowed(r.packId, p);
  const head = `<header class="pn-h"><span class="pn-n">${ic(code ? 'code' : 'layers', 14)} <b>${esc(p.name)}</b></span><small>from ${esc(r.name)}</small><button type="button" class="ib sm" data-act="pnmenu" data-pk="${esc(r.packId)}" data-pn="${esc(p.id)}" title="About this panel" aria-label="About the panel ${esc(p.name)}">${ic('more', 14)}</button></header>`;
  const body = !code ? pkeHtml(r.packId, p.embed)
    : run ? `<div class="pn-fr" data-pn-frame></div>`
      : `<div class="pn-ask"><p>${ic('code', 15)} <b>${esc(p.name)}</b> runs code from the pack “${esc(r.name)}”. The code cannot reach the internet or anything of OpenTick except what the pack has been allowed to do. It does nothing until you turn it on, on this device.</p><div class="ct-acts"><button type="button" class="btn pri" data-act="pnrun" data-pk="${esc(r.packId)}" data-pn="${esc(p.id)}">Turn it on</button><button type="button" class="btn" data-act="pnperm" data-pk="${esc(r.packId)}">Review permissions</button></div></div>`;
  return `<section class="pn-host${code ? ' code' : ''}" data-pk="${esc(r.packId)}" data-pn="${esc(p.id)}" aria-label="${esc(p.name)}, from ${esc(r.name)}">${head}<div class="pn-b">${body}</div></section>`;
}
// called after a page was drawn (renderMain): adds the panels of this page above or below what is there
function pkpnMount() {
  if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return; const main = document.getElementById('main'); if (!main || !main.querySelector) return;
  pkjSweep(); const list = pkpnFor(U.page); if (!list.length) return;
  const body = main.querySelector('.body') || main, mk = html => { const w = document.createElement('div'); w.innerHTML = html; return w.firstChild; };
  const top = list.filter(x => x.p.place.at !== 'bottom'), bot = list.filter(x => x.p.place.at === 'bottom');
  const starts = [], wrap = (cls, items) => { const d = document.createElement('div'); d.className = 'pn-wrap ' + cls; for (const x of items) { const h = mk(pkpnHost(x.r, x.p)); if (h) { d.appendChild(h); const fr = h.querySelector('[data-pn-frame]'); if (fr) starts.push([fr, x.r, x.p]); } } return d; };
  if (top.length) body.insertBefore(wrap('top', top), body.firstChild); if (bot.length) body.appendChild(wrap('bottom', bot));
  for (const [fr, r, p] of starts) pkjStart(fr, r, p); // (a frame only gets a window once it is in the page, so the code starts last)
}
const PN_ACT = {
  pketimer: el => { const pk = el.dataset.pk, op = el.dataset.op, p = pkeTimerParts(pk, { controls: true }); if (p.err) return; const api = pkApi(pk); const r = op === 'toggle' ? api.update('focus', 'timer', { running: !p.running }) : api.update('focus', 'timer', { command: op === 'skip' ? 'skip' : 'reset' }); if (!r.ok) toast(r.why || 'That is not allowed.'); pkeTick(); },
  pnperm: el => { if (typeof pkpManager === 'function') pkpManager(el.dataset.pk, () => {}); },
  pnrun: el => { const r = pksRec(el.dataset.pk), p = r && (r.panels || []).find(x => x.id === el.dataset.pn); if (!p) return; pkjAllow(r.packId, p, true); sfx('tick'); renderMain(); },
  pnmenu: async el => {
    const r = pksRec(el.dataset.pk), p = r && (r.panels || []).find(x => x.id === el.dataset.pn); if (!p) return; const code = pkjIsCode(p), on = code && pkjAllowed(r.packId, p);
    const items = [{ label: 'Review what ' + r.name + ' may do' }]; if (code) items.push(on ? { label: 'Stop its code on this device' } : { label: 'Turn its code on' });
    const i = await askMenu(`${p.name}: a panel of ${r.name}${code ? ' (runs its own code)' : ''}`, items); if (i == null) return;
    if (i === 0 && typeof pkpManager === 'function') pkpManager(r.packId, () => {}); else if (i === 1) { pkjAllow(r.packId, p, !on); renderMain(); }
  },
};
if (typeof document !== 'undefined' && typeof setInterval === 'function') { const h = setInterval(() => { try { pkeTick(); } catch (e) { /* the next tick */ } }, 500); if (h && h.unref) h.unref(); }

/* ---------- Settings → Sections & packs: the panels of each pack, in one place ---------- */
SET_REG.push(() => setPanel({
  tab: 'sections', id: 'pnl', order: 62, title: 'Pack panels',
  html: () => {
    const rows = []; for (const r of S.packs || []) for (const p of r.panels || []) { const code = pkjIsCode(p), on = code && pkjAllowed(r.packId, p), st = pksState(r.packId); rows.push(`<div class="pk-r"><span class="pk-n"><b>${esc(p.name)}</b><small>${esc(r.name)} · ${code ? (on ? 'its code is on' : 'its code is off') : 'drawn by OpenTick'} · ${p.place.page ? 'on the ' + esc(p.place.page) + ' page' : 'in its own section'}${st !== 'installed' ? ' · pack is off' : ''}</small></span>${code ? `<button type="button" class="btn sm" data-pnl="${on ? 'off' : 'on'}" data-pk="${esc(r.packId)}" data-pn="${esc(p.id)}">${on ? 'Turn off' : 'Turn on'}</button>` : ''}</div>`); }
    return `<p class="hint">Panels are parts a pack draws inside OpenTick. Ones that run the pack’s own code are off until you turn them on here or on the panel itself, run in a locked box without internet, and can only use what the pack has been allowed to do (Permissions). Turning one on only applies to this device.</p>${rows.length ? `<div class="pk-rows">${rows.join('')}</div>` : '<p class="hint">No installed pack has a panel.</p>'}`;
  },
  onClick: e => { const b = e.target.closest('[data-pnl]'); if (!b) return false; const r = pksRec(b.dataset.pk), p = r && (r.panels || []).find(x => x.id === b.dataset.pn); if (!p) return true; pkjAllow(r.packId, p, b.dataset.pnl === 'on'); setPanelRefresh('pnl'); return true; },
}));
