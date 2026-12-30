"""Settings → Widgets & integrations → Calendars in a real browser: nothing is contacted until a calendar is added, saving tasks as an .ics file (a real download), adding an
iCalendar address and a CalDAV calendar through the page (fake servers answer through Playwright's network layer), the address/password never reaching the saved settings, and
that nothing is cut off or overflows on a phone in portrait and landscape, with every control reachable by scrolling."""
import datetime, http.server, json, pathlib, socketserver, threading, urllib.parse
from playwright.sync_api import sync_playwright
from lib import DIST, chromium

root = pathlib.Path(DIST).parent
class Q(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=str(root), **k)
    def log_message(s, *a): pass
srv = socketserver.TCPServer(('127.0.0.1', 0), Q); port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()

FEED = 'https://feeds.example.com/private/abc123-secret-token/basic.ics'; PASS = 'dav-pass-777'
today = datetime.date.today(); d1 = (today + datetime.timedelta(days=3)).strftime('%Y%m%d'); d2 = (today + datetime.timedelta(days=10)).strftime('%Y%m%d'); tomorrow = (today + datetime.timedelta(days=1)).isoformat()
ICS = ('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//x//y//EN\r\nX-WR-CALNAME:Club\r\n'
       f'BEGIN:VEVENT\r\nUID:a1\r\nDTSTART:{d1}T190000\r\nDTEND:{d1}T203000\r\nSUMMARY:Choir\\, rehearsal\r\nEND:VEVENT\r\n'
       f'BEGIN:VEVENT\r\nUID:a2\r\nDTSTART;VALUE=DATE:{d2}\r\nDTEND;VALUE=DATE:{d2}\r\nSUMMARY:Club day\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n')
seen, puts = [], []
def feed(route, req):
    seen.append(req.method + ' ' + req.url); return route.fulfill(status=200, headers={'Access-Control-Allow-Origin': '*', 'Content-Type': 'text/calendar'}, body=ICS)
def dav(route, req):
    seen.append(req.method + ' ' + req.url); H = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*'}
    if req.headers.get('authorization') != 'Basic ' + __import__('base64').b64encode(('me:' + PASS).encode()).decode(): return route.fulfill(status=401, headers=H, body='')
    if req.method == 'OPTIONS': return route.fulfill(status=204, headers=H)
    if req.method == 'PROPFIND': return route.fulfill(status=207, headers=H, body='<?xml version="1.0"?><d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:response><d:href>/dav/cal/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/><c:calendar/></d:resourcetype><d:displayname>Personal</d:displayname></d:prop></d:propstat></d:response></d:multistatus>')
    if req.method == 'REPORT': return route.fulfill(status=207, headers=H, body='<?xml version="1.0"?><d:multistatus xmlns:d="DAV:"></d:multistatus>')
    if req.method == 'PUT': puts.append({'inm': req.headers.get('if-none-match'), 'ct': req.headers.get('content-type'), 'body': req.post_data}); return route.fulfill(status=201, headers=H, body='')
    return route.fulfill(status=405, headers=H, body='')

def open_tab(pg):
    pg.evaluate("openSettings()"); pg.wait_for_selector('.stab', state='attached')
    pg.evaluate("U.setTab='widgets'; document.querySelectorAll('.stab').forEach(t=>t.hidden=t.dataset.tab!=='widgets')")
    pg.wait_for_selector('.spanel[data-panel=calint]')

def no_overflow(pg, label):
    r = pg.evaluate("""()=>{ const p=document.querySelector('.spanel[data-panel=calint]'); if(!p) return 'no panel'; const out=[]; const sc=p.closest('.stab')||p;
      if (sc.scrollWidth > sc.clientWidth + 1) out.push('the tab scrolls sideways: '+sc.scrollWidth+' > '+sc.clientWidth);
      const lim = sc.getBoundingClientRect().right + 1;
      for (const e of p.querySelectorAll('input,select,button,label,summary,.ic-row,p')) { const b=e.getBoundingClientRect(); if(!b.width||!b.height) continue; if (b.right > lim) out.push((e.dataset.cif||e.dataset.ci||e.dataset.ciA||e.tagName)+' sticks out by '+Math.round(b.right-lim)); }
      return out.slice(0,5).join('; '); }""")
    assert not r, f'{label}: {r}'

def reachable(pg, sel, label):
    el = pg.locator(sel).first; el.scroll_into_view_if_needed(); b = el.bounding_box(); vp = pg.viewport_size
    assert b and b['y'] >= -1 and b['y'] + b['height'] <= vp['height'] + 1 and b['x'] >= -1 and b['x'] + b['width'] <= vp['width'] + 1, f'{label}: {sel} is cut off ({b}) in {vp}'

SEED = """ciPut(x => { x.cals.push({ id: 'icsrow01', kind: 'ics', name: 'A very long calendar name that goes on and on and on and on', enabled: true, read: true, every: 180, src: 'iabc', last: Date.now(), lastOk: false, err: 'The calendar address answered 500, which is a long explanation of what went wrong with it today.', errKind: 'io' });
  x.cals.push({ id: 'google', kind: 'google', name: 'Google Calendar', enabled: true, read: true, write: true, every: 60, src: 'google', grant: { read: true, write: false }, last: Date.now(), lastOk: true, nIn: 12, nOut: 3 }); }); 0"""

with sync_playwright() as p:
    b = chromium(p); ctx = b.new_context(viewport={'width': 1280, 'height': 800}, accept_downloads=True)
    ctx.add_init_script("delete window.showSaveFilePicker"); ctx.route('https://feeds.example.com/**', feed); ctx.route('https://cal.example.com/**', dav)
    pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    pg.goto(f'http://127.0.0.1:{port}/index.html'); pg.wait_for_selector('#main'); pg.wait_for_timeout(500)
    open_tab(pg); panel = pg.locator('.spanel[data-panel=calint]'); t = panel.inner_text()
    assert 'calendars' in t.lower() and 'Nothing is contacted until you add a calendar' in t and 'cannot be reached from here' in panel.text_content(), t[:400]  # (the last one sits in a closed “what this can and cannot do” box)
    assert not seen and pg.evaluate("ciCfg().cals.length") == 0 and pg.evaluate("CI.timer") == 0, ('nothing is contacted or scheduled by opening the page', seen)
    assert 'Widgets & links' not in pg.inner_text('#modal')
    # a real file
    pg.evaluate(f"S.tasks.push(newTask({{ title: 'Pay rent, now', due: '{tomorrow}', time: '09:00', dur: 45 }})); S.tasks.push(newTask({{ title: 'Old thing', due: '{tomorrow}', status: 'done' }})); flush(); 0")
    with pg.expect_download() as dl: pg.click('[data-ci-a=export]')
    f = dl.value; assert f.suggested_filename == 'opentick-tasks.ics'; body = pathlib.Path(f.path()).read_bytes().decode()
    assert body.startswith('BEGIN:VCALENDAR\r\n') and 'METHOD:PUBLISH' in body, body[:300]
    assert 'SUMMARY:Pay rent\\, now' in body, 'the task is in the file: ' + str([l for l in body.split('\r\n') if l.startswith('SUMMARY')])
    assert 'Old thing' not in body, 'finished tasks only when asked for'
    pg.select_option('[data-ci=xas]', 'todo'); pg.check('[data-ci=xdone]')
    with pg.expect_download() as dl2: pg.click('[data-ci-a=export]')
    b2 = pathlib.Path(dl2.value.path()).read_bytes().decode(); assert 'BEGIN:VTODO' in b2 and 'STATUS:COMPLETED' in b2 and 'Old thing' in b2, b2[:400]
    assert not seen, 'saving a file contacts no one'
    # an iCalendar address through the page
    pg.select_option('select[data-ci=add]', 'ics'); pg.wait_for_selector('[data-cif=url]')
    pg.fill('[data-cif=name]', 'Club'); pg.fill('[data-cif=url]', FEED); pg.click('[data-ci-a=save]')
    pg.wait_for_function("document.querySelector('.spanel[data-panel=calint]').innerText.includes('Connected.')", timeout=15000)
    assert pg.evaluate("S.tasks.filter(t => t.cal).map(t => t.title).sort().join('|')") == 'Choir, rehearsal|Club day', pg.evaluate("JSON.stringify(S.tasks.filter(t=>t.cal))")
    assert pg.evaluate("S.lists.some(l => l.name === 'Calendar: Club')"); n = len([s for s in seen if urllib.parse.urlsplit(s.split(' ', 1)[1]).hostname == 'feeds.example.com']); assert n >= 2, seen  # (the test, then the first sync)
    cfg = pg.evaluate("localStorage.getItem('opentick.cal.v1')"); assert 'secret-token' not in cfg and 'feeds.example.com' not in cfg, cfg
    assert 'secret-token' not in pg.evaluate("JSON.stringify(S)") and 'secret-token' not in pg.evaluate("exportBody()")
    assert pg.input_value('[data-cif=url]') == '' if pg.locator('[data-cif=url]').count() else True
    # CalDAV through the page: a wrong password first
    pg.select_option('select[data-ci=add]', 'caldav'); pg.wait_for_selector('[data-cif=user]')
    pg.fill('[data-cif=url]', 'https://cal.example.com/dav/cal/'); pg.fill('[data-cif=user]', 'me'); pg.fill('[data-cif=pass]', 'wrong'); pg.click('[data-ci-a=save]')
    pg.wait_for_function("document.querySelector('.spanel[data-panel=calint]').innerText.includes('rejected the login')", timeout=15000)
    pg.fill('[data-cif=pass]', PASS); pg.click('[data-ci-a=save]')
    try: pg.wait_for_function("ciCfg().cals.length === 2 && ciCfg().cals.every(c => c.last) && !CI.busy[ciCfg().cals[1].id]", timeout=15000)
    except Exception: raise AssertionError('CalDAV was not added: ' + panel.inner_text()[-500:] + ' | seen: ' + str(seen[-6:]))
    pg.wait_for_timeout(300)
    mine = [x for x in puts if 'Pay rent\\, now' in x['body']]; assert mine, puts
    assert all(x['inm'] == '*' and x['ct'].startswith('text/calendar') and 'METHOD' not in x['body'] for x in puts), 'new resources only, as a calendar object without METHOD'
    cfg = pg.evaluate("localStorage.getItem('opentick.cal.v1')"); assert PASS not in cfg, 'the password is not in the settings'; assert PASS not in pg.evaluate("exportBody()")
    assert pg.locator('.ic-row[data-icrow]').count() == 2
    rows = pg.evaluate("icDiag(false).map(r => r.join(' ')).join('\\n')"); assert 'Calendar connections 2' in rows and 'feeds.example' not in rows and 'cal.example' not in rows
    assert not errs, errs

    # phones, portrait and landscape
    for (w, h, name) in [(360, 740, 'phone portrait'), (667, 375, 'phone landscape'), (568, 320, 'small phone landscape')]:
        c2 = b.new_context(viewport={'width': w, 'height': h}, has_touch=True, is_mobile=True, device_scale_factor=2)
        q = c2.new_page(); e2 = []; q.on('pageerror', lambda e: e2.append(str(e))); q.goto(f'http://127.0.0.1:{port}/index.html'); q.wait_for_selector('#main'); q.evaluate(SEED); open_tab(q)
        no_overflow(q, name + ' (rows)')
        for sel in ['[data-ci-a=export]', '[data-ci=xas]', 'select[data-ci=add]', '.ic-row[data-icrow=icsrow01] [data-ci-a=sync]', '.ic-row[data-icrow=icsrow01] [data-ci-a=remove]', '.ic-row[data-icrow=google] [data-ci-a=connect]', '.ic-row[data-icrow=google] [data-ci-a=remove]', 'details.bk-limits summary']: reachable(q, '.spanel[data-panel=calint] ' + sel, name)
        for kind in ['ics', 'caldav', 'google', 'microsoft']:
            q.select_option('select[data-ci=add]', kind); q.wait_for_selector('.ic-row [data-ci-a=cancel]'); no_overflow(q, f'{name} ({kind} form)')
            for sel in ['[data-ci-a=cancel]'] + (['[data-cif=name]'] if kind in ('ics', 'caldav') else ['[data-cif=read]']): reachable(q, '.spanel[data-panel=calint] .ic-row:last-of-type ' + sel, name + ' ' + kind)
            q.click('.ic-row [data-ci-a=cancel]'); q.wait_for_selector('select[data-ci=add]')
        assert not e2, (name, e2); c2.close()
    b.close()
print('calendar panel browser test passed')
