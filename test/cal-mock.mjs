// In-process fakes of the calendar services OpenTick talks to, behind a single fetch(): CalDAV (RFC 4791: PROPFIND, REPORT, PUT/DELETE with ETags), Google Calendar v3,
// Microsoft Graph calendars, an .ics feed, and the two OAuth token endpoints. They check the things a real server checks (login, If-Match / If-None-Match, event ids that
// stay taken after a delete, Prefer headers) so a test fails where the real service would. Not a substitute for a live account.
const xml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const unfold = t => t.replace(/\r?\n[ \t]/g, '');
export function calServices() {
  const S = { log: [], dav: null, google: null, ms: null, feeds: new Map(), tokens: [], revoked: [], n: 0 };
  /* ---------- CalDAV ---------- */
  const dav = S.dav = { base: 'https://cal.example.com/dav/cal/', user: 'me', pass: 'secret', res: new Map(), n: 0, reports: [], puts: [], deletes: [], afterReport: null, notCalendar: false, todoOnly: false, fail: 0,
    seed(name, ics) { dav.res.set(dav.base + name, { etag: '"s' + ++dav.n + '"', data: ics }); },
    handle(method, url, h, body) {
      const auth = h.Authorization || h.authorization; if (auth !== 'Basic ' + Buffer.from(dav.user + ':' + dav.pass).toString('base64')) return [401, ''];
      if (dav.fail) return [dav.fail, ''];
      const u = url.replace(/\/?$/, '/'), mk = (st, b, hd = {}) => [st, b, hd];
      if (method === 'PROPFIND') { if (u !== dav.base && u !== 'https://cal.example.com/dav/') return mk(404, ''); const cal = u === dav.base && !dav.notCalendar;
        return mk(207, `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:response><d:href>${u.replace('https://cal.example.com', '')}</d:href><d:propstat><d:prop><d:resourcetype><d:collection/>${cal ? '<c:calendar/>' : ''}</d:resourcetype><d:displayname>Personal</d:displayname>${cal ? `<c:supported-calendar-component-set><c:comp name="${dav.todoOnly ? 'VTODO' : 'VEVENT'}"/></c:supported-calendar-component-set>` : ''}</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>`); }
      if (method === 'REPORT') { dav.reports.push(body); if (!/calendar-query/.test(body) || !/time-range start="\d{8}T000000Z" end="\d{8}T000000Z"/.test(body)) return mk(400, 'bad query');
        const rows = [...dav.res].map(([href, r]) => `<d:response><d:href>${href.replace('https://cal.example.com', '').replace(/ /g, '%20')}</d:href><d:propstat><d:prop><d:getetag>${xml(r.etag)}</d:getetag><c:calendar-data>${xml(r.data)}</c:calendar-data></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`).join('');
        if (dav.afterReport) dav.afterReport(); // (a change made by someone else right after we looked; the hook clears itself)
        return mk(207, `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">${rows}</d:multistatus>`); }
      if (method === 'PUT') { dav.puts.push({ url, body, h }); if (/^METHOD:/m.test(body)) return mk(400, 'METHOD is not allowed in a calendar object resource'); if (!/BEGIN:VEVENT/.test(body)) return mk(400, 'no event'); if (!/^text\/calendar/.test(h['Content-Type'] || '')) return mk(415, '');
        const cur = dav.res.get(url), inm = h['If-None-Match'], im = h['If-Match']; if (inm === '*' && cur) return mk(412, ''); if (im && (!cur || cur.etag !== im)) return mk(412, ''); if (!cur && !inm && im) return mk(412, '');
        dav.res.set(url, { etag: '"e' + ++dav.n + '"', data: body }); return mk(cur ? 204 : 201, ''); }
      if (method === 'DELETE') { dav.deletes.push(url); const cur = dav.res.get(url); if (!cur) return mk(404, ''); if (h['If-Match'] && h['If-Match'] !== cur.etag) return mk(412, ''); dav.res.delete(url); return mk(204, ''); }
      return mk(405, '');
    },
    events() { return [...dav.res.values()].map(r => unfold(r.data)); },
  };
  /* ---------- Google Calendar ---------- */
  const g = S.google = { token: 'gtok', cals: new Map(), primary: [], events: new Map(), n: 0, pageSize: 0, created: 0,
    handle(method, path, q, h, body) {
      if (h.Authorization !== 'Bearer ' + g.token) return [401, { error: { code: 401 } }];
      const j = o => [200, o], err = (c, m) => [c, { error: { code: c, message: m } }]; let m;
      if (method === 'GET' && path === '/users/me/calendarList') return j({ items: [{ id: 'me@example.com', summary: 'me', primary: true, accessRole: 'owner' }, ...[...g.cals].map(([id, c]) => ({ id, summary: c.summary, accessRole: 'owner' }))] });
      if (method === 'POST' && path === '/calendars') { const b = JSON.parse(body), id = 'cal' + ++g.n + '@group.calendar.google.com'; g.created++; g.cals.set(id, { summary: b.summary, timeZone: b.timeZone }); g.events.set(id, new Map()); return j({ id, summary: b.summary }); }
      if (method === 'GET' && path === '/calendars/primary/events') {
        if (!q.get('timeMin') || !q.get('timeMax') || q.get('singleEvents') !== 'true') return err(400, 'need a window and singleEvents');
        const all = g.primary, pg = +q.get('pageToken') || 0, size = g.pageSize || all.length || 1, items = all.slice(pg, pg + size); return j({ items, ...(pg + size < all.length ? { nextPageToken: String(pg + size) } : {}) });
      }
      if ((m = path.match(/^\/calendars\/([^/]+)\/events(?:\/([^/]+))?$/))) {
        const cid = decodeURIComponent(m[1]), eid = m[2] && decodeURIComponent(m[2]), evs = g.events.get(cid); if (!evs) return err(404, 'Not Found');
        if (method === 'GET' && !eid) { if (q.get('privateExtendedProperty') !== 'opentick=1') return err(400, 'unexpected filter'); return j({ items: [...evs.values()].filter(e => !e.deleted && (e.extendedProperties || {}).private && e.extendedProperties.private.opentick === '1') }); }
        if (method === 'POST' && !eid) { const b = JSON.parse(body); if (b.id && evs.has(b.id)) return err(409, 'The requested identifier already exists.'); if (b.id && !/^[a-v0-9]{5,1024}$/.test(b.id)) return err(400, 'Invalid resource id value'); const id = b.id || 'g' + ++g.n; evs.set(id, { ...b, id }); return j(evs.get(id)); }
        if (method === 'PUT' && eid) { if (!evs.has(eid)) return err(404, 'Not Found'); const b = JSON.parse(body); evs.set(eid, { ...b, id: eid }); return j(evs.get(eid)); }
        if (method === 'DELETE' && eid) { const e = evs.get(eid); if (!e) return err(404, 'Not Found'); if (e.deleted) return err(410, 'Resource has been deleted'); evs.set(eid, { ...e, deleted: true }); return [204, null]; }
      }
      return err(404, 'no such route ' + method + ' ' + path);
    },
  };
  /* ---------- Microsoft Graph ---------- */
  const PROP = 'String {00020329-0000-0000-C000-000000000046} Name opentick-key';
  const ms = S.ms = { token: 'mtok', cals: new Map(), view: [], events: new Map(), n: 0, created: 0, prefers: [], pageSize: 0,
    handle(method, path, q, h, body) {
      if (h.Authorization !== 'Bearer ' + ms.token) return [401, { error: { code: 'InvalidAuthenticationToken' } }];
      ms.prefers.push(h.Prefer || ''); if (!/outlook\.timezone="[\w/+-]+"/.test(h.Prefer || '')) return [400, { error: { code: 'bad Prefer' } }];
      const j = o => [200, o], err = (c, m) => [c, { error: { code: m } }]; let m;
      const paged = (arr, base) => { const pg = +q.get('$skip') || 0, size = ms.pageSize || arr.length || 1; return { value: arr.slice(pg, pg + size), ...(pg + size < arr.length ? { '@odata.nextLink': 'https://graph.microsoft.com/v1.0' + base + (base.includes('?') ? '&' : '?') + '$skip=' + (pg + size) } : {}) }; };
      const show = e => ({ ...e, start: { ...e.start, dateTime: e.start.dateTime.replace(/(:\d\d)$/, '$1.0000000') }, end: { ...e.end, dateTime: e.end.dateTime.replace(/(:\d\d)$/, '$1.0000000') } });
      if (method === 'GET' && path === '/me/calendarView') { if (!/^\d{4}-\d\d-\d\dT/.test(q.get('startDateTime') || '') || !q.get('endDateTime')) return err(400, 'window'); return j(paged(ms.view, '/me/calendarView?' + [...q].filter(([k]) => k !== '$skip').map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&'))); }
      if (method === 'GET' && path === '/me/calendars') return j({ value: [{ id: 'default', name: 'Calendar' }, ...[...ms.cals].map(([id, c]) => ({ id, name: c.name }))] });
      if (method === 'POST' && path === '/me/calendars') { const b = JSON.parse(body), id = 'mcal' + ++ms.n; ms.created++; ms.cals.set(id, { name: b.name }); ms.events.set(id, new Map()); return [201, { id, name: b.name }]; }
      if ((m = path.match(/^\/me\/calendars\/([^/]+)\/events$/))) {
        const evs = ms.events.get(decodeURIComponent(m[1])); if (!evs) return err(404, 'ErrorItemNotFound');
        if (method === 'GET') { if (!/singleValueExtendedProperties/.test(q.get('$expand') || '') || !(q.get('$expand') || '').includes(PROP)) return err(400, 'expand'); return j(paged([...evs.values()].map(e => ({ ...show(e), singleValueExtendedProperties: e.singleValueExtendedProperties || [] })), path + '?' + [...q].filter(([k]) => k !== '$skip').map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&'))); /* a real next link keeps every query option */ }
        if (method === 'POST') { const b = JSON.parse(body); if (b.transactionId && [...evs.values()].some(e => e.transactionId === b.transactionId)) return j([...evs.values()].find(e => e.transactionId === b.transactionId)); const id = 'ev' + ++ms.n; evs.set(id, { ...b, id }); ms.owner = ms.owner || {}; ms.owner[id] = decodeURIComponent(m[1]); return [201, evs.get(id)]; }
      }
      if ((m = path.match(/^\/me\/events\/([^/]+)$/))) { const id = decodeURIComponent(m[1]), cal = [...ms.events.values()].find(e => e.has(id)); if (!cal) return err(404, 'ErrorItemNotFound');
        if (method === 'PATCH') { cal.set(id, { ...cal.get(id), ...JSON.parse(body) }); return j(cal.get(id)); } if (method === 'DELETE') { cal.delete(id); return [204, null]; } }
      return err(404, 'no such route ' + method + ' ' + path);
    },
  };
  /* ---------- the router ---------- */
  S.fetch = async (url, init = {}) => {
    const method = init.method || 'GET', h = init.headers || {}, u = new URL(url), body = init.body == null ? '' : typeof init.body === 'string' ? init.body : Buffer.from(init.body).toString();
    S.log.push(method + ' ' + u.origin + u.pathname); let r;
    if (u.origin === 'https://cal.example.com') r = dav.handle(method, u.origin + u.pathname, h, body);
    else if (u.origin === 'https://www.googleapis.com' && u.pathname.startsWith('/calendar/v3/')) r = g.handle(method, u.pathname.slice('/calendar/v3'.length).replace(/%40/g, '@'), u.searchParams, h, body);
    else if (u.origin === 'https://graph.microsoft.com' && u.pathname.startsWith('/v1.0/')) r = ms.handle(method, u.pathname.slice('/v1.0'.length), u.searchParams, h, body);
    else if (u.origin === 'https://oauth2.googleapis.com' && u.pathname === '/token' || (u.origin === 'https://login.microsoftonline.com' && /\/token$/.test(u.pathname))) {
      const f = new URLSearchParams(body); S.tokens.push(Object.fromEntries(f)); const who = u.origin.includes('google') ? 'g' : 'm';
      if (f.get('grant_type') === 'authorization_code') { if (!f.get('code_verifier') || f.get('code') !== 'good-code') r = [400, { error: 'invalid_grant', error_description: 'bad code' }]; else r = [200, { access_token: who === 'g' ? g.token : ms.token, refresh_token: who + '-refresh-1', expires_in: 3600 }]; }
      else if (f.get('grant_type') === 'refresh_token' && S.refuseRefresh) r = [400, { error: 'invalid_grant', error_description: 'Token has been expired or revoked.' }];
      else if (f.get('grant_type') === 'refresh_token') { const n = ++S.n; if (who === 'g') g.token = 'gtok' + n; else ms.token = 'mtok' + n; r = [200, { access_token: who === 'g' ? g.token : ms.token, expires_in: 3600, ...(who === 'm' ? { refresh_token: 'm-refresh-' + (n + 1) } : {}) }]; }
      else r = [400, { error: 'unsupported_grant_type' }];
    } else if (u.origin === 'https://oauth2.googleapis.com' && u.pathname === '/revoke') { S.revoked.push(u.searchParams.get('token')); r = [200, {}]; }
    else if (S.feeds.has(u.href)) { const f = S.feeds.get(u.href); r = typeof f === 'number' ? [f, ''] : [200, f, { 'Content-Type': 'text/calendar' }]; }
    else r = [404, ''];
    const [st, b, hd] = r; const text = b == null ? null : typeof b === 'string' ? b : JSON.stringify(b);
    return new Response(st === 204 ? null : text, { status: st, headers: { 'Content-Type': typeof b === 'object' && b ? 'application/json' : 'text/plain', ...(hd || {}) } });
  };
  S.calls = (re) => S.log.filter(l => re.test(l)).length;
  return S;
}
