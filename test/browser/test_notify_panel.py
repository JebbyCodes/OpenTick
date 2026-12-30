"""Settings → Widgets & integrations → Notifications to other apps in a real browser: the page for adding an ntfy service (a fake server answers through Playwright's network
layer, so the browser's own fetch, CORS pre-flight, JSON body and bearer login are exercised), the test message, a real event reaching it, a refused login explained, and the
secrets staying out of the saved settings. Also checks that nothing is cut off or overflows on a phone in portrait and landscape, and that every control can be scrolled to."""
import http.server, json, pathlib, socketserver, threading
from playwright.sync_api import sync_playwright
from lib import DIST, chromium

root = pathlib.Path(DIST).parent
class Q(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=str(root), **k)
    def log_message(s, *a): pass
srv = socketserver.TCPServer(('127.0.0.1', 0), Q); port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()

TOPIC, TOKEN = 'zx-secret-topic-8842', 'tok-AbC123-secret'
got, state, preflights = [], {'status': 200}, []
CORS = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization,content-type', 'Access-Control-Allow-Methods': 'POST,OPTIONS'}
def ntfy(route, req):
    if req.method == 'OPTIONS': preflights.append(1); return route.fulfill(status=204, headers=CORS)
    got.append({'auth': req.headers.get('authorization'), 'ct': req.headers.get('content-type'), 'body': json.loads(req.post_data or '{}'), 'path': req.url})
    return route.fulfill(status=state['status'], headers={**CORS, 'Content-Type': 'application/json'}, body='{"id":"x"}')

def open_tab(pg):
    pg.evaluate("openSettings()")
    pg.wait_for_selector('.stab', state='attached')
    pg.evaluate("U.setTab='widgets'; document.querySelectorAll('.stab').forEach(t=>t.hidden=t.dataset.tab!=='widgets')")
    pg.wait_for_selector('.spanel[data-panel=notify]')

def no_overflow(pg, label):
    r = pg.evaluate("""()=>{ const p=document.querySelector('.spanel[data-panel=notify]'); if(!p) return 'no panel'; const out=[]; const sc=p.closest('.stab')||p;
      if (sc.scrollWidth > sc.clientWidth + 1) out.push('the tab scrolls sideways: '+sc.scrollWidth+' > '+sc.clientWidth);
      const lim = sc.getBoundingClientRect().right + 1;
      for (const e of p.querySelectorAll('input,select,button,label,summary,.nf-row,.nf-ev')) { const b=e.getBoundingClientRect(); if(!b.width||!b.height) continue; if (b.right > lim) out.push((e.dataset.nff||e.dataset.nfc||e.dataset.nf||e.tagName)+' sticks out by '+Math.round(b.right-lim)); }
      return out.slice(0,5).join('; '); }""")
    assert not r, f'{label}: {r}'

def reachable(pg, sel, label):
    """the control can be scrolled into view and is inside the window afterwards"""
    el = pg.locator(sel).first; el.scroll_into_view_if_needed(); b = el.bounding_box(); vp = pg.viewport_size
    assert b and b['y'] >= -1 and b['y'] + b['height'] <= vp['height'] + 1 and b['x'] >= -1 and b['x'] + b['width'] <= vp['width'] + 1, f'{label}: {sel} is cut off ({b}) in {vp}'

with sync_playwright() as p:
    b = chromium(p); ctx = b.new_context(viewport={'width': 1280, 'height': 800}); ctx.route('https://ntfy.test/**', ntfy)
    pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    pg.goto(f'http://127.0.0.1:{port}/index.html'); pg.wait_for_selector('#main')
    open_tab(pg)
    assert 'Widgets & links' not in pg.inner_text('#modal'), 'the tab was renamed'
    panel = pg.locator('.spanel[data-panel=notify]'); t = panel.inner_text()
    assert 'notifications to other apps' in t.lower() and 'Nothing is sent until you turn this on' in t, t
    assert pg.is_checked('input[data-nfc=on]') is False and pg.is_checked('input[data-nfc=only]') is True, 'off, and only problems, by default'
    assert not got and pg.evaluate("localStorage.getItem('opentick.notify.q')") is None, 'nothing is sent or queued by merely opening the page'
    # turn on, add ntfy
    pg.check('input[data-nfc=on]'); assert pg.evaluate("nfCfg().on") is True
    pg.select_option('select[data-nfc=add]', 'ntfy'); pg.wait_for_selector('.nf-row[data-nfrow] [data-nff=topic]')
    pg.fill('[data-nff=server]', 'https://ntfy.test'); pg.fill('[data-nff=topic]', TOPIC); pg.select_option('[data-nff=auth]', 'bearer'); pg.fill('[data-nff=credpass]', TOKEN)
    pg.click('button[data-nf=save]')
    pg.wait_for_function("document.querySelector('.spanel[data-panel=notify]').innerText.includes('The test message was sent')", timeout=15000)
    assert len(got) == 1, got
    r = got[0]; assert r['auth'] == 'Bearer ' + TOKEN and 'json' in r['ct'] and r['body']['topic'] == TOPIC and r['body']['title'] == 'OpenTick: test notification' and isinstance(r['body']['priority'], int), r
    assert r['path'] == 'https://ntfy.test/', r['path']
    # secrets are not in the settings, the data or the export
    cfg = pg.evaluate("localStorage.getItem('opentick.notify.v1')"); assert TOPIC not in cfg and TOKEN not in cfg and 'ntfy.test' in cfg, cfg
    assert TOPIC not in pg.evaluate("JSON.stringify(S)") and TOKEN not in pg.evaluate("JSON.stringify(S)"); assert TOPIC not in pg.evaluate("exportBody()") and TOKEN not in pg.evaluate("exportBody()")
    assert pg.input_value('[data-nff=credpass]') == '' and 'saved: leave empty to keep' in pg.get_attribute('[data-nff=credpass]', 'placeholder'), 'the token is never put back on the page'
    # a real event reaches it; good news does not (only problems)
    pg.evaluate("nfEmit('backup-ok', {key:'ui1'}); nfEmit('backup-failed', {key:'ui2'}); 0"); pg.wait_for_timeout(700)
    assert len(got) == 2 and got[1]['body']['title'] == 'OpenTick: Backup failed' and got[1]['body']['priority'] == 4, got
    # a refused login is explained, without the token
    state['status'] = 401; pg.click('button[data-nf=test]')
    pg.wait_for_function("document.querySelector('.spanel[data-panel=notify]').innerText.includes('refused the login (401)')", timeout=15000)
    assert TOKEN not in panel.inner_text() and TOPIC not in pg.evaluate("document.querySelector('.spanel[data-panel=notify]').innerText"); state['status'] = 200
    # quiet hours and per-event switches are on the page
    pg.check('input[data-nfc=quiet]'); assert pg.evaluate("nfCfg().quiet.on") is True
    assert pg.locator('input[data-nfc=ev]:not([disabled])').count() == 5, 'with "only problems" on, only problem events can be switched'
    pg.uncheck('input[data-nfc=only]'); assert pg.locator('input[data-nfc=ev]:not([disabled])').count() == 9
    pg.uncheck('input[data-nfc=on]'); n = len(got); pg.evaluate("nfEmit('backup-failed', {key:'ui3'}); 0"); pg.wait_for_timeout(500); assert len(got) == n, 'switched off: nothing is sent'
    pg.uncheck('input[data-nfc=quiet]'); pg.check('input[data-nfc=only]')
    rows = pg.evaluate("nfDiag(false).map(r=>r.join(' ')).join('\\n')"); assert 'Notifications to other apps off' in rows and TOPIC not in rows and 'ntfy.test' not in rows
    assert not errs, errs

    # phones: portrait and landscape, scrolling to every control
    for (w, h, name) in [(360, 740, 'phone portrait'), (667, 375, 'phone landscape'), (568, 320, 'small phone landscape')]:
        c2 = b.new_context(viewport={'width': w, 'height': h}, has_touch=True, is_mobile=True, device_scale_factor=2); c2.route('https://ntfy.test/**', ntfy)
        q = c2.new_page(); e2 = []; q.on('pageerror', lambda e: e2.append(str(e))); q.goto(f'http://127.0.0.1:{port}/index.html'); q.wait_for_selector('#main'); open_tab(q)
        no_overflow(q, name + ' (panel)')
        for sel in ['input[data-nfc=on]', 'select[data-nfc=add]', 'input[data-nfc=only]', 'input[data-nfc=quiet]', 'input[data-nfc=qfrom]']: reachable(q, '.spanel[data-panel=notify] ' + sel, name)
        for kind in ['ntfy', 'webhook']:
            q.select_option('select[data-nfc=add]', kind); q.wait_for_selector('.nf-row [data-nff]')
            no_overflow(q, f'{name} ({kind} form)')
            for sel in ['[data-nff=name]', '[data-nf=save]', '[data-nf=remove]']: reachable(q, '.nf-row ' + sel, name)
            q.click('.nf-row [data-nf=remove]'); q.wait_for_function("document.querySelectorAll('.nf-row').length === 0")
        assert not e2, (name, e2); c2.close()
    b.close()
print('notification panel browser test passed')
