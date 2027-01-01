/* Calendars (0.12.0): Settings → Widgets & integrations → Calendars.
   What it does, and what it does not:
   • .ics file: your tasks that have a date, as calendar events (or as to-dos), to open in any calendar app. A file, saved by you. (A calendar app can only *subscribe* to a web
     address, and OpenTick has no server: to keep a calendar app up to date by itself use CalDAV, Google or Microsoft below.)
   • iCalendar address (read only): a web address that ends in .ics (Google's "secret address in iCal format", a school or club calendar, a public holiday feed). Its events come
     in as tasks in a list of their own. The address is kept like a password.
   • CalDAV (two ways): Nextcloud, ownCloud, Fastmail, iCloud (app-specific password), Radicale, Baïkal, Synology, Zoho and anything else that speaks CalDAV (RFC 4791, iCalendar RFC 5545).
   • Google Calendar and Microsoft (Outlook.com, Microsoft 365) with the same sign-in as the cloud backups: OAuth 2.0 with PKCE, no client secret in the app, the narrowest permissions the
     service offers: Google "calendar.app.created" (a calendar made by OpenTick; nothing else can be changed) and "calendar.events.owned.readonly" (read events on calendars you own);
     Microsoft has no narrower choice than "Calendars.ReadWrite" (all your calendars) / "Calendars.Read". You choose per calendar what OpenTick may do: bring events in, send tasks out, or both.
   • Not here: the calendars built into this device (Android, iOS, macOS, Windows). Reaching those needs native plug-ins for each system. Use the account behind them (CalDAV, Google or
     Microsoft) or a file.

   How the two ways work (and why two devices do not make duplicates):
   • Out: every open task with a date (and every coming date of a repeating task, 90 days ahead) is one event. Its identity comes from the task (a fixed id), the same on every device, and the
     engine compares what the calendar holds with what the tasks say each time, so nothing is kept per device. It touches only events that carry OpenTick's mark and never anything you
     added to that calendar yourself. A done, won't-do or expired task is taken off the calendar.
   • In: every event in the window (7 days back to 90 days ahead; repeating events are expanded) becomes a task in the list "Calendar: <name>" with an id made from the calendar and the event,
     so two devices that read the same calendar make the same tasks and sync merges them. Those tasks are copies: a change in the calendar replaces what you changed here, except that
     done stays done. An event that is gone from the calendar leaves the list unless the task was finished. Tasks that came from a calendar are never sent back out.
   • Safety valve: an automatic run that would remove more than half of what the other side holds (and more than 10 items) stops and says so. Sync now asks first.
   • Optional all the way: nothing is contacted until you add a calendar and switch it on; nothing at start-up except a timer for the calendars you switched on; every address, login
     and token is kept in the secure store (secret.js / the cloud sign-in store), never in your data, an export, a backup, the log or a diagnostics report.
   Not verified here: a live Google, Microsoft or CalDAV account (the requests are tested against local mocks, test/calint.mjs), repeating-event rules beyond DAILY/WEEKLY/MONTHLY/YEARLY
   (with INTERVAL, COUNT, UNTIL, BYDAY, BYMONTHDAY, EXDATE; anything else is brought in once and counted), Windows time-zone names (read as the time shown). */
const CI_KEY = 'opentick.cal.v1', CI_BACK = 7, CI_FWD = 90, CI_MAX = 300;
const CI = { sec: {}, draft: null, note: {}, busy: {}, timer: 0 };
const CI_KINDS = { ics: 'iCalendar address (read only)', caldav: 'CalDAV (Nextcloud, Fastmail, iCloud, Radicale…)', google: 'Google Calendar', microsoft: 'Microsoft calendar (Outlook.com, 365)' };
const CI_EVERY = [[60, 'every hour'], [180, 'every 3 hours'], [720, 'twice a day'], [1440, 'once a day']];
const ciErr = (kind, msg) => Object.assign(new Error(msg), { bk: kind });

/* ---------- identity, dates ---------- */
function ciHash(s) { // 64 bits, the same on every device (two FNV-style passes); not a security feature
  let a = 0x811c9dc5, b = 0x9e3779b9; s = String(s);
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619) >>> 0; b = Math.imul(b ^ (c + i + 1), 2246822519) >>> 0; b = (b ^ (b >>> 15)) >>> 0; }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
}
const ciKeyOf = uid => 'ot' + ciHash(uid) + ciHash(uid + '#'); // lower-case letters and digits only: valid as a Google event id and a file name
const ciWindow = (now = Date.now(), back = CI_BACK, fwd = CI_FWD) => ({ from: ymd(new Date(now - back * 864e5)), to: ymd(new Date(now + fwd * 864e5)) });
const ciAddDays = (d, n) => { const x = pYmd(d); x.setDate(x.getDate() + n); return ymd(x); };
const ciEnd = e => { const [h, m] = e.time.split(':').map(Number), x = pYmd(e.date); x.setHours(h, m + (e.dur || 30)); return { date: ymd(x), time: pad(x.getHours()) + ':' + pad(x.getMinutes()) }; };
const ciLocal = d => ({ date: ymd(d), time: pad(d.getHours()) + ':' + pad(d.getMinutes()) });
const ciTz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch (e) { return 'UTC'; } };
const ciSig = e => [String(e.summary || '').trim(), e.date, e.allDay ? '' : e.time, e.allDay ? '' : (e.dur || 30), e.allDay ? 1 : 0, String(e.desc || '').replace(/\r\n?/g, '\n').trim().slice(0, 500)].join('\u0001');

/* ---------- tasks → events ---------- */
function ciOccurrences(t, win) { // the dates one task happens on inside the window
  if (!/^\d{4}-\d\d-\d\d$/.test(t.due || '')) return [];
  if (!t.repeat || typeof t.repeat !== 'object') return t.due >= win.from && t.due <= win.to ? [t.due] : [];
  const out = []; let d = t.due;
  for (let i = 0; i < 500 && d && d <= win.to; i++) {
    if (t.until && d > t.until) break;
    if (d >= win.from && !(t.exc && t.exc[d] && t.exc[d].skip)) out.push(d);
    const n = nextDue({ repeat: t.repeat, due: d }); if (!(n > d)) break; d = n;
  }
  return out;
}
function ciDesired(win, o = {}) {
  const out = [];
  for (const t of S.tasks) {
    if (t.deleted || t.cal || !t.title || !(t.status === 'open' || (o.done && t.status === 'done'))) continue;
    const rep = !!(t.repeat && typeof t.repeat === 'object');
    for (const d of ciOccurrences(t, win)) {
      const x = rep && typeof excOf === 'function' ? excOf(t, d) : null, time = (x && /^\d\d:\d\d$/.test(x.time || '') ? x.time : t.time) || null, dur = time ? ((x && +x.dur > 0 ? +x.dur : +t.dur) || 30) : null, uid = t.id + (rep ? '-' + d : '') + '@opentick';
      out.push({ uid, key: ciKeyOf(uid), summary: String(t.title).slice(0, 200), desc: String(t.notes || '').slice(0, 500), date: d, time, dur, allDay: !time, tid: t.id, done: t.status === 'done' });
    }
  }
  return out.sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')) || a.uid.localeCompare(b.uid));
}

/* ---------- iCalendar (RFC 5545): build and read ---------- */
const icsEsc = s => String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,');
const icsUnesc = v => String(v || '').replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');
function icsFold(line) { // 75 octets a line, a continuation starts with one space, never in the middle of a character
  const enc = new TextEncoder(); if (enc.encode(line).length <= 75) return line;
  const out = []; let cur = '', n = 0;
  for (const ch of line) { const b = enc.encode(ch).length; if (n + b > 75) { out.push(cur); cur = ' '; n = 1; } cur += ch; n += b; }
  out.push(cur); return out.join('\r\n');
}
const icsD = d => d.replace(/-/g, ''), icsDT = (d, t) => icsD(d) + 'T' + t.replace(':', '') + '00';
function icsBuild(evs, o = {}) {
  const todo = o.as === 'todo', stamp = new Date(o.now || Date.now()).toISOString().replace(/[-:]|\.\d+/g, ''), L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//OpenTick//Tasks//EN', 'CALSCALE:GREGORIAN'];
  if (o.method !== false) L.push('METHOD:PUBLISH'); if (o.name) L.push('X-WR-CALNAME:' + icsEsc(o.name));
  for (const e of evs) {
    L.push(todo ? 'BEGIN:VTODO' : 'BEGIN:VEVENT', 'UID:' + e.uid, 'DTSTAMP:' + stamp);
    if (todo) L.push(e.allDay ? 'DUE;VALUE=DATE:' + icsD(e.date) : 'DUE:' + icsDT(e.date, e.time));
    else if (e.allDay) L.push('DTSTART;VALUE=DATE:' + icsD(e.date), 'DTEND;VALUE=DATE:' + icsD(ciAddDays(e.date, 1)));
    else { const en = ciEnd(e); L.push('DTSTART:' + icsDT(e.date, e.time), 'DTEND:' + icsDT(en.date, en.time)); }
    L.push('SUMMARY:' + icsEsc(e.summary)); if (e.desc) L.push('DESCRIPTION:' + icsEsc(e.desc));
    if (todo) L.push('STATUS:' + (e.done ? 'COMPLETED' : 'NEEDS-ACTION')); else L.push('TRANSP:' + (e.allDay ? 'TRANSPARENT' : 'OPAQUE'));
    L.push('X-OPENTICK-TASK:' + e.tid, todo ? 'END:VTODO' : 'END:VEVENT'); // (X- properties are for exactly this: a program's own mark)
  }
  L.push('END:VCALENDAR'); return L.map(icsFold).join('\r\n') + '\r\n';
}
// one value of DTSTART/DTEND/EXDATE → { date, time, allDay } on this device's clock
function icsWhen(val, params) {
  const v = String(val || '').trim(); let m;
  if ((params && /^DATE$/i.test(params.VALUE || '')) || /^\d{8}$/.test(v)) { m = v.match(/^(\d{4})(\d\d)(\d\d)/); return m ? { date: `${m[1]}-${m[2]}-${m[3]}`, time: null, allDay: true } : null; }
  m = v.match(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)?(Z)?$/i); if (!m) return null;
  const date = `${m[1]}-${m[2]}-${m[3]}`, time = `${m[4]}:${m[5]}`;
  if (m[7]) return { ...ciLocal(new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]))), allDay: false };
  const tz = params && params.TZID; if (tz && typeof tzValid === 'function' && tzValid(tz)) return { ...ciLocal(new Date(tzToUtc(date, time, tz))), allDay: false };
  return { date, time, allDay: false }; // a floating time, or a zone name OpenTick does not know (Windows names): the time as shown
}
function icsEvent(cur) {
  const p = cur.p, g = k => (p[k] ? p[k].val : ''), st = p.DTSTART && icsWhen(p.DTSTART.val, p.DTSTART.params); if (!g('UID') || !st) return null;
  let dur = null;
  if (!st.allDay) {
    const en = p.DTEND && icsWhen(p.DTEND.val, p.DTEND.params), du = g('DURATION').match(/^P(?:\d+W)?(?:\d+D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/i);
    if (en && !en.allDay) dur = Math.round((new Date(en.date + 'T' + en.time) - new Date(st.date + 'T' + st.time)) / 60000); else if (du) dur = (+du[1] || 0) * 60 + (+du[2] || 0);
    dur = dur > 0 ? Math.min(1440, dur) : null;
  }
  const rid = p['RECURRENCE-ID'] && icsWhen(p['RECURRENCE-ID'].val, p['RECURRENCE-ID'].params);
  return { uid: g('UID'), summary: icsUnesc(g('SUMMARY')), desc: icsUnesc(g('DESCRIPTION')), date: st.date, time: st.time, allDay: st.allDay, dur, status: g('STATUS').toUpperCase(), rrule: g('RRULE'), ex: cur.ex, rid: rid ? rid.date : '', ours: /@opentick$/.test(g('UID')) };
}
function icsParse(text) {
  const lines = String(text || '').replace(/^\uFEFF/, '').replace(/\r?\n[ \t]/g, '').split(/\r?\n/), out = { name: '', events: [] }; let cur = null, alarm = 0;
  for (const raw of lines) {
    const c = raw.indexOf(':'); if (c < 0) continue; const [nm, ...ps] = raw.slice(0, c).split(';'), key = nm.toUpperCase(), val = raw.slice(c + 1), params = {};
    for (const q of ps) { const i = q.indexOf('='); if (i > 0) params[q.slice(0, i).toUpperCase()] = q.slice(i + 1).replace(/^"|"$/g, ''); }
    if (key === 'BEGIN') { if (/^VALARM$/i.test(val)) alarm++; else if (/^VEVENT$/i.test(val)) cur = { p: {}, ex: [] }; continue; }
    if (key === 'END') { if (/^VALARM$/i.test(val)) alarm = Math.max(0, alarm - 1); else if (/^VEVENT$/i.test(val) && cur) { const e = icsEvent(cur); if (e) out.events.push(e); cur = null; } continue; }
    if (!cur) { if (key === 'X-WR-CALNAME') out.name = icsUnesc(val); continue; }
    if (alarm) continue;
    if (key === 'EXDATE') { for (const v of val.split(',')) { const w = icsWhen(v, params); if (w) cur.ex.push(w.date); } } else if (!(key in cur.p)) cur.p[key] = { val, params };
  }
  return out;
}
// repeating events: DAILY / WEEKLY (BYDAY) / MONTHLY (BYMONTHDAY or the same day) / YEARLY, with INTERVAL, COUNT, UNTIL. null = a rule this cannot expand.
function icsRule(e, win) {
  const r = {}; for (const part of String(e.rrule).split(';')) { const i = part.indexOf('='); if (i > 0) r[part.slice(0, i).toUpperCase()] = part.slice(i + 1).toUpperCase(); }
  const freq = r.FREQ, iv = Math.max(1, +r.INTERVAL || 1), cnt = +r.COUNT > 0 ? +r.COUNT : 0, until = r.UNTIL ? icsWhen(r.UNTIL, {}) : null, DAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  if (!['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(freq)) return null;
  for (const k of Object.keys(r)) if (!['FREQ', 'INTERVAL', 'COUNT', 'UNTIL', 'BYDAY', 'BYMONTHDAY', 'BYMONTH', 'WKST'].includes(k)) return null;
  const start = pYmd(e.date), days = r.BYDAY ? r.BYDAY.split(',') : null;
  if (days && (freq !== 'WEEKLY' || days.some(d => !DAY.includes(d)))) return null; if (r.BYMONTHDAY && (freq !== 'MONTHLY' || !/^\d{1,2}$/.test(r.BYMONTHDAY))) return null; if (r.BYMONTH && (freq !== 'YEARLY' || !/^\d{1,2}$/.test(r.BYMONTH))) return null;
  const out = []; let n = 0; const end = until ? until.date : '9999-12-31';
  const take = d => { const k = ymd(d); if (k < e.date) return true; n++; if (cnt && n > cnt) return false; if (k > end || k > win.to) return false; if (k >= win.from) out.push(k); return true; };
  for (let i = 0; i < 4000; i++) {
    let cand = [];
    if (freq === 'DAILY') cand = [new Date(start.getFullYear(), start.getMonth(), start.getDate() + i * iv)];
    else if (freq === 'WEEKLY') { const mon = new Date(start.getFullYear(), start.getMonth(), start.getDate() - ((start.getDay() + 6) % 7) + i * 7 * iv); for (const d of (days || [DAY[start.getDay()]])) cand.push(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + ((DAY.indexOf(d) + 6) % 7))); cand.sort((a, b) => a - b); }
    else if (freq === 'MONTHLY') { const m = start.getMonth() + i * iv, dd = r.BYMONTHDAY ? +r.BYMONTHDAY : start.getDate(), d = new Date(start.getFullYear(), m, dd); if (d.getDate() === dd) cand = [d]; } // (a 31st in a 30-day month is skipped, as the standard says)
    else { const mo = r.BYMONTH ? +r.BYMONTH - 1 : start.getMonth(), d = new Date(start.getFullYear() + i * iv, mo, start.getDate()); if (d.getDate() === start.getDate()) cand = [d]; }
    for (const d of cand) if (!take(d)) return out;
    if (cnt && n >= cnt) break;
  }
  return out;
}
function icsExpand(events, win) {
  const over = new Map(), out = []; let unsupported = 0;
  for (const e of events) if (e.rid) { if (!over.has(e.uid)) over.set(e.uid, new Set()); over.get(e.uid).add(e.rid); }
  for (const e of events) {
    if (e.status === 'CANCELLED') continue;
    const inside = e.date >= win.from && e.date <= win.to;
    if (e.rid || !e.rrule) { if (inside) out.push(e); continue; }
    const ds = icsRule(e, win); if (!ds) { unsupported++; if (inside) out.push(e); continue; }
    const skip = new Set([...e.ex, ...(over.get(e.uid) || [])]); for (const d of ds) if (!skip.has(d)) out.push({ ...e, date: d });
  }
  out.sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  return { events: out, unsupported };
}

/* ---------- events → tasks (the way in) ---------- */
function ciApply(src, name, evs, win, o = {}) {
  const lid = 'cal-' + src, byId = new Map(S.tasks.map(t => [t.id, t])), have = new Map(S.tasks.filter(t => t.cal && t.cal.s === src).map(t => [t.id, t])), seen = new Set(), add = [], upd = [];
  for (const e of evs) {
    const id = 'cal-' + ciHash(src + '|' + e.uid + '|' + e.date), f = { title: String(e.summary || '(no title)').slice(0, 200), notes: String(e.desc || '').slice(0, 2000), due: e.date, time: e.allDay ? null : e.time || null, dur: e.allDay ? null : e.dur || null }; if (seen.has(id)) continue; seen.add(id);
    const t = byId.get(id); if (!t) { add.push([id, e, f]); continue; }
    if (t.status !== 'open' || !t.cal) continue; // finished here: it stays finished
    if (t.title !== f.title || (t.notes || '') !== f.notes || t.due !== f.due || (t.time || null) !== f.time || (t.dur || null) !== f.dur) upd.push([t, f]);
  }
  const gone = [...have.values()].filter(t => !seen.has(t.id) && t.status === 'open' && t.due >= win.from && t.due <= win.to);
  if (!o.force && gone.length > 10 && gone.length > have.size / 2) return { blocked: gone.length, added: 0, updated: 0, removed: 0 };
  let list = S.lists.find(l => l.id === lid);
  if (!list && (add.length || have.size)) { list = { id: lid, name: ('Calendar: ' + name).slice(0, 80), color: COLORS[S.lists.length % COLORS.length][0], sections: [], created: Date.now(), parent: null }; S.lists.push(list); }
  for (const [id, e, f] of add) { const t = newTask({ id, listId: lid, title: f.title, notes: f.notes, due: f.due, time: f.time, cal: { s: src, u: e.uid } }); if (f.dur) t.dur = f.dur; S.tasks.push(t); }
  for (const [t, f] of upd) { t.title = f.title; t.notes = f.notes; t.due = f.due; t.time = f.time; if (f.dur) t.dur = f.dur; else delete t.dur; }
  if (gone.length) { const rm = new Set(gone.map(t => t.id)); S.tasks = S.tasks.filter(t => !rm.has(t.id)); }
  if (add.length || upd.length || gone.length) save();
  return { added: add.length, updated: upd.length, removed: gone.length };
}

/* ---------- the way out: compare, then change only what differs ---------- */
async function ciPush(B, c, s, win, o = {}) {
  const want = new Map(ciDesired(win).map(e => [e.key, e])), have = await B.listOurs(c, s, win), todo = [];
  for (const [k, e] of want) { const h = have.get(k); if (!h) todo.push(['add', e]); else if (ciSig(h.ev) !== ciSig(e)) todo.push(['upd', e, h]); }
  const del = [...have].filter(([k]) => !want.has(k)); if (!o.force && del.length > 10 && del.length > have.size / 2) return { blocked: del.length, added: 0, updated: 0, removed: 0, failed: 0, again: 0 };
  for (const [, h] of del) todo.push(['del', null, h]);
  const r = { added: 0, updated: 0, removed: 0, failed: 0, again: 0, more: Math.max(0, todo.length - CI_MAX), err: '' };
  for (const [a, e, h] of todo.slice(0, CI_MAX)) {
    try { if (a === 'del') { if ((await B.remove(c, s, h)) === 'changed') r.again++; else r.removed++; } else { const x = await B.put(c, s, e, a === 'upd' ? h : null); if (x === 'changed') r.again++; else if (a === 'add') r.added++; else r.updated++; } }
    catch (er) { r.failed++; r.err = r.err || String((er && er.message) || er).slice(0, 200); if (er && (er.bk === 'auth' || er.bk === 'locked')) break; }
  }
  return r;
}

/* ---------- the services ---------- */
const ciDavAuth = (c, s) => ({ Authorization: 'Basic ' + b64((c.user || '') + ':' + (s.pass || '')) });
const ciDavBase = c => String(c.url || '').replace(/\/+$/, '') + '/';
const ciXmlDec = t => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#13;/g, '\r').replace(/&#10;/g, '\n').replace(/&amp;/g, '&');
const ciXmlVal = inner => { const m = String(inner).match(/^\s*<!\[CDATA\[([\s\S]*)\]\]>\s*$/); return m ? m[1] : ciXmlDec(String(inner)); };
const ciTag = (blk, tag) => { const m = blk.match(new RegExp('<(?:[\\w-]+:)?' + tag + '\\b[^>]*>([\\s\\S]*?)</(?:[\\w-]+:)?' + tag + '>', 'i')); return m ? ciXmlVal(m[1]) : null; };
function ciDavParse(xml, base) { // a REPORT answer → [{ href, etag, data }]
  const out = []; for (const m of String(xml).matchAll(/<(?:[\w-]+:)?response\b[\s\S]*?<\/(?:[\w-]+:)?response>/gi)) {
    const href = ciTag(m[0], 'href'), data = ciTag(m[0], 'calendar-data'); if (!href || !data) continue;
    let u; try { u = new URL(decodeURI(href.trim()).replace(/ /g, '%20'), base).href; } catch (e) { continue; } out.push({ href: u, etag: (ciTag(m[0], 'getetag') || '').trim(), data });
  } return out;
}
const ciUtc = (d, plus = 0) => ciAddDays(d, plus).replace(/-/g, '') + 'T000000Z';
const ciDavFail = (r, what) => { if (r.status === 401 || r.status === 403) return ciErr('auth', `The calendar server rejected the login (${r.status}). Check the user name and the (app) password.`); if (r.status === 404) return ciErr('io', 'The calendar server does not know this address (404).'); return ciErr('io', `The calendar server answered ${r.status} when ${what}.`); };
async function ciDavReport(c, s, win) {
  const body = `<?xml version="1.0" encoding="utf-8"?><c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><d:getetag/><c:calendar-data/></d:prop><c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT"><c:time-range start="${ciUtc(win.from, -1)}" end="${ciUtc(win.to, 2)}"/></c:comp-filter></c:comp-filter></c:filter></c:calendar-query>`;
  const r = await httpx('REPORT', ciDavBase(c), { ...ciDavAuth(c, s), Depth: '1', 'Content-Type': 'application/xml; charset=utf-8' }, body); if (r.status !== 207) throw ciDavFail(r, 'asked for the events');
  return ciDavParse(await r.text(), ciDavBase(c));
}
const CI_B = {
  caldav: {
    async probe(c, s) {
      const r = await httpx('PROPFIND', ciDavBase(c), { ...ciDavAuth(c, s), Depth: '0', 'Content-Type': 'application/xml; charset=utf-8' }, '<?xml version="1.0"?><d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><d:resourcetype/><d:displayname/><c:supported-calendar-component-set/></d:prop></d:propfind>');
      if (r.status !== 207) throw ciDavFail(r, 'looked at this address'); const x = await r.text(), rt = ciTag(x, 'resourcetype') || '';
      if (!/<(?:[\w-]+:)?calendar\b\s*\/?>/i.test(rt) && !/calendar-collection/i.test(rt)) throw ciErr('cfg', 'This address is not a calendar. Open the calendar itself in your calendar app and copy its own address (it often ends in the calendar’s name).');
      const comps = ciTag(x, 'supported-calendar-component-set'); if (comps && !/name\s*=\s*"VEVENT"/i.test(comps)) throw ciErr('cfg', 'This calendar holds to-dos only, not events.');
      return { name: (ciTag(x, 'displayname') || '').trim() };
    },
    async listAll(c, s, win) { const rows = await ciDavReport(c, s, win), evs = []; for (const x of rows) for (const e of icsParse(x.data).events) evs.push({ ...e, href: x.href, etag: x.etag }); return evs; },
    async listOthers(c, s, win) { const all = (await this.listAll(c, s, win)).filter(e => !e.ours); return icsExpand(all, win); },
    async listOurs(c, s, win) { const m = new Map(); for (const e of await this.listAll(c, s, win)) if (e.ours && !e.rid) m.set(ciKeyOf(e.uid), { rid: e.href, etag: e.etag, ev: e }); return m; },
    async put(c, s, e, h) {
      const url = h ? h.rid : ciDavBase(c) + 'opentick-' + e.key + '.ics', cond = h ? (h.etag ? { 'If-Match': h.etag } : {}) : { 'If-None-Match': '*' };
      const r = await httpx('PUT', url, { ...ciDavAuth(c, s), 'Content-Type': 'text/calendar; charset=utf-8', ...cond }, icsBuild([e], { method: false }));
      if (r.status === 412) return 'changed'; if (!r.ok) throw ciDavFail(r, 'saved an event'); return 'ok';
    },
    async remove(c, s, h) { const r = await httpx('DELETE', h.rid, { ...ciDavAuth(c, s), ...(h.etag ? { 'If-Match': h.etag } : {}) }); if (r.status === 412) return 'changed'; if (!r.ok && r.status !== 404) throw ciDavFail(r, 'removed an event'); return 'ok'; },
  },
  ics: {
    async probe(c, s) { const r = await httpx('GET', s.url, { Accept: 'text/calendar, */*' }); if (!r.ok) throw ciErr('io', r.status === 404 ? 'That address does not exist (404).' : r.status === 401 || r.status === 403 ? 'The address needs a login or is not public (' + r.status + ').' : `The server answered ${r.status}.`); const t = await r.text(); if (!/BEGIN:VCALENDAR/i.test(t)) throw ciErr('cfg', 'That address did not give a calendar (it should end in .ics).'); return { name: icsParse(t).name }; },
    async listOthers(c, s, win) { const r = await httpx('GET', s.url, { Accept: 'text/calendar, */*' }); if (!r.ok) throw ciErr(r.status === 401 || r.status === 403 ? 'auth' : 'io', `The calendar address answered ${r.status}.`); const t = await r.text(); if (!/BEGIN:VCALENDAR/i.test(t)) throw ciErr('io', 'The address did not give a calendar this time.'); return icsExpand(icsParse(t).events, win); },
  },
  google: {
    async api(path, o = {}) { return clCall('gcal', o.method || 'GET', CL_P.gcal.api + path, o.body ? { 'Content-Type': 'application/json' } : {}, o.body ? JSON.stringify(o.body) : undefined, o.want || 'json'); },
    map(it) { // an event from Google → the shape used here
      const st = it.start || {}, en = it.end || {}; let w, dur = null;
      if (st.date) w = { date: st.date, time: null, allDay: true }; else if (st.dateTime) { const a = new Date(st.dateTime); if (isNaN(a)) return null; w = { ...ciLocal(a), allDay: false }; const b = en.dateTime ? new Date(en.dateTime) : null; dur = b && b > a ? Math.min(1440, Math.round((b - a) / 60000)) : null; } else return null;
      return { uid: it.id, summary: it.summary || '', desc: it.description || '', ...w, dur, status: it.status === 'cancelled' ? 'CANCELLED' : '' };
    },
    async page(path) { const out = []; let tok = ''; for (let i = 0; i < 10; i++) { const j = await this.api(path + (tok ? '&pageToken=' + encodeURIComponent(tok) : '')); out.push(...(j.items || [])); tok = j.nextPageToken; if (!tok) break; } return out; },
    range: win => `timeMin=${encodeURIComponent(new Date(pYmd(win.from)).toISOString())}&timeMax=${encodeURIComponent(new Date(pYmd(ciAddDays(win.to, 1))).toISOString())}`,
    async own(c, fresh) { // the calendar OpenTick made (found by name, made when it is not there)
      if (c.gid && !fresh) return c.gid;
      const list = await this.page('/users/me/calendarList?minAccessRole=owner&maxResults=250'); let f = list.find(x => x.summary === 'OpenTick');
      if (!f) f = await this.api('/calendars', { method: 'POST', body: { summary: 'OpenTick', description: 'Tasks with a date, kept here by OpenTick.', timeZone: ciTz() } });
      ciPut(x => { const y = x.cals.find(z => z.id === c.id); if (y) y.gid = f.id; }); c.gid = f.id; return f.id;
    },
    async listOthers(c, s, win) { const items = await this.page(`/calendars/primary/events?${this.range(win)}&singleEvents=true&orderBy=startTime&maxResults=250&showDeleted=false`); return { events: items.map(i => this.map(i)).filter(e => e && e.status !== 'CANCELLED'), unsupported: 0 }; },
    async listOurs(c, s, win) {
      const q = async fresh => { const g = await this.own(c, fresh); return this.page(`/calendars/${encodeURIComponent(g)}/events?${this.range(win)}&singleEvents=true&maxResults=250&showDeleted=false&privateExtendedProperty=opentick%3D1`); };
      let items; try { items = await q(false); } catch (e) { if (!/\(404\)/.test(String(e && e.message))) throw e; items = await q(true); }
      const m = new Map(); for (const it of items) if (/^ot[0-9a-f]{32}$/.test(it.id || '')) { const ev = this.map(it); if (ev && ev.status !== 'CANCELLED') m.set(it.id, { rid: it.id, ev }); } return m;
    },
    body(e) {
      const tz = ciTz(), b = { summary: e.summary, description: e.desc || '', status: 'confirmed', reminders: { useDefault: false }, transparency: e.allDay ? 'transparent' : 'opaque', extendedProperties: { private: { opentick: '1' } } };
      if (e.allDay) { b.start = { date: e.date }; b.end = { date: ciAddDays(e.date, 1) }; } else { const en = ciEnd(e); b.start = { dateTime: e.date + 'T' + e.time + ':00', timeZone: tz }; b.end = { dateTime: en.date + 'T' + en.time + ':00', timeZone: tz }; } return b;
    },
    async put(c, s, e, h) {
      const g = encodeURIComponent(await this.own(c, false)), b = this.body(e);
      if (h) { await this.api(`/calendars/${g}/events/${encodeURIComponent(h.rid)}`, { method: 'PUT', body: b }); return 'ok'; }
      try { await this.api(`/calendars/${g}/events`, { method: 'POST', body: { id: e.key, ...b } }); } catch (er) { if (!/\(409\)/.test(String(er && er.message))) throw er; await this.api(`/calendars/${g}/events/${e.key}`, { method: 'PUT', body: b }); } // (the id of a deleted event stays taken: bring it back)
      return 'ok';
    },
    async remove(c, s, h) { try { await this.api(`/calendars/${encodeURIComponent(await this.own(c, false))}/events/${encodeURIComponent(h.rid)}`, { method: 'DELETE', want: 'none' }); } catch (e) { if (!/\((404|410)\)/.test(String(e && e.message))) throw e; } return 'ok'; },
  },
  microsoft: {
    PROP: "String {00020329-0000-0000-C000-000000000046} Name opentick-key",
    hdr: () => ({ Prefer: `outlook.timezone="${ciTz()}", outlook.body-content-type="text"` }),
    async api(path, o = {}) { return clCall('mscal', o.method || 'GET', path.startsWith('http') ? path : CL_P.mscal.api + path, { ...this.hdr(), ...(o.body ? { 'Content-Type': 'application/json' } : {}) }, o.body ? JSON.stringify(o.body) : undefined, o.want || 'json'); },
    async page(path) { const out = []; let url = path; for (let i = 0; i < 20 && url; i++) { const j = await this.api(url); out.push(...(j.value || [])); url = j['@odata.nextLink'] || ''; } return out; },
    map(it) { const st = String(it.start && it.start.dateTime || '').match(/^(\d{4}-\d\d-\d\d)T(\d\d:\d\d)/), en = String(it.end && it.end.dateTime || '').match(/^(\d{4}-\d\d-\d\d)T(\d\d:\d\d)/); if (!st) return null;
      const all = !!it.isAllDay, dur = !all && en ? Math.min(1440, Math.max(1, Math.round((new Date(en[1] + 'T' + en[2]) - new Date(st[1] + 'T' + st[2])) / 60000))) : null;
      return { uid: it.id, summary: it.subject || '', desc: (it.body && it.body.content) || it.bodyPreview || '', date: st[1], time: all ? null : st[2], allDay: all, dur, status: it.isCancelled ? 'CANCELLED' : '' }; },
    async own(c, fresh) {
      if (c.gid && !fresh) return c.gid;
      const list = await this.page('/me/calendars?$select=id,name&$top=50'); let f = list.find(x => x.name === 'OpenTick'); if (!f) f = await this.api('/me/calendars', { method: 'POST', body: { name: 'OpenTick' } });
      ciPut(x => { const y = x.cals.find(z => z.id === c.id); if (y) y.gid = f.id; }); c.gid = f.id; return f.id;
    },
    async listOthers(c, s, win) { const q = `startDateTime=${encodeURIComponent(win.from + 'T00:00:00')}&endDateTime=${encodeURIComponent(ciAddDays(win.to, 1) + 'T00:00:00')}`; const items = await this.page(`/me/calendarView?${q}&$select=id,subject,bodyPreview,body,start,end,isAllDay,isCancelled&$top=100`); return { events: items.map(i => this.map(i)).filter(e => e && e.status !== 'CANCELLED'), unsupported: 0 }; },
    async listOurs(c, s, win) {
      const f = `start/dateTime ge '${win.from}T00:00:00'`, q = async fresh => { const g = await this.own(c, fresh); return this.page(`/me/calendars/${encodeURIComponent(g)}/events?$select=id,subject,body,start,end,isAllDay&$top=100&$filter=${encodeURIComponent(f)}&$expand=${encodeURIComponent("singleValueExtendedProperties($filter=id eq '" + this.PROP + "')")}`); };
      let items; try { items = await q(false); } catch (e) { if (!/\(404\)/.test(String(e && e.message))) throw e; items = await q(true); }
      const m = new Map(); for (const it of items) { const p = (it.singleValueExtendedProperties || []).find(x => x.id === this.PROP); if (!p) continue; const ev = this.map(it); if (ev && ev.date <= win.to) m.set(p.value, { rid: it.id, ev }); } return m;
    },
    body(e) {
      const tz = ciTz(), b = { subject: e.summary, body: { contentType: 'text', content: e.desc || '' }, isAllDay: !!e.allDay, isReminderOn: false, showAs: e.allDay ? 'free' : 'busy' };
      if (e.allDay) { b.start = { dateTime: e.date + 'T00:00:00', timeZone: tz }; b.end = { dateTime: ciAddDays(e.date, 1) + 'T00:00:00', timeZone: tz }; } else { const en = ciEnd(e); b.start = { dateTime: e.date + 'T' + e.time + ':00', timeZone: tz }; b.end = { dateTime: en.date + 'T' + en.time + ':00', timeZone: tz }; } return b;
    },
    async put(c, s, e, h) {
      if (h) { await this.api('/me/events/' + encodeURIComponent(h.rid), { method: 'PATCH', body: this.body(e) }); return 'ok'; }
      await this.api(`/me/calendars/${encodeURIComponent(await this.own(c, false))}/events`, { method: 'POST', body: { ...this.body(e), transactionId: e.key, singleValueExtendedProperties: [{ id: this.PROP, value: e.key }] } }); return 'ok';
    },
    async remove(c, s, h) { try { await this.api('/me/events/' + encodeURIComponent(h.rid), { method: 'DELETE', want: 'none' }); } catch (e) { if (!/\(404\)/.test(String(e && e.message))) throw e; } return 'ok'; },
  },
};

/* ---------- settings of the connections (device-local) and their secrets ---------- */
function ciBlank() { return { v: 1, cals: [] }; }
function ciNorm(o) {
  const d = o && typeof o === 'object' ? o : {}, str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : ''), seen = new Set();
  const cals = (Array.isArray(d.cals) ? d.cals : []).filter(c => c && /^[a-z0-9]{4,24}$/.test(c.id || '') && CI_KINDS[c.kind] && !seen.has(c.id) && seen.add(c.id)).slice(0, 8).map(c => ({
    id: c.id, kind: c.kind, name: str(c.name, 60) || CI_KINDS[c.kind].split(' (')[0], enabled: c.enabled !== false, read: c.read !== false, write: c.kind === 'ics' ? false : c.write === true, every: CI_EVERY.some(x => x[0] === +c.every) ? +c.every : 180,
    src: /^[a-z0-9]{4,40}$/.test(c.src || '') ? c.src : '', url: c.kind === 'caldav' ? str(c.url, 400) : '', user: str(c.user, 120), gid: str(c.gid, 300), grant: { read: !!(c.grant && c.grant.read), write: !!(c.grant && c.grant.write) },
    store: c.store === 'os' || c.store === 'local' ? c.store : '', last: +c.last > 0 ? +c.last : 0, lastOk: c.lastOk === true, err: str(c.err, 200), errKind: str(c.errKind, 20), fails: Math.min(99, +c.fails || 0), next: +c.next > 0 ? +c.next : 0,
    nIn: +c.nIn || 0, nOut: +c.nOut || 0,
  }));
  return { v: 1, cals };
}
const ciCfg = () => { try { return ciNorm(JSON.parse(localStorage.getItem(CI_KEY))); } catch (e) { return ciNorm(null); } };
function ciPut(fn) { const c = ciCfg(); fn(c); try { localStorage.setItem(CI_KEY, JSON.stringify(ciNorm(c))); } catch (e) { /* storage full: the next change tries again */ } return ciCfg(); }
const ciCredId = id => 'ci-' + id;
async function ciSecret(id) { if (CI.sec[id] !== undefined) return CI.sec[id]; const v = await credGet(ciCredId(id)); if (v && typeof v === 'object') CI.sec[id] = v; return CI.sec[id] || null; }
function ciScrub(msg, c, s) { let t = String(msg == null ? '' : msg); for (const v of [s && s.url, s && s.pass, c && c.url, c && c.user]) if (v && String(v).length >= 3) t = t.split(String(v)).join('…'); return t.replace(/https?:\/\/[^\s"')]+/g, m => { try { return new URL(m).origin + '/…'; } catch (e) { return '…'; } }).slice(0, 200); }
// the same calendar has the same identity on every device (it is what the task ids are made of): from the address, never from this device
const ciSrcOf = (kind, url, user) => kind === 'google' ? 'google' : kind === 'microsoft' ? 'microsoft' : (kind === 'ics' ? 'i' : 'd') + ciHash(kind + '|' + String(url || '').trim().toLowerCase().replace(/^webcal:/, 'https:').replace(/\/+$/, '') + '|' + (user || '').toLowerCase());
const ciUrl = u => String(u || '').trim().replace(/^webcal:\/\//i, 'https://');
function ciScope(kind, read, write) { // only what was asked for
  if (kind === 'google') return [write && 'https://www.googleapis.com/auth/calendar.app.created', write && 'https://www.googleapis.com/auth/calendar.calendarlist.readonly', read && 'https://www.googleapis.com/auth/calendar.events.owned.readonly'].filter(Boolean).join(' '); // (the calendar list is only needed to find the calendar OpenTick made)
  return (write ? 'Calendars.ReadWrite' : 'Calendars.Read') + ' offline_access';
}

/* ---------- one sync of one calendar ---------- */
const ciEvery = c => c.every * 60e3;
async function ciSync(id, o = {}) {
  const c0 = ciCfg().cals.find(x => x.id === id); if (!c0 || CI.busy[id]) return { ok: false, msg: 'busy' }; CI.busy[id] = true; ciRefresh();
  const res = { ok: true, in: null, out: null, msg: '' }; let s = null;
  try {
    if (typeof Vault !== 'undefined' && Vault.locked) throw ciErr('locked', 'OpenTick is locked: unlock it first. Nothing is read or sent while it is locked.');
    const B = CI_B[c0.kind]; if (c0.kind === 'google' || c0.kind === 'microsoft') { await clReady(); const P = CL_P[c0.kind === 'google' ? 'gcal' : 'mscal']; if (!CL.tok[c0.kind === 'google' ? 'gcal' : 'mscal']) throw ciErr('auth', `Not signed in to ${P.service}. Press Connect.`); } else { s = await ciSecret(id); if (!s) throw ciErr('locked', 'The saved address or login could not be read. Open this calendar and enter it again.'); }
    const c = { ...c0 }, win = ciWindow(), force = !!o.force; if (!c.src) c.src = ciSrcOf(c.kind, s && s.url, c.user);
    if (c.read) { const r = await B.listOthers(c, s, win), a = ciApply(c.src, c.name, r.events, win, { force }); if (a.blocked) throw ciErr('safety', `Stopped: the calendar would take ${a.blocked} tasks off your list. If the calendar was really emptied, press Sync now and confirm.`); res.in = { ...a, unsupported: r.unsupported || 0 }; }
    if (c.write && B.put) { const r = await ciPush(B, c, s, win, { force }); if (r.blocked) throw ciErr('safety', `Stopped: it would remove ${r.blocked} events from the calendar. If that is right, press Sync now and confirm.`); res.out = r; if (r.failed) res.ok = false, res.msg = `${r.failed} event${r.failed === 1 ? '' : 's'} could not be saved: ${ciScrub(r.err, c, s)}`; else if (r.more) res.msg = `${r.more} more will follow on the next run.`; }
    const now = Date.now(); ciPut(x => { const y = x.cals.find(z => z.id === id); if (!y) return; y.last = now; y.lastOk = res.ok; y.err = res.ok ? '' : res.msg; y.errKind = res.ok ? '' : 'partial'; y.fails = res.ok ? 0 : y.fails + 1; y.next = now + (res.ok ? ciEvery(y) : Math.min(ciEvery(y), 5 * 60e3 * 2 ** Math.min(y.fails, 6))); if (res.in) y.nIn = res.in.added + res.in.updated; if (res.out) y.nOut = res.out.added + res.out.updated; if (!y.src) y.src = c.src; });
    logI('calendar', 'calendar synced', { kind: c.kind, in: res.in ? [res.in.added, res.in.updated, res.in.removed] : null, out: res.out ? [res.out.added, res.out.updated, res.out.removed, res.out.failed] : null });
    if (typeof render === 'function' && (res.in && (res.in.added || res.in.updated || res.in.removed))) { try { render(); } catch (e) { /* later */ } }
  } catch (e) {
    const msg = ciScrub((e && e.message) || e, c0, s), now = Date.now(); res.ok = false; res.msg = msg;
    ciPut(x => { const y = x.cals.find(z => z.id === id); if (!y) return; y.last = now; y.lastOk = false; y.err = msg; y.errKind = (e && e.bk) || 'io'; y.fails++; y.next = now + Math.min(ciEvery(y), 5 * 60e3 * 2 ** Math.min(y.fails, 6)); });
    logW('calendar', 'calendar sync failed', { kind: c0.kind, why: (e && e.bk) || 'io' });
  } finally { delete CI.busy[id]; ciRefresh(); }
  return res;
}
// the timer: only for calendars that are switched on; sleeps while locked or offline
async function ciTick() {
  try {
    if ((typeof WIDGET !== 'undefined' && WIDGET) || (typeof Vault !== 'undefined' && Vault.locked) || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
    for (const c of ciCfg().cals) if (c.enabled && (c.read || c.write) && c.next <= Date.now() && !CI.busy[c.id]) await ciSync(c.id);
  } catch (e) { /* the next tick tries again */ }
}
function ciStart() { try { if ((typeof WIDGET !== 'undefined' && WIDGET) || CI.timer || !ciCfg().cals.some(c => c.enabled)) return; setTimeout(ciTick, 30000); CI.timer = setInterval(ciTick, 60000) || 1; } catch (e) { /* none */ } }

/* ---------- connecting ---------- */
async function ciSignedIn(r) { // the sign-in came back (cloudbk.js oaDone)
  const want = r.cal || {}, kind = r.id === 'gcal' ? 'google' : 'microsoft', id = kind; // one connection per service: its id is its name
  if (!r.ok) { CI.note[id] = { ok: false, msg: 'Sign-in failed: ' + r.error }; ciRefresh(); if (typeof toast === 'function') toast('Sign-in failed: ' + r.error); return; }
  ciPut(x => { const i = x.cals.findIndex(z => z.id === id), base = { id, kind, name: CL_P[r.id].service === 'Google' ? 'Google Calendar' : 'Microsoft calendar', enabled: true, read: !!want.read, write: !!want.write, src: kind, grant: { read: !!want.read || (kind === 'microsoft' && !!want.write), write: !!want.write }, next: 0, err: '', errKind: '', fails: 0 }; if (i >= 0) x.cals[i] = { ...x.cals[i], ...base, name: x.cals[i].name, every: x.cals[i].every, gid: x.cals[i].gid }; else x.cals.push(base); });
  CI.note[id] = { ok: true, msg: 'Signed in. Reading the calendar…' }; ciRefresh(); ciStart(); const res = await ciSync(id, { manual: true });
  CI.note[id] = { ok: res.ok, msg: res.ok ? 'Connected.' + ciCounts(res) : res.msg }; ciRefresh();
}
const ciCounts = r => { const a = []; if (r.in) a.push(`${r.in.added} in, ${r.in.updated} changed, ${r.in.removed} removed`); if (r.out) a.push(`${r.out.added} sent, ${r.out.updated} updated, ${r.out.removed} taken off`); return a.length ? ' ' + a.join('; ') + '.' : ''; };
async function ciConnect(kind, read, write) {
  const pid = kind === 'google' ? 'gcal' : 'mscal', s = clSupport(pid); if (!s.ok) throw ciErr('cfg', s.why);
  await clReady(); const { url } = await oaStart(pid, { scope: ciScope(kind, read, write), cal: { read: !!read, write: !!write } }), T = TAURI();
  if (T && T.core && T.core.invoke && typeof desktopApp === 'function' && desktopApp()) { try { await T.core.invoke('link_scheme', { on: true }); } catch (e) { /* an older shell */ } }
  if (!T && typeof location !== 'undefined') { await cloudDrain(); location.assign(url); return 'pending'; } openExternal(url); return 'pending';
}
async function ciRemove(id, dropTasks) {
  const c = ciCfg().cals.find(x => x.id === id); if (!c) return;
  if (c.kind === 'google' || c.kind === 'microsoft') { await clReady(); const pid = c.kind === 'google' ? 'gcal' : 'mscal', P = CL_P[pid], t = CL.tok[pid]; delete CL.tok[pid]; CL.cfg[pid] = { ...clCfg(pid), on: false }; cloudSave();
    if (t && P.revoke) { try { await httpx('POST', `${P.revoke}?token=${encodeURIComponent(t.refresh || t.access)}`, { 'Content-Type': 'application/x-www-form-urlencoded' }, ''); } catch (e) { logW('calendar', 'could not tell the service to revoke the access'); } } }
  await credDrop(ciCredId(id)); delete CI.sec[id];
  if (dropTasks && c.src) { const n = S.tasks.length; S.tasks = S.tasks.filter(t => !(t.cal && t.cal.s === c.src && t.status === 'open')); if (S.tasks.length !== n) save(); }
  ciPut(x => { x.cals = x.cals.filter(y => y.id !== id); }); logI('calendar', 'a calendar was removed', { kind: c.kind, tasks: !!dropTasks });
}

/* ---------- the export ---------- */
async function ciExport(as, done) {
  const win = ciWindow(Date.now(), 30, 365), evs = ciDesired(win, { done: !!done }), text = icsBuild(evs, { as, name: 'OpenTick' });
  const ok = await saveText('opentick-tasks.ics', text, 'text/calendar'); return { ok, n: evs.length };
}

/* ---------- the page ---------- */
const ciWhere = c => c.kind === 'google' ? 'your Google account' : c.kind === 'microsoft' ? 'your Microsoft account' : c.kind === 'caldav' ? 'the calendar server' : 'the calendar address';
function ciRowHtml(c) {
  const id = esc(c.id), note = CI.note[c.id], oauth = c.kind === 'google' || c.kind === 'microsoft', busy = !!CI.busy[c.id], needMore = oauth && ((c.read && !c.grant.read) || (c.write && !c.grant.write));
  const st = busy ? 'Syncing…' : c.last ? `${c.lastOk ? 'Last synced' : 'Last try'} ${esc(bkWhen(c.last))}${c.lastOk ? ` · ${c.nIn} in, ${c.nOut} out` : ''}` : 'Not synced yet';
  const body = (note ? `<p class="${note.ok ? 'hint' : 'bk-err'}" role="${note.ok ? 'status' : 'alert'}">${esc(note.msg)}</p>` : '') + (c.err && !(note && !note.ok) ? `<p class="bk-err" role="alert">${esc(c.err)}</p>` : '');
  return `<div class="ic-row" data-icrow="${id}"><div class="mrow tight"><b>${esc(c.name)}</b><span class="hint">${esc(CI_KINDS[c.kind].split(' (')[0])}</span><label class="chkl"><input type="checkbox" data-ci="enabled" data-id="${id}"${c.enabled ? ' checked' : ''}> Keep in sync</label></div>`
    + `<div class="mrow tight"><label class="chkl"><input type="checkbox" data-ci="read" data-id="${id}"${c.read ? ' checked' : ''}> Bring its events in as tasks</label>`
    + (c.kind === 'ics' ? '' : `<label class="chkl"><input type="checkbox" data-ci="write" data-id="${id}"${c.write ? ' checked' : ''}> Put my tasks with a date on it</label>`) + '</div>'
    + (needMore ? `<p class="hint">This needs more permission than you gave when you signed in. <button class="btn sm" data-ci-a="connect" data-id="${id}">Allow it…</button></p>` : '')
    + `<div class="mrow tight"><label>Sync<select data-ci="every" data-id="${id}">${opts(CI_EVERY, c.every)}</select></label><span class="hint" role="status">${st}</span></div>`
    + body + `<div class="mrow tight"><button class="btn sm" data-ci-a="sync" data-id="${id}"${busy ? ' disabled' : ''}>Sync now</button>${oauth ? `<button class="btn sm" data-ci-a="connect" data-id="${id}">Reconnect</button>` : ''}<button class="btn sm" data-ci-a="remove" data-id="${id}">${oauth ? 'Disconnect' : 'Remove'}</button></div></div>`;
}
function ciDraftHtml(d) {
  const note = CI.note[d.id], id = esc(d.id), fld = (k, label, type, ph, val) => `<label>${label}<input data-cif="${k}" type="${type}" value="${esc(val || '')}" placeholder="${esc(ph || '')}" autocomplete="off" spellcheck="false"></label>`;
  const oauth = d.kind === 'google' || d.kind === 'microsoft', P = oauth ? CL_P[d.kind === 'google' ? 'gcal' : 'mscal'] : null, sup = P ? clSupport(d.kind === 'google' ? 'gcal' : 'mscal') : { ok: true };
  let f = fld('name', 'Name (for you)', 'text', CI_KINDS[d.kind].split(' (')[0], d.name === d.kind ? '' : d.name);
  if (d.kind === 'ics') f += fld('url', 'Calendar address (it may hold a secret: treat it like a password)', 'password', 'https://…/calendar.ics', d.url);
  else if (d.kind === 'caldav') f += fld('url', 'Address of the calendar itself', 'url', 'https://cloud.example.com/remote.php/dav/calendars/me/personal/', d.url) + fld('user', 'User name', 'text', '', d.user) + fld('pass', 'Password (iCloud, Fastmail and others need an app-specific password)', 'password', '', d.pass);
  else f += `<label class="chkl"><input type="checkbox" data-cif="read"${d.read ? ' checked' : ''}> Bring events from my main calendar in as tasks (${oauth && d.kind === 'google' ? 'read-only, calendars you own' : 'read-only'})</label><label class="chkl"><input type="checkbox" data-cif="write"${d.write ? ' checked' : ''}> Put my tasks with a date on a calendar named “OpenTick”${d.kind === 'microsoft' ? ' (Microsoft only offers a permission that covers all your calendars for this)' : ' (OpenTick can only change that calendar)'}</label>${sup.ok ? '' : `<p class="hint">${esc(sup.why)}</p>`}`;
  return `<div class="ic-row" data-icrow="${id}"><div class="mrow tight"><b>${esc(CI_KINDS[d.kind])}</b></div><div class="form">${f}</div><div class="mrow tight">`
    + (oauth ? `<button class="btn pri sm" data-ci-a="connect" data-id="${id}"${sup.ok ? '' : ' disabled'}>Sign in…</button>` : `<button class="btn pri sm" data-ci-a="save" data-id="${id}">Test and add</button>`) + `<button class="btn sm" data-ci-a="cancel" data-id="${id}">Cancel</button></div>`
    + (note ? `<p class="${note.ok ? 'hint' : 'bk-err'}" role="${note.ok ? 'status' : 'alert'}">${esc(note.msg)}</p>` : '') + '</div>';
}
function ciHtml() {
  const cfg = ciCfg(), d = CI.draft, where = typeof secretWhere === 'function' ? secretWhere() : 'this device’s storage';
  return `<p class="hint">Keep OpenTick and your calendar in step. <b>Nothing is contacted until you add a calendar here</b>; your tasks are never sent anywhere you did not choose, and addresses, logins and sign-ins are kept in ${esc(where)}, never in your data, a backup or the log.</p>`
    + `<h4>Save as a calendar file</h4><div class="mrow tight"><label>Show tasks as<select data-ci="xas"><option value="event">Events (every calendar app)</option><option value="todo">To-dos (Reminders, Thunderbird, Tasks)</option></select></label><label class="chkl"><input type="checkbox" data-ci="xdone"> Include finished tasks</label><button class="btn sm" data-ci-a="export">Save .ics file</button></div>`
    + `<p class="hint">Open tasks with a date, 30 days back to a year ahead (repeating tasks are written out date by date). A file does not update itself: for a calendar that stays up to date use CalDAV, Google or Microsoft below.</p>`
    + `<h4>Connected calendars</h4>` + (cfg.cals.length ? cfg.cals.map(ciRowHtml).join('') : '<p class="hint">None yet.</p>') + (d ? ciDraftHtml(d) : '')
    + (!d && cfg.cals.length < 8 ? `<div class="mrow tight"><label>Add a calendar<select data-ci="add" aria-label="Add a calendar"><option value="">Choose…</option>${Object.entries(CI_KINDS).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select></label></div>` : '')
    + `<details class="bk-limits"><summary>What this can and cannot do</summary><ul class="hint"><li>Events come in as tasks in a list “Calendar: …”; they are copies. Change them in the calendar. Marking one done here stays.</li><li>Tasks go out as events on a calendar of their own (Google, Microsoft) or the calendar you chose (CalDAV). Finished, won’t-do and expired tasks are taken off. Events you add to the OpenTick calendar yourself are never touched.</li><li>Calendars built into this device (Android, iOS, macOS, Windows) cannot be reached from here: use the account behind them, or a file.</li><li>Sync runs while OpenTick is open, on the schedule you pick, and when you press Sync now.</li><li>Google: OpenTick may change only the calendar it made. Microsoft has no narrower permission than “all calendars”. Disconnecting deletes the sign-in here and asks Google to revoke it; Microsoft has no such call for apps, so remove OpenTick at account.microsoft.com → Privacy → Apps and services (or myapps.microsoft.com for a work account).</li></ul></details>`;
}
function ciRefresh() { try { const a = typeof document !== 'undefined' && document.activeElement; if (a && a.closest && a.closest('[data-panel="calint"]') && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return; if (typeof setPanelRefresh === 'function') setPanelRefresh('calint'); } catch (e) { /* a repaint must never stop a sync */ } }
const ciRead = (m, id) => { const row = $(`.ic-row[data-icrow="${CSS.escape(id)}"]`, m); return { g: k => { const e = row && row.querySelector(`[data-cif="${k}"]`); return e ? (e.type === 'checkbox' ? e.checked : String(e.value).trim()) : null; } }; };
async function ciAdd(m, id) {
  const d = CI.draft; if (!d || d.id !== id) return; const { g } = ciRead(m, id), note = (ok, msg) => { CI.note[id] = { ok, msg }; ciRefresh(); return ok; };
  d.name = g('name') || d.kind; d.url = g('url') || ''; d.user = g('user') || ''; d.pass = g('pass') || ''; // (kept in memory only, so a failed test does not lose what was typed)
  const name = g('name') || CI_KINDS[d.kind].split(' (')[0], url = ciUrl(g('url')), user = g('user') || '', pass = g('pass') || '';
  if (!url) return note(false, 'Enter the address.'); const bad = typeof bksUrlCheck === 'function' ? bksUrlCheck(url) : ''; if (bad) return note(false, bad);
  if (d.kind === 'caldav' && !user) return note(false, 'Enter the user name.');
  const s = d.kind === 'ics' ? { url } : { pass }, c = { id, kind: d.kind, name, enabled: true, read: true, write: false, every: 180, src: ciSrcOf(d.kind, url, user), url: d.kind === 'caldav' ? url : '', user }; note(true, 'Testing…');
  let probe; try { probe = await CI_B[d.kind].probe(d.kind === 'caldav' ? { ...c, url } : c, s); } catch (e) { return note(false, ciScrub((e && e.message) || e, c, s)); }
  if (d.kind === 'caldav') c.write = true; if (!g('name') && probe && probe.name) c.name = probe.name.slice(0, 60);
  c.store = await credPut(ciCredId(id), s); CI.sec[id] = s; ciPut(x => { x.cals = x.cals.filter(y => y.id !== id).concat([{ ...c }]); }); CI.draft = null; delete CI.note[id]; ciStart(); logI('calendar', 'a calendar was added', { kind: d.kind, store: c.store });
  const r = await ciSync(id, { manual: true }); CI.note[id] = { ok: r.ok, msg: r.ok ? 'Connected.' + ciCounts(r) : r.msg }; ciRefresh();
}
function ciOnChange(e) {
  const el = e.target, k = el.dataset && el.dataset.ci; if (!k) { const f = el.dataset && el.dataset.cif; if (f && CI.draft && (f === 'read' || f === 'write')) { CI.draft[f] = el.checked; return true; } return false; } const id = el.dataset.id;
  const set = fn => { ciPut(c => { const y = c.cals.find(z => z.id === id); if (y) fn(y); }); return true; };
  if (k === 'enabled') { set(y => { y.enabled = el.checked; y.next = 0; }); if (el.checked) ciStart(); return true; }
  if (k === 'read') { set(y => { y.read = el.checked; y.next = 0; }); ciRefresh(); return true; } if (k === 'write') { set(y => { y.write = el.checked; y.next = 0; }); ciRefresh(); return true; }
  if (k === 'every') return set(y => { y.every = +el.value; });
  if (k === 'xas' || k === 'xdone') return true;
  if (k === 'add') { if (CI_KINDS[el.value]) { CI.draft = { id: Math.random().toString(36).slice(2, 10).padEnd(8, 'x'), kind: el.value, name: el.value, url: '', user: '', read: true, write: el.value === 'google' || el.value === 'microsoft' ? false : true }; ciRefresh(); } return true; }
  return false;
}
function ciOnClick(e, m) {
  const b = e.target.closest && e.target.closest('[data-ci-a]'); if (!b) return false; const a = b.dataset.ciA, id = b.dataset.id;
  if (a === 'export') { (async () => { const as = (m.querySelector('[data-ci=xas]') || {}).value === 'todo' ? 'todo' : 'event', r = await ciExport(as, !!(m.querySelector('[data-ci=xdone]') || {}).checked); if (typeof toast === 'function') toast(r.ok ? `Saved ${r.n} item${r.n === 1 ? '' : 's'} to a calendar file.` : 'Nothing was saved.'); })(); return true; }
  if (a === 'cancel') { CI.draft = null; delete CI.note[id]; ciRefresh(); return true; }
  if (a === 'save') { ciAdd(m, id); return true; }
  if (a === 'sync') { (async () => { const c = ciCfg().cals.find(x => x.id === id); const force = !!(c && c.errKind === 'safety' && await askConfirm('The last run stopped because it would have removed many items. Go ahead and apply it?', 'Apply')); await ciSync(id, { manual: true, force }); })(); return true; }
  if (a === 'connect') { (async () => { const c = ciCfg().cals.find(x => x.id === id) || CI.draft; if (!c) return; if (!c.read && !c.write) { CI.note[id] = { ok: false, msg: 'Choose what OpenTick may do: bring events in, send tasks out, or both.' }; ciRefresh(); return; } try { await ciConnect(c.kind, !!c.read, !!c.write); } catch (er) { CI.note[id] = { ok: false, msg: String((er && er.message) || er) }; ciRefresh(); } })(); return true; }
  if (a === 'remove') { (async () => { const c = ciCfg().cals.find(x => x.id === id); if (!c) return; if (!(await askConfirm(`${c.kind === 'google' || c.kind === 'microsoft' ? 'Disconnect' : 'Remove'} “${c.name}”? OpenTick stops syncing and forgets the address and login. Events already on the calendar stay there.`, 'Remove'))) return; const has = S.tasks.some(t => t.cal && t.cal.s === c.src && t.status === 'open'); const drop = has && await askConfirm('Also take the tasks that came from this calendar off your lists? (Finished ones stay.)', 'Take off'); await ciRemove(id, drop); ciRefresh(); })(); return true; }
  return false;
}
// rows for the diagnostics report: kinds and counts only; never an address, user name, calendar id or token
function icDiag(ids) {
  const cfg = ciCfg(), out = [['cal', 'Calendar connections', String(cfg.cals.length)]];
  if (cfg.cals.length) { out.push(['calKinds', 'Calendar kinds', cfg.cals.map(c => c.kind + (c.enabled ? '' : ' (off)') + (c.read ? ' ↓' : '') + (c.write ? ' ↑' : '')).join(', ')]); out.push(['calState', 'Calendar last sync', cfg.cals.map(c => c.kind + ': ' + (c.last ? (c.lastOk ? 'ok' : 'failed' + (c.errKind ? ' (' + c.errKind + ')' : '')) : 'never')).join(', ')]); }
  if (ids) for (const c of cfg.cals) if (c.url) { try { out.push(['calHost_' + c.id, 'Calendar server (' + c.kind + ')', new URL(c.url).host]); } catch (e) { /* not an address */ } }
  return out;
}
SET_REG.push(() => setPanel({ tab: 'widgets', id: 'calint', order: 70, title: 'Calendars', html: ciHtml, onChange: ciOnChange, onClick: ciOnClick }));
