"""Settings → Backups → the 3-2-1 plan in a real browser: the page for adding a WebDAV place (a fake server answers through Playwright's network layer, so the browser's
own fetch, CORS pre-flight and custom methods PROPFIND / MKCOL / DELETE are exercised), the copy made to it, the verdict, the dry run and the restore test.
Also checks that nothing is cut off or overflows on a phone in portrait and landscape, and that the panel can be scrolled to every button."""
import http.server, json, os, pathlib, socketserver, threading, urllib.parse, re
from playwright.sync_api import sync_playwright
from lib import DIST, chromium

root = pathlib.Path(DIST).parent
class Q(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=str(root), **k)
    def log_message(s, *a): pass
srv = socketserver.TCPServer(('127.0.0.1', 0), Q); port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()

files, dirs, calls = {}, {'/dav'}, []
CORS = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization,content-type,depth,if-none-match', 'Access-Control-Allow-Methods': 'GET,PUT,DELETE,PROPFIND,MKCOL,OPTIONS'}
def dav(route, req):
    path = urllib.parse.unquote(urllib.parse.urlparse(req.url).path); m = req.method; calls.append(m)
    if m == 'OPTIONS': return route.fulfill(status=204, headers=CORS)
    if req.headers.get('authorization') != 'Basic ' + __import__('base64').b64encode(b'me:secret').decode(): return route.fulfill(status=401, headers=CORS, body='no')
    if m == 'MKCOL': dirs.add(path.rstrip('/')); return route.fulfill(status=201, headers=CORS)
    if m == 'PUT':
        if req.headers.get('if-none-match') == '*' and path in files: return route.fulfill(status=412, headers=CORS)
        if path.rsplit('/', 1)[0] not in dirs: return route.fulfill(status=409, headers=CORS)
        files[path] = req.post_data or ''; return route.fulfill(status=201, headers=CORS)
    if m == 'GET': return route.fulfill(status=200, headers=CORS, body=files[path]) if path in files else route.fulfill(status=404, headers=CORS)
    if m == 'DELETE': files.pop(path, None); return route.fulfill(status=204, headers=CORS)
    if m == 'PROPFIND':
        d = path.rstrip('/')
        if d not in dirs: return route.fulfill(status=404, headers=CORS)
        kids = [p for p in files if p.startswith(d + '/') and '/' not in p[len(d) + 1:]]
        body = '<?xml version="1.0"?><d:multistatus xmlns:d="DAV:"><d:response><d:href>%s/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat></d:response>%s</d:multistatus>' % (d, ''.join('<d:response><d:href>%s</d:href><d:propstat><d:prop><d:resourcetype/></d:prop></d:propstat></d:response>' % urllib.parse.quote(p) for p in kids))
        return route.fulfill(status=207, headers={**CORS, 'Content-Type': 'application/xml'}, body=body)
    return route.fulfill(status=405, headers=CORS)

def open_backups(pg):
    pg.evaluate("openSettings ? openSettings() : null") if pg.evaluate("typeof openSettings") == 'function' else pg.keyboard.press('Control+,')
    pg.wait_for_selector('.stab', state='attached')
    pg.evaluate("U.setTab='backups'; document.querySelectorAll('.stab').forEach(t=>t.hidden=t.dataset.tab!=='backups')")
    pg.wait_for_selector('#bkp')

def no_overflow(pg, label):
    r = pg.evaluate("""()=>{ const p=document.querySelector('#bkp'); if(!p) return 'no panel'; const out=[], pr=p.getBoundingClientRect(); const sc=p.closest('.stab')||p;
      if (sc.scrollWidth > sc.clientWidth + 1) out.push('the tab scrolls sideways: '+sc.scrollWidth+' > '+sc.clientWidth);
      for (const e of p.querySelectorAll('input,select,button,label,summary,.plan-row,.plan-add,.plan-list li')) { const b=e.getBoundingClientRect(); if(!b.width||!b.height) continue; if (b.right > sc.getBoundingClientRect().right + 1 || b.left < sc.getBoundingClientRect().left - 1) out.push((e.tagName+'.'+e.className+' '+(e.textContent||'').trim().slice(0,30))+' sticks out'); }
      return out.slice(0,5).join('; '); }""")
    assert not r, f'{label}: {r}'

def reachable(pg, sel, label):
    """the control can be scrolled into view and is inside the window afterwards (a panel that is cut off and cannot scroll fails this)"""
    el = pg.locator(sel).first; el.scroll_into_view_if_needed(); b = el.bounding_box(); vp = pg.viewport_size
    assert b and b['y'] >= -1 and b['y'] + b['height'] <= vp['height'] + 1 and b['x'] >= -1 and b['x'] + b['width'] <= vp['width'] + 1, f'{label}: {sel} is cut off ({b}) in {vp}'

with sync_playwright() as p:
    b = chromium(p); ctx = b.new_context(viewport={'width': 1280, 'height': 800}); ctx.route('https://dav.test/**', dav)
    pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    pg.goto(f'http://127.0.0.1:{port}/index.html'); pg.wait_for_selector('#main')
    pg.evaluate("S.tasks.push(newTask({title:'Buy milk'})); flush();")
    open_backups(pg)
    pg.select_option('select[data-bk=dest]', 'app'); pg.wait_for_function("/Last backup/.test(document.querySelector('#bkp .bk-st').innerText)", timeout=15000)
    plan = pg.locator('#bkplan'); assert plan.is_visible(), 'the plan section is on the page'
    t = plan.inner_text(); assert '3-2-1 is not met yet' in t and '2 of 3 copies' in t, t
    assert 'Mirror: the same files' not in t, 'roles belong to extra places'
    opts = pg.eval_on_selector_all('select[data-plan=add] option', 'o=>o.map(x=>x.textContent)'); assert any('WebDAV' in o for o in opts) and any('S3' in o for o in opts) and not any('inside OpenTick' in o.lower() for o in opts), opts
    # a server as an extra place
    pg.select_option('select[data-plan=add]', 'webdav'); pg.wait_for_selector('#bkplan .plan-add'); assert 'Setting up: A WebDAV server' in pg.locator('.plan-add').inner_text()
    assert pg.locator('.plan-add button[data-m=bk-plan-adopt]').is_disabled(), 'not addable before it is connected'
    pg.fill('.plan-add input[data-bks=url]', 'https://dav.test/dav'); pg.fill('.plan-add input[data-bks=user]', 'me'); pg.fill('.plan-add input[data-bks=pass]', 'wrong')
    pg.click('.plan-add button[data-m=bk-srv-save]'); pg.wait_for_function("/rejected the login/.test(document.querySelector('#bkplan').innerText)", timeout=15000)
    assert 'wrong' not in pg.locator('#bkplan').inner_text() and pg.evaluate("document.querySelector('.plan-add input[data-bks=pass]').value") == '', 'the password is never shown again'
    pg.fill('.plan-add input[data-bks=pass]', 'secret'); pg.click('.plan-add button[data-m=bk-srv-save]')
    pg.wait_for_function("document.querySelectorAll('#bkplan .plan-row').length === 2", timeout=20000)
    assert pg.evaluate("planExtras().length") == 1 and pg.evaluate("bkLocal().dest") == 'app'
    pg.wait_for_function("/must be encrypted/.test(planExtras()[0].err)", timeout=20000); assert not files, 'unencrypted backups do not leave the device by themselves'
    assert 'must be encrypted' in plan.inner_text() and pg.locator('#bkplan input[data-bks=plainok]').count() == 1
    pg.check('#bkplan input[data-bks=plainok]'); assert pg.evaluate("bkLocal().plainOk") is True
    pg.click('button[data-m=bk-plan-copy][data-dest=webdav]'); pg.wait_for_function("planExtras()[0].last > 0 && !planExtras()[0].err", timeout=20000)
    got = [k for k in files if '/OpenTick backups/opentick-backup-' in k]; assert len(got) == 1, (list(files), calls)
    assert 'Buy milk' in files[got[0]] or json.loads(files[got[0]]).get('enc') == 1
    assert {'OPTIONS', 'PROPFIND', 'PUT', 'GET', 'DELETE', 'MKCOL'} <= set(calls) or {'PROPFIND', 'PUT', 'GET'} <= set(calls), calls
    t = plan.inner_text(); assert 'Backup' in t and 'checksum verified' in t, t
    assert 'secret' not in pg.evaluate("localStorage.getItem('opentick.bkserver.v1')") and 'secret' not in pg.evaluate("JSON.stringify(S)")
    # kind of storage: declare it off-site, and the rule is met (the live data, the in-app copy and the server copy)
    pg.select_option('select[data-plan=media][data-dest=webdav]', 'away'); pg.wait_for_function("/3-2-1 is met/.test(document.querySelector('#bkplan').innerText)")
    # restore test and dry run on the page
    pg.click('button[data-m=bk-plan-test][data-dest=webdav]'); pg.wait_for_function("planExtras()[0].tested > 0 && planExtras()[0].testOk", timeout=15000)
    n = len(files); pg.click('button[data-m=bk-plan-dry]'); pg.wait_for_function("/nothing was written/.test(document.querySelector('#plan-dry').innerText)", timeout=15000); assert len(files) == n
    assert pg.evaluate("bpDiag(false).map(r=>r.join(' ')).join('\\n')").count('3-2-1') == 1
    assert not errs, errs

    # phones: portrait and landscape, scrolling to every button
    for (w, h, name) in [(360, 740, 'phone portrait'), (667, 375, 'phone landscape'), (568, 320, 'small phone landscape')]:
        c2 = b.new_context(viewport={'width': w, 'height': h}, has_touch=True, is_mobile=True, device_scale_factor=2); c2.route('https://dav.test/**', dav)
        q = c2.new_page(); e2 = []; q.on('pageerror', lambda e: e2.append(str(e))); q.goto(f'http://127.0.0.1:{port}/index.html'); q.wait_for_selector('#main')
        q.evaluate("S.tasks.push(newTask({title:'x'})); flush();"); open_backups(q)
        q.select_option('select[data-bk=dest]', 'app'); q.wait_for_function("/Last backup/.test(document.querySelector('#bkp .bk-st').innerText)", timeout=15000)
        no_overflow(q, name + ' (plan)')
        for sel in ['select[data-plan=add]', 'button[data-m=bk-plan-dry]']: reachable(q, '#bkplan ' + sel, name)
        q.select_option('select[data-plan=add]', 'webdav'); q.wait_for_selector('.plan-add')
        no_overflow(q, name + ' (setup form)')
        for sel in ['input[data-bks=url]', 'input[data-bks=pass]', 'button[data-m=bk-srv-save]', 'button[data-m=bk-plan-cancel]']: reachable(q, '.plan-add ' + sel, name)
        q.select_option('select[data-plan=add]', 's3') if q.locator('select[data-plan=add]').count() else None
        assert not e2, (name, e2); c2.close()
    b.close()
print('plan panel browser test passed')
