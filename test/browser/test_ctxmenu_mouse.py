"""Right-click with a MOUSE opens OpenTick's menu on a section (Hide this section, Move earlier/later), on a task, and so on, even on a device whose primary
input is reported as touch ((hover: none) and (pointer: coarse): a touch-screen laptop or a tablet with a mouse attached). Touch long-press is a different path and
must still work; a finger's long press must NOT also open the mouse menu twice."""
import http.server, pathlib, socketserver, threading
from playwright.sync_api import sync_playwright
from lib import DIST, chromium

root = pathlib.Path(DIST).parent
class Q(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=str(root), **k)
    def log_message(s, *a): pass
srv = socketserver.TCPServer(('127.0.0.1', 0), Q); port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()

def labels(pg): return pg.evaluate("[...document.querySelectorAll('.ctx .ctx-i')].map(x=>x.innerText.trim())")
with sync_playwright() as p:
    b = chromium(p)
    for name, coarse, width in [('desktop mouse', False, 1280), ('narrow window, mouse', False, 560), ('touch-reported device + mouse', True, 1280), ('touch-reported device + mouse, narrow', True, 560)]:
        ctx = b.new_context(viewport={'width': width, 'height': 800}, has_touch=coarse); pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        if coarse:
            cdp = ctx.new_cdp_session(pg); cdp.send('Emulation.setEmulatedMedia', {'features': [{'name': 'hover', 'value': 'none'}, {'name': 'pointer', 'value': 'coarse'}]})
        pg.goto(f'http://127.0.0.1:{port}/index.html'); pg.wait_for_selector('#main')
        if coarse: assert pg.evaluate("ctxTouch()") is True, 'the emulation makes the app think the device is touch'
        pg.evaluate("S.tasks.push(newTask({title:'Buy milk'})); flush(); render();")
        sel = '#tabbar [data-nk^="sec:"]' if width < 820 else '.pg[data-nk^="sec:"]'
        btn = pg.locator(sel).nth(2); nk = btn.get_attribute('data-nk')
        btn.click(button='right'); pg.wait_for_selector('.ctx', timeout=3000)
        l = labels(pg); assert 'Hide this section' in l and 'Open' in l, (name, l)
        pg.keyboard.press('Escape'); pg.wait_for_selector('.ctx', state='detached')
        # the menu works: hide it
        btn.click(button='right'); pg.wait_for_selector('.ctx'); pg.locator('.ctx-i', has_text='Hide this section').click(); pg.wait_for_timeout(200)
        assert pg.locator(f'[data-nk="{nk}"]').count() == 0 or not pg.locator(f'[data-nk="{nk}"]').first.is_visible(), (name, 'the section is hidden')
        # a task row too
        pg.evaluate("U.page='tasks'; render();"); pg.wait_for_selector('.task[data-id]')
        pg.locator('.task[data-id]').first.click(button='right'); pg.wait_for_selector('.ctx'); assert any(x.startswith('Complete') for x in labels(pg)), (name, labels(pg)); pg.keyboard.press('Escape')
        # the keyboard's menu key on a focused section
        pg.locator(sel).first.focus(); pg.keyboard.press('ContextMenu'); pg.wait_for_selector('.ctx', timeout=3000); pg.keyboard.press('Escape')
        assert not [e for e in errs if 'favicon' not in e], errs
        print('ok:', name); ctx.close()
    # touch long press still opens the section menu, once
    ctx = b.new_context(viewport={'width': 390, 'height': 800}, has_touch=True, is_mobile=True); pg = ctx.new_page(); pg.goto(f'http://127.0.0.1:{port}/index.html'); pg.wait_for_selector('#main')
    box = pg.locator('#tabbar [data-nk^="sec:"]').nth(2).bounding_box(); cdp = ctx.new_cdp_session(pg); x, y = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]}); pg.wait_for_timeout(700)
    assert pg.locator('.ctx').count() == 1 and 'Hide this section' in labels(pg), 'touch hold'; cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}); pg.wait_for_timeout(300); assert pg.locator('.ctx').count() == 1, 'the lift keeps the menu'
    print('ok: touch hold')
    b.close()
srv.shutdown(); print('mouse context menu browser test passed')
