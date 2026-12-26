/* Notifications to other apps (0.12.0): tell ntfy, Gotify, Apprise or any web address when something needs your attention, under Settings → Widgets & integrations.
   It is OFF until you turn it on AND add a service, and it only ever sends when one of the events you picked happens (or when you press "Send test notification"):
   no telemetry, no silent calls, nothing at start-up. What is sent is the notification text and nothing else: an event name, and details (a file name or an error reason) only if you
   allow it. Your tasks, notes and files are never in a notification.

   The backend is pluggable (NF_KIND): each kind says how to turn one message into one HTTP request. Built in:
   • ntfy      ntfy.sh or your own server: JSON publish to the server's root address (topic, title, message, priority 1-5, tags, click), bearer token or user + password.
               ntfy is also a UnifiedPush distributor, so this reaches a UnifiedPush phone through it.
   • Gotify    your own server: POST /message with the application token in the X-Gotify-Key header.
   • Apprise   an Apprise API server: POST /notify/<key> (a saved configuration) or /notify with a list of service URLs: Telegram, Matrix, email and about a hundred more.
   • Webhook   any service that takes an HTTP POST: a plain JSON body, or Discord / Slack / Mattermost-style, plain text, or your own JSON template. This is how a service OpenTick
               has no name for (a self-hosted notifier that is "in the class of ntfy") is used: give its address and, if it needs one, a bearer token.
   What is secret is kept apart from the settings: the topic (on ntfy.sh it is the only thing keeping others from reading yours), tokens, passwords, and a webhook / Apprise address
   (these often hold a key) are stored by secret.js (credPut): the operating system's secure store where this device has one, else this device's storage, sealed when device encryption
   is on. They are never in the data, an export, a sync file, a backup, the log or a diagnostics report, and they are scrubbed out of any error text before it is shown or logged.

   Behaviour: per-event switches; "only tell me about problems" is on by default; quiet hours hold messages until they end and send them as one digest; the same event is not repeated
   inside an hour (10 minutes for good news); a failed send is retried with growing waits (1, 2, 4, 8… minutes up to 2 hours, six tries) and then given up on, visibly.
   The queue is small, lives on this device, and holds only the message text. Not verified here: a live ntfy.sh / Gotify / Apprise server (the requests are tested against a local mock, test/notify.mjs). */
const NF_KEY = 'opentick.notify.v1', NF_QKEY = 'opentick.notify.q', NF_TRIES = 6;
const NF = { sec: {}, draft: null, note: {}, timer: 0, busy: false };
const NF_EVENTS = [
  { id: 'backup-failed', label: 'A backup failed', problem: true, def: true, prio: 4, title: 'Backup failed', text: 'The automatic backup did not complete.' },
  { id: 'backup-ok', label: 'A backup was made', problem: false, def: false, prio: 2, title: 'Backup made', text: 'The automatic backup finished and was checked.' },
  { id: 'backup-started', label: 'A backup started', problem: false, def: false, prio: 1, title: 'Backup started', text: 'An automatic backup is running.' },
  { id: 'restore-failed', label: 'A restore test failed', problem: true, def: true, prio: 4, title: 'Restore test failed', text: 'A backup could not be restored in a test.' },
  { id: 'restore-ok', label: 'A restore test passed', problem: false, def: false, prio: 2, title: 'Restore verified', text: 'A backup was opened in a test and matches what was saved.' },
  { id: 'sync-conflict', label: 'Sync keeps running into changes from another device', problem: true, def: true, prio: 4, title: 'Sync conflict', text: 'Sync could not settle: the server keeps changing. It will try again.' },
  { id: 'sync-failed', label: 'Sync stopped with an error', problem: true, def: true, prio: 4, title: 'Sync stopped', text: 'Sync could not reach its server or was refused.' },
  { id: 'pack-updated', label: 'A tick pack was updated', problem: false, def: false, prio: 2, title: 'Pack updated', text: 'A tick pack was updated.' },
  { id: 'permission-denied', label: 'A pack was refused a permission', problem: true, def: false, prio: 3, title: 'Permission refused', text: 'A pack asked for something it is not allowed to do.' },
];
const NF_EV = Object.fromEntries(NF_EVENTS.map(e => [e.id, e]));
const NF_HOUR = 3600e3;
const NF_PRESETS = [['json', 'Plain JSON (title, message, event, priority, time)'], ['discord', 'Discord'], ['slack', 'Slack, Mattermost, Rocket.Chat'], ['text', 'Plain text'], ['custom', 'My own JSON template']];

function nfBlank() { return { v: 1, on: false, only: true, details: false, channels: [], events: {}, quiet: { on: false, from: '22:00', to: '07:00' }, seen: {}, hist: [] }; }
function nfNorm(o) {
  const b = nfBlank(), d = o && typeof o === 'object' ? o : {}, str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : ''), hm = v => (/^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : '');
  const seen = new Set(), channels = (Array.isArray(d.channels) ? d.channels : []).filter(c => c && /^[a-z0-9]{4,24}$/.test(c.id || '') && ['ntfy', 'gotify', 'apprise', 'webhook'].includes(c.kind) && !seen.has(c.id) && seen.add(c.id)).slice(0, 6).map(c => ({
    id: c.id, kind: c.kind, name: str(c.name, 60) || c.kind, enabled: c.enabled !== false, server: str(c.server, 300), auth: ['none', 'bearer', 'basic'].includes(c.auth) ? c.auth : 'none', user: str(c.user, 120),
    priority: ['auto', '1', '2', '3', '4', '5'].includes(String(c.priority)) ? String(c.priority) : 'auto', tags: str(c.tags, 120), click: str(c.click, 300), preset: NF_PRESETS.some(p => p[0] === c.preset) ? c.preset : 'json', tpl: str(c.tpl, 1500),
    store: c.store === 'os' || c.store === 'local' ? c.store : '', tested: +c.tested > 0 ? +c.tested : 0, testOk: !!c.testOk,
  }));
  const events = {}; for (const e of NF_EVENTS) events[e.id] = d.events && typeof d.events[e.id] === 'boolean' ? d.events[e.id] : e.def;
  const q = d.quiet && typeof d.quiet === 'object' ? d.quiet : {}, seenT = {}; for (const [k, v] of Object.entries(d.seen && typeof d.seen === 'object' ? d.seen : {})) if (+v > 0 && Object.keys(seenT).length < 60) seenT[String(k).slice(0, 80)] = +v;
  const hist = (Array.isArray(d.hist) ? d.hist : []).slice(-20).map(h => ({ t: +(h && h.t) || 0, ev: str(h && h.ev, 30), ch: str(h && h.ch, 60), ok: !!(h && h.ok), msg: str(h && h.msg, 120) }));
  return { v: 1, on: d.on === true, only: d.only !== false, details: d.details === true, channels, events, quiet: { on: q.on === true, from: hm(q.from) || b.quiet.from, to: hm(q.to) || b.quiet.to }, seen: seenT, hist };
}
const nfCfg = () => { try { return nfNorm(JSON.parse(localStorage.getItem(NF_KEY))); } catch (e) { return nfNorm(null); } };
function nfPut(fn) { const c = nfCfg(); fn(c); try { localStorage.setItem(NF_KEY, JSON.stringify(nfNorm(c))); } catch (e) { /* storage full: the next change tries again */ } return nfCfg(); }
const nfQueue = () => { try { const q = JSON.parse(localStorage.getItem(NF_QKEY)); return Array.isArray(q) ? q.slice(0, 20) : []; } catch (e) { return []; } };
const nfQSave = q => { try { if (q.length) localStorage.setItem(NF_QKEY, JSON.stringify(q.slice(-20))); else localStorage.removeItem(NF_QKEY); } catch (e) { /* none */ } };

/* ---------- secrets ---------- */
const nfCredId = id => 'nf-' + id;
async function nfSecret(id) { if (NF.sec[id] !== undefined) return NF.sec[id]; const v = await credGet(nfCredId(id)); if (v && typeof v === 'object') NF.sec[id] = v; return NF.sec[id] || null; }
function nfScrub(msg, c, s) { // never let a topic, token, key or address into text that is shown or logged
  let t = String(msg == null ? '' : msg); for (const v of [s && s.topic, s && s.token, s && s.pass, s && s.key, s && s.url, c && c.server, c && c.user]) if (v && String(v).length >= 3) t = t.split(String(v)).join('…');
  return t.replace(/https?:\/\/[^\s"')]+/g, m => { try { return new URL(m).origin + '/…'; } catch (e) { return '…'; } }).slice(0, 200);
}

/* ---------- the kinds: one message → one HTTP request ---------- */
const nfAuth = (c, s) => (c.auth === 'bearer' && s.token ? { Authorization: 'Bearer ' + s.token } : c.auth === 'basic' && (c.user || s.pass) ? { Authorization: 'Basic ' + b64((c.user || '') + ':' + (s.pass || '')) } : {});
const nfJson = o => JSON.stringify(o);
const nfRoot = u => String(u || '').trim().replace(/\/+$/, '');
const NF_KIND = {
  ntfy: {
    label: 'ntfy (ntfy.sh or your own server)',
    ready: (c, s) => !!(c.server && s.topic),
    build(c, s, m) { // publish as JSON to the root address (UTF-8 safe; headers are not)
      const tags = (c.tags || '').split(',').map(x => x.trim()).filter(Boolean), pr = c.priority === 'auto' ? m.prio : +c.priority, body = { topic: s.topic, title: m.title, message: m.message, priority: pr };
      if (tags.length) body.tags = tags; if (c.click) body.click = c.click;
      return { method: 'POST', url: nfRoot(c.server) + '/', headers: { 'Content-Type': 'application/json', ...nfAuth(c, s) }, body: nfJson(body) };
    },
  },
  gotify: {
    label: 'Gotify (your own server)',
    ready: (c, s) => !!(c.server && s.token),
    build(c, s, m) { return { method: 'POST', url: nfRoot(c.server) + '/message', headers: { 'Content-Type': 'application/json', 'X-Gotify-Key': s.token }, body: nfJson({ title: m.title, message: m.message, priority: c.priority === 'auto' ? (m.prio >= 4 ? 7 : 3) : Math.round(+c.priority * 2) }) }; },
  },
  apprise: {
    label: 'Apprise API server (Telegram, Matrix, email and many more)',
    ready: (c, s) => !!(c.server && s.key),
    build(c, s, m) { const urls = /:\/\//.test(s.key), type = m.problem ? 'failure' : 'info', h = { 'Content-Type': 'application/json', ...nfAuth(c, s) };
      return urls ? { method: 'POST', url: nfRoot(c.server) + '/notify', headers: h, body: nfJson({ urls: s.key, title: m.title, body: m.message, type }) } : { method: 'POST', url: nfRoot(c.server) + '/notify/' + encodeURIComponent(s.key), headers: h, body: nfJson({ title: m.title, body: m.message, type }) }; },
  },
  webhook: {
    label: 'Webhook (any service that takes an HTTP POST)',
    ready: (c, s) => !!s.url,
    build(c, s, m) {
      const text = m.title + '\n' + m.message, v = { title: m.title, message: m.message, text, event: m.event, priority: m.prio, time: m.time, tags: m.problem ? ['warning'] : [] }, h = { ...nfAuth(c, s) };
      let body, ct = 'application/json';
      if (c.preset === 'discord') body = nfJson({ content: ('**' + m.title + '**\n' + m.message).slice(0, 1900) });
      else if (c.preset === 'slack') body = nfJson({ text: '*' + m.title + '*\n' + m.message });
      else if (c.preset === 'text') { body = text; ct = 'text/plain; charset=utf-8'; }
      else if (c.preset === 'custom' && c.tpl) body = c.tpl.replace(/\{(title|message|text|event|priority|time|tags)\}/g, (x, k) => nfJson(v[k])); // placeholders become JSON values: write {title}, not "{title}"
      else body = nfJson({ title: m.title, message: m.message, event: m.event, priority: m.prio, time: m.time, app: 'OpenTick' });
      return { method: 'POST', url: s.url, headers: { 'Content-Type': ct, ...h }, body };
    },
  },
};
const nfSecretFields = { ntfy: ['topic', 'token', 'pass'], gotify: ['token'], apprise: ['key', 'pass'], webhook: ['url', 'token'] };

/* ---------- when ---------- */
const nfMin = hm => { const [h, m] = hm.split(':'); return +h * 60 + +m; };
// the end of the quiet window that `at` is inside (ms), or 0 when it is not quiet
function nfQuietEnd(q, at = new Date()) {
  if (!q || !q.on) return 0; const now = at.getHours() * 60 + at.getMinutes(), a = nfMin(q.from), b = nfMin(q.to); if (a === b) return 0;
  const inside = a < b ? now >= a && now < b : now >= a || now < b; if (!inside) return 0;
  const end = new Date(at); end.setSeconds(0, 0); end.setHours(Math.floor(b / 60), b % 60, 0, 0); if (end <= at) end.setDate(end.getDate() + 1); return end.getTime();
}
const nfBackoff = tries => Math.min(2 * NF_HOUR, 60e3 * 2 ** Math.max(0, tries - 1));
// should this event be sent at all? (pure; tested)
function nfWanted(cfg, ev) { const e = NF_EV[ev]; if (!e || !cfg.on || !cfg.channels.some(c => c.enabled)) return false; if (cfg.only && !e.problem) return false; return !!cfg.events[ev]; }
function nfMessage(cfg, ev, data) {
  const e = NF_EV[ev], d = data || {}, det = cfg.details && d.detail ? ' ' + String(d.detail).slice(0, 160) : '';
  return { event: ev, title: 'OpenTick: ' + e.title, message: e.text + det, prio: e.prio, problem: e.problem, time: new Date().toISOString() };
}

/* ---------- emit (called from the places things happen) ---------- */
// Never throws, never waits: it queues a message and returns. Does nothing at all unless notifications are on and the event is wanted.
function nfEmit(ev, data) {
  try {
    if ((typeof WIDGET !== 'undefined' && WIDGET) || !NF_EV[ev]) return; const cfg = nfCfg(); if (!nfWanted(cfg, ev)) return;
    const key = ev + ':' + String((data && data.key) || (data && data.dest) || ''), now = Date.now(), win = NF_EV[ev].problem ? NF_HOUR : 10 * 60e3;
    if (cfg.seen[key] && now - cfg.seen[key] < win) return; // the same thing again: not again
    nfPut(c => { c.seen[key] = now; for (const k of Object.keys(c.seen)) if (now - c.seen[k] > 24 * NF_HOUR) delete c.seen[k]; });
    const q = nfQueue(); q.push({ id: Math.random().toString(36).slice(2, 10), ev, t: now, tries: 0, next: 0, m: nfMessage(cfg, ev, data), done: [] }); nfQSave(q);
    setTimeout(nfPump, 0);
  } catch (e) { /* a notification must never break what it reports on */ }
}
async function nfSendOne(c, s, m) { // → { ok, msg }
  const K = NF_KIND[c.kind]; if (!K || !K.ready(c, s)) return { ok: false, msg: 'This service is not fully set up.' };
  const bad = typeof bksUrlCheck === 'function' ? bksUrlCheck(c.kind === 'webhook' ? s.url : c.server) : ''; if (bad) return { ok: false, msg: bad };
  try {
    const rq = K.build(c, s, m), r = await httpx(rq.method, rq.url, rq.headers, rq.body);
    if (r.ok) return { ok: true, msg: 'Sent (' + r.status + ')' };
    return { ok: false, msg: r.status === 401 || r.status === 403 ? 'The service refused the login (' + r.status + ').' : r.status === 404 ? 'The service does not know this address or topic (404).' : r.status === 429 ? 'Too many messages: the service asked us to slow down (429).' : 'The service answered ' + r.status + '.' };
  } catch (e) { return { ok: false, msg: 'Could not reach the service: ' + nfScrub((e && e.message) || e, c, s) }; }
}
// send what is due: one message, or one digest when several are waiting; per service, so one that is down does not hold up the others
async function nfPump() {
  if (NF.busy) return; NF.busy = true;
  try {
    const cfg = nfCfg(); let q = nfQueue(); if (!q.length) return; if (!cfg.on) { nfQSave([]); return; }
    const now = Date.now(), quiet = nfQuietEnd(cfg.quiet); let due = q.filter(x => x.next <= now);
    if (quiet) { q = q.map(x => (x.next <= now ? { ...x, next: quiet } : x)); nfQSave(q); nfSchedule(); return; } // held until the quiet hours end
    if (!due.length) { nfSchedule(); return; }
    const m = due.length === 1 ? due[0].m : { event: 'digest', title: `OpenTick: ${due.length} updates`, message: due.slice(0, 8).map(x => '• ' + x.m.title.replace(/^OpenTick: /, '') + ' (' + new Date(x.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ')').join('\n'), prio: Math.max(...due.map(x => x.m.prio)), problem: due.some(x => x.m.problem), time: new Date().toISOString() };
    const chans = cfg.channels.filter(c => c.enabled), failed = new Set(); let locked = false;
    for (const c of chans) {
      if (due.every(x => x.done.includes(c.id))) continue;
      const s = await nfSecret(c.id); if (!s) { locked = true; continue; }
      const r = await nfSendOne(c, s, m); nfHist(due[0].m.event, c.name, r);
      if (r.ok) for (const x of due) x.done.push(c.id); else failed.add(c.id);
      (r.ok ? logD : logW)('notify', r.ok ? 'notification sent' : 'notification not sent', { kind: c.kind, event: m.event, ok: r.ok, status: r.msg.replace(/^.*\((\d{3})\).*$/, '$1').slice(0, 40) });
    }
    const rest = [];
    for (const x of q) {
      if (!due.includes(x)) { rest.push(x); continue; }
      const pending = chans.filter(c => !x.done.includes(c.id)); if (!pending.length) continue;
      if (failed.size) x.tries++;
      if (x.tries >= NF_TRIES) { logW('notify', 'a notification was given up on after repeated failures', { event: x.ev }); nfHist(x.ev, '', { ok: false, msg: 'Given up after ' + NF_TRIES + ' tries' }); continue; }
      x.next = now + (failed.size ? nfBackoff(x.tries) : 5 * 60e3); rest.push(x);
    }
    nfQSave(rest); nfSchedule();
  } finally { NF.busy = false; nfRefresh(); }
}
// repaint the panel, unless someone is typing in it
function nfRefresh() { try { const a = typeof document !== 'undefined' && document.activeElement; if (a && a.closest && a.closest('[data-panel="notify"]') && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return; if (typeof setPanelRefresh === 'function') setPanelRefresh('notify'); } catch (e) { /* a repaint must never stop the sending */ } }
function nfSchedule() { clearTimeout(NF.timer); const q = nfQueue(); if (!q.length) return; const t = Math.max(1000, Math.min(...q.map(x => x.next)) - Date.now()); NF.timer = setTimeout(nfPump, Math.min(t, 2 ** 30)); }
function nfHist(ev, ch, r) { nfPut(c => { c.hist.push({ t: Date.now(), ev, ch, ok: !!r.ok, msg: String(r.msg || '').slice(0, 120) }); c.hist = c.hist.slice(-20); }); }
// at start-up: finish what a closed app left behind. Sends nothing when notifications are off.
function nfBoot() { try { if ((typeof WIDGET !== 'undefined' && WIDGET) || !nfCfg().on || !nfQueue().length) return; setTimeout(nfPump, 4000); } catch (e) { /* none */ } }

/* ---------- a test message: ignores the switches, quiet hours and the repeat guard, nothing else ---------- */
async function nfTest(id) {
  const c = nfCfg().channels.find(x => x.id === id); if (!c) return { ok: false, msg: 'That service is not saved.' };
  const s = await nfSecret(id); if (!s) return { ok: false, msg: typeof vaultLocalOn === 'function' && vaultLocalOn() && Vault.locked ? 'Unlock OpenTick first: the login is stored encrypted.' : 'The saved login is missing. Enter it again.' };
  const r = await nfSendOne(c, s, { event: 'test', title: 'OpenTick: test notification', message: 'If you can read this, OpenTick can reach this service.', prio: 3, problem: false, time: new Date().toISOString() });
  nfPut(x => { const y = x.channels.find(z => z.id === id); if (y) { y.tested = Date.now(); y.testOk = r.ok; } }); nfHist('test', c.name, r); return r;
}

/* ---------- settings ---------- */
const nfId = () => Math.random().toString(36).slice(2, 10).padEnd(8, 'x');
const NF_FIELDS = { // what the form asks for, per kind: [key, label, type, where it is kept, placeholder]
  ntfy: [['server', 'Server address', 'url', 'p', 'https://ntfy.sh'], ['topic', 'Topic (treat it like a password)', 'text', 's', 'a-long-hard-to-guess-name']],
  gotify: [['server', 'Server address', 'url', 'p', 'https://gotify.example.com'], ['token', 'Application token', 'password', 's', '']],
  apprise: [['server', 'Apprise API address', 'url', 'p', 'https://apprise.example.com'], ['key', 'Configuration key, or service addresses', 'password', 's', 'my-config  or  tgram://…']],
  webhook: [['url', 'Address to post to (it often holds a key)', 'password', 's', 'https://…']],
};
function nfFormHtml(c, isNew) {
  const s = NF.sec[c.id] || {}, K = NF_KIND[c.kind], id = esc(c.id), note = NF.note[c.id], fld = ([k, label, type, where, ph]) => {
    const val = where === 'p' ? c[k] || '' : s[k] || '';
    return `<label>${label}<input data-nff="${k}" type="${type === 'password' ? 'password' : type === 'url' ? 'url' : 'text'}" value="${esc(val)}" placeholder="${esc(ph)}" autocomplete="off" spellcheck="false" autocapitalize="off"></label>`;
  };
  const auth = c.kind === 'webhook' ? ['none', 'bearer'] : ['none', 'bearer', 'basic'];
  return `<div class="nf-row" data-nfrow="${id}"><div class="mrow tight"><b>${esc(K.label)}</b>${isNew ? '' : `<label class="chkl"><input type="checkbox" data-nfc="enabled" data-id="${id}"${c.enabled ? ' checked' : ''}> Use this service</label>`}</div><div class="form one">`
    + `<label>Name (for you)<input data-nff="name" type="text" value="${esc(c.name === c.kind ? '' : c.name)}" placeholder="${esc(c.kind)}" maxlength="60"></label>`
    + NF_FIELDS[c.kind].map(fld).join('')
    + (c.kind === 'webhook' ? `<label>Message format<select data-nff="preset">${opts(NF_PRESETS, c.preset)}</select></label><label>Your JSON template (for “My own JSON template”: {title} {message} {text} {event} {priority} {time})<textarea data-nff="tpl" rows="3" spellcheck="false" placeholder='{"msg": {text}}'>${esc(c.tpl)}</textarea></label>` : '')
    + (c.kind === 'gotify' ? '' : `<label>Login to the service<select data-nff="auth">${auth.map(a => `<option value="${a}"${c.auth === a ? ' selected' : ''}>${{ none: 'None', bearer: 'Access token', basic: 'Username and password' }[a]}</option>`).join('')}</select></label>`
      + (c.kind === 'webhook' ? '' : `<label>Username (for “Username and password”)<input data-nff="user" type="text" value="${esc(c.user)}" autocomplete="off" spellcheck="false"></label>`)
      + `<label>Access token or password<input data-nff="credpass" type="password" value="" placeholder="${s.token || s.pass ? 'saved: leave empty to keep' : ''}" autocomplete="new-password"></label>`)
    + (c.kind === 'ntfy' || c.kind === 'gotify' ? `<label>Priority<select data-nff="priority">${opts([['auto', 'Automatic: problems high, news normal'], ['1', '1 (lowest)'], ['2', '2'], ['3', '3 (normal)'], ['4', '4 (high)'], ['5', '5 (urgent)']], c.priority)}</select></label>` : '')
    + (c.kind === 'ntfy' ? `<label>Tags (comma separated)<input data-nff="tags" type="text" value="${esc(c.tags)}" placeholder="warning,floppy_disk"></label><label>Click opens (an address)<input data-nff="click" type="url" value="${esc(c.click)}" placeholder="https://…"></label>` : '')
    + `</div><div class="mrow tight"><button class="btn pri sm" data-nf="save" data-id="${id}">Save and send a test</button>`
    + (isNew ? '' : `<button class="btn sm" data-nf="test" data-id="${id}">Send test notification</button>`) + `<button class="btn sm" data-nf="remove" data-id="${id}">${isNew ? 'Cancel' : 'Remove'}</button></div>`
    + (note ? `<p class="${note.ok ? 'hint' : 'bk-err'}" role="${note.ok ? 'status' : 'alert'}">${esc(note.msg)}</p>` : (c.tested ? `<p class="hint">Last test ${c.testOk ? 'worked' : 'failed'}: ${esc(bkWhen(c.tested))}</p>` : '')) + '</div>';
}
function nfHtml() {
  const cfg = nfCfg(), draft = NF.draft, where = typeof secretWhere === 'function' ? secretWhere() : 'this device’s storage';
  const evs = NF_EVENTS.map(e => `<label class="chkl"><input type="checkbox" data-nfc="ev" data-id="${e.id}"${cfg.events[e.id] ? ' checked' : ''}${cfg.only && !e.problem ? ' disabled' : ''}> ${esc(e.label)}${e.problem ? '' : ' <small class="hint">(good news)</small>'}</label>`).join('');
  return `<p class="hint">Get a message on your phone or in a chat app when something needs you, even when OpenTick is closed on that device. <b>Nothing is sent until you turn this on and add a service.</b> A notification holds only a short fixed text; your tasks and notes are never in it. Works with ntfy (also UnifiedPush through it), Gotify, Apprise, and any service that takes a web request.</p>`
    + `<label class="chkl nf-on"><input type="checkbox" data-nfc="on"${cfg.on ? ' checked' : ''}> Send notifications</label>`
    + cfg.channels.map(c => nfFormHtml(c, false)).join('') + (draft ? nfFormHtml(draft, true) : '')
    + (!draft && cfg.channels.length < 6 ? `<div class="mrow tight"><label>Add a service<select data-nfc="add" aria-label="Add a notification service"><option value="">Choose…</option>${Object.entries(NF_KIND).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('')}</select></label></div>` : '')
    + `<h4>What to tell me</h4><label class="chkl"><input type="checkbox" data-nfc="only"${cfg.only ? ' checked' : ''}> Only tell me about problems</label><div class="nf-ev">${evs}</div>`
    + `<label class="chkl"><input type="checkbox" data-nfc="details"${cfg.details ? ' checked' : ''}> Include the reason in the message (for example the error text). Off: the message only says what happened.</label>`
    + `<div class="mrow tight"><label class="chkl"><input type="checkbox" data-nfc="quiet"${cfg.quiet.on ? ' checked' : ''}> Quiet hours: hold messages and send them together afterwards</label><label>From <input type="time" data-nfc="qfrom" value="${esc(cfg.quiet.from)}"></label><label>to <input type="time" data-nfc="qto" value="${esc(cfg.quiet.to)}"></label></div>`
    + (cfg.hist.length ? `<details class="plan-hist"><summary>Recent messages</summary><ul class="hint">${cfg.hist.slice(-6).reverse().map(h => `<li>${esc(bkWhen(h.t))} · ${esc(h.ev)}${h.ch ? ' → ' + esc(h.ch) : ''}: ${h.ok ? '✓' : '✗'} ${esc(h.msg)}</li>`).join('')}</ul></details>` : '')
    + (nfQueue().length ? `<p class="hint">${nfQueue().length} message${nfQueue().length === 1 ? ' is' : 's are'} waiting to be sent (quiet hours, or a service that is not answering).</p>` : '')
    + `<p class="hint">Logins, topics and addresses are kept in ${esc(where)}, never in your data, a backup, the log or a diagnostics report. If a service stops answering, OpenTick retries for a while and then gives up. Quiet hours and the “only problems” switch decide what is sent; nothing else is ever sent.</p>`;
}
function nfRead(m, id) { // the form values of one service
  const row = $(`.nf-row[data-nfrow="${CSS.escape(id)}"]`, m), g = k => { const e = row && row.querySelector(`[data-nff="${k}"]`); return e ? String(e.value).trim() : null; }; return { g };
}
async function nfSave(m, id) {
  const cur = nfCfg().channels.find(c => c.id === id), base = cur || NF.draft; if (!base) return; const { g } = nfRead(m, id), kind = base.kind, K = NF_KIND[kind], old = (await nfSecret(id)) || {};
  const c = { ...base, name: g('name') || kind, server: g('server') != null ? g('server') : base.server, auth: g('auth') || base.auth, user: g('user') != null ? g('user') : base.user, priority: g('priority') || base.priority, tags: g('tags') != null ? g('tags') : base.tags, click: g('click') != null ? g('click') : base.click, preset: g('preset') || base.preset, tpl: g('tpl') != null ? g('tpl') : base.tpl };
  const sec = { ...old }; for (const [k, , , where] of NF_FIELDS[kind]) if (where === 's') { const v = g(k); if (v != null && (v !== '' || !old[k])) sec[k] = v; }
  const cp = g('credpass'); if (cp) { if (c.auth === 'basic') sec.pass = cp; else sec.token = cp; }
  if (c.auth === 'none') { delete sec.token; delete sec.pass; }
  const note = (ok, msg) => { NF.note[id] = { ok, msg }; setPanelRefresh('notify'); return ok; };
  const bad = typeof bksUrlCheck === 'function' ? bksUrlCheck(kind === 'webhook' ? sec.url : c.server) : ''; if (bad) return note(false, bad);
  if (kind === 'ntfy' && !sec.topic) return note(false, 'Enter the topic.'); if (kind === 'gotify' && !sec.token) return note(false, 'Enter the application token.'); if (kind === 'apprise' && !sec.key) return note(false, 'Enter the configuration key or the service addresses.');
  if (c.click && !/^https?:\/\//i.test(c.click)) return note(false, 'The click address must start with https://');
  if (c.preset === 'custom') { try { JSON.parse(K.build({ ...c, auth: 'none' }, { url: 'https://x' }, { title: 'a', message: 'b', event: 'e', prio: 3, time: 't', problem: false }).body); } catch (e) { return note(false, 'Your template is not valid JSON once the placeholders are filled in. Write {title}, not "{title}".'); } }
  const where = await credPut(nfCredId(id), sec); NF.sec[id] = sec; c.store = where;
  nfPut(x => { const i = x.channels.findIndex(y => y.id === id); if (i >= 0) x.channels[i] = { ...x.channels[i], ...c }; else x.channels.push({ ...c, enabled: true }); });
  NF.draft = null; note(true, 'Saved. Sending a test…'); const r = await nfTest(id); logI('notify', 'a notification service was saved', { kind, store: where, test: r.ok });
  return note(r.ok, r.ok ? 'Saved. The test message was sent: check the other app.' : 'Saved, but the test failed: ' + r.msg);
}
function nfOnChange(e) {
  const el = e.target, k = el.dataset && el.dataset.nfc; if (!k) return false; const id = el.dataset.id;
  if (k === 'on') { nfPut(c => { c.on = el.checked; }); logI('notify', el.checked ? 'notifications turned on' : 'notifications turned off', {}); if (el.checked) nfBoot(); setPanelRefresh('notify'); return true; }
  if (k === 'only') { nfPut(c => { c.only = el.checked; }); setPanelRefresh('notify'); return true; }
  if (k === 'details') { nfPut(c => { c.details = el.checked; }); return true; }
  if (k === 'ev') { nfPut(c => { if (NF_EV[id]) c.events[id] = el.checked; }); return true; }
  if (k === 'quiet') { nfPut(c => { c.quiet.on = el.checked; }); return true; }
  if (k === 'qfrom' || k === 'qto') { if (/^\d\d:\d\d$/.test(el.value)) nfPut(c => { c.quiet[k === 'qfrom' ? 'from' : 'to'] = el.value; }); return true; }
  if (k === 'enabled') { nfPut(c => { const y = c.channels.find(z => z.id === id); if (y) y.enabled = el.checked; }); return true; }
  if (k === 'add') { if (NF_KIND[el.value]) { NF.draft = { id: nfId(), kind: el.value, name: el.value, enabled: true, server: el.value === 'ntfy' ? 'https://ntfy.sh' : '', auth: 'none', user: '', priority: 'auto', tags: '', click: '', preset: 'json', tpl: '', store: '', tested: 0, testOk: false }; NF.sec[NF.draft.id] = {}; setPanelRefresh('notify'); } return true; }
  return false;
}
function nfOnClick(e, m) {
  const b = e.target.closest && e.target.closest('[data-nf]'); if (!b) return false; const a = b.dataset.nf, id = b.dataset.id;
  if (a === 'save') { nfSave(m, id); return true; }
  if (a === 'test') { (async () => { NF.note[id] = { ok: true, msg: 'Sending…' }; setPanelRefresh('notify'); const r = await nfTest(id); NF.note[id] = { ok: r.ok, msg: r.ok ? 'The test message was sent: check the other app.' : r.msg }; setPanelRefresh('notify'); })(); return true; }
  if (a === 'remove') { (async () => { if (NF.draft && NF.draft.id === id) { NF.draft = null; delete NF.sec[id]; setPanelRefresh('notify'); return; } if (await askConfirm('Remove this service? OpenTick forgets its address and login. Nothing is deleted on the service itself.', 'Remove')) { nfPut(c => { c.channels = c.channels.filter(x => x.id !== id); }); try { await credDrop(nfCredId(id)); } catch (x) { /* none */ } delete NF.sec[id]; delete NF.note[id]; setPanelRefresh('notify'); toast('Removed'); } })(); return true; }
  return false;
}
// rows for the diagnostics report: counts and kinds only; the address of a server only when identifiers were asked for; never a topic, token or key
function nfDiag(ids) {
  const cfg = nfCfg(), out = [['notify', 'Notifications to other apps', cfg.on ? 'on' : 'off']];
  if (cfg.channels.length) { out.push(['notifyServices', 'Notification services', cfg.channels.map(c => c.kind + (c.enabled ? '' : ' (not used)') + (c.tested ? (c.testOk ? ' · test ok' : ' · test failed') : '')).join(', ')]); out.push(['notifyEvents', 'Notification events', NF_EVENTS.filter(e => cfg.events[e.id] && !(cfg.only && !e.problem)).map(e => e.id).join(', ') || 'none']); }
  if (cfg.on) { out.push(['notifyQueue', 'Notifications waiting', String(nfQueue().length)]); const fails = cfg.hist.filter(h => !h.ok).length; out.push(['notifyFails', 'Failed sends (last 20)', String(fails)]); if (cfg.quiet.on) out.push(['notifyQuiet', 'Quiet hours', cfg.quiet.from + '–' + cfg.quiet.to]); }
  if (ids) for (const c of cfg.channels) if (c.server) { try { out.push(['notifyHost_' + c.id, 'Notification server (' + c.kind + ')', new URL(c.server).host]); } catch (e) { /* not an address */ } }
  return out;
}
SET_REG.push(() => setPanel({ tab: 'widgets', id: 'notify', order: 60, title: 'Notifications to other apps', html: nfHtml, onChange: nfOnChange, onClick: nfOnClick }));
