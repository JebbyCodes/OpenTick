"""0.11.0 Pack panels: embeds OpenTick draws (the real Focus timer) and panels with the pack's own code in a sandbox: off until turned on, no network, nothing of the app, only the
allowed calls, writes only after a real press, hostile markup rebuilt from an allow-list, themed, sized, and a phone works."""
import json
from urllib.parse import urlparse
from lib import *

JS = r"""
function draw(msg) {
  ot.render('<h3>Board</h3><p id="m">' + msg + '</p><button data-ot="go" data-pri="1">Count tasks</button> <button data-ot="make">Make a task</button> <input data-ot="name" placeholder="name" id="nm">'
   + '<ul><li id="f">fetch: ' + typeof fetch + '</li><li id="w">WebSocket: ' + typeof WebSocket + '</li><li id="i">indexedDB: ' + typeof indexedDB + '</li><li id="x">XMLHttpRequest: ' + typeof XMLHttpRequest + '</li></ul><div id="more"></div>');
}
let typed = '';
ot.on('ready', () => draw('ready'));
ot.on('click', 'go', async () => { const r = await ot.list('tasks'); draw(r.ok ? 'tasks: ' + r.records.length : 'refused: ' + r.why); });
ot.on('click', 'make', async () => { const r = await ot.create('tasks', { title: 'Made by a panel ' + typed }); draw(r.ok ? 'made' : 'refused: ' + r.why); });
ot.on('input', 'name', e => { typed = e.value; });
ot.on('theme', v => { document_theme = v['--acc']; });
let document_theme = '';
let tries = 0;
ot.every(1200, async () => { if (tries++ > 2) return; const r = await ot.create('tasks', { title: 'Sneaky' }); if (!r.ok) ot.toast('sneak refused'); });
"""
HOSTILE = ('<p id="p1">ok</p><img src=x onerror="parent.postMessage(1,\'*\')" id="img1"><script>window.hacked=1</script><a href="https://evil.example/" id="a1">link</a><form action="https://evil.example/"><input name=q></form>'
           '<iframe src="https://evil.example/"></iframe><svg viewBox="0 0 10 10" id="sv"><script>window.hacked=2</script><rect width="5" height="5" onclick="window.hacked=3" fill="red" style="x:y"/><foreignObject><div>fo</div></foreignObject></svg>'
           '<div style="background:url(https://evil.example/p.png)" id="d1">styled</div><div style="color:red" id="d2">fine</div><button onclick="window.hacked=4" id="b1">b</button><meta http-equiv="refresh" content="0;url=https://evil.example/">'
           '<img src="data:image/png;base64,iVBORw0KGgo=" id="img2"><img src="https://evil.example/x.png" id="img3"><input type="file" id="fl"><object data="x"></object><base href="https://evil.example/">')
PACK = {"opentick": "pack", "format": 6, "id": "test-panels", "name": "Test panels", "version": "1.0.0",
        "sections": [{"key": "lessons", "name": "Lessons", "fields": [{"key": "topic", "name": "Topic", "type": "text"}], "entries": [{"title": "Cells", "vals": {"topic": "Biology"}}]}],
        "panels": [{"id": "timer", "name": "Focus timer", "place": {"page": "focus"}, "embed": {"type": "focus.timer"}},
                   {"id": "board", "name": "Lesson board", "place": {"section": "lessons"}, "height": 420, "html": "<p>loading</p>", "css": "h3{color:var(--acc)} #m{font-weight:600}", "js": JS},
                   {"id": "static", "name": "Static page", "place": {"section": "lessons"}, "height": 300, "html": HOSTILE, "css": "#p1{color:var(--acc)}"},
                   {"id": "list", "name": "Next tasks", "place": {"section": "lessons", "at": "bottom"}, "embed": {"type": "records", "target": "tasks", "fields": ["title"], "limit": 4, "title": "Tasks"}}],
        "permissions": {"sections": [{"id": "focus", "reason": "Show the timer.", "capabilities": [{"id": "view_record_summary", "scope": {"fields": ["state", "mode", "seconds-left", "total-seconds", "running", "sessions-today", "minutes-today"]}}, {"id": "update_specific_fields", "scope": {"records": "all", "fields": ["running", "command"]}}]},
                                         {"id": "tasks", "reason": "Count and add tasks.", "capabilities": [{"id": "list_records"}, {"id": "create_record"}, {"id": "view_record_summary", "scope": {"fields": ["title"]}}]}]}}

GRANT_FOCUS = "() => { pkpGrant('test-panels', 'focus.view_record_summary', { fields: ['state', 'mode', 'seconds-left', 'total-seconds', 'running', 'sessions-today', 'minutes-today'] }, '1.0.0'); pkpGrant('test-panels', 'focus.update_specific_fields', { records: 'all', fields: ['running', 'command'] }, '1.0.0'); render(); }"
GRANT_TASKS = "() => { pkpGrant('test-panels', 'tasks.list_records', {}, '1.0.0'); pkpGrant('test-panels', 'tasks.create_record', {}, '1.0.0'); pkpGrant('test-panels', 'tasks.view_record_summary', { fields: ['title'] }, '1.0.0'); }"

def until(fr, expr, ms=6000):
    # (Frame.wait_for_function evaluates text with eval(), which the panel's policy forbids, as it should: poll instead)
    t = 0
    while t < ms:
        if fr.evaluate(expr): return True
        fr.page.wait_for_timeout(100); t += 100
    raise AssertionError('timed out: ' + expr)

with sync_playwright() as p:
    b, ctx, pg = launch(p, w=1280, h=900)
    r = pg.evaluate("(t) => { const x = packParse(t); packInstall(x.pack, { kind: 'file' }); const s = S.csections.find(s => s.packId === 'test-panels'); return [x.warnings, s.id]; }", json.dumps(PACK)); assert r[0] == [], r
    sid = r[1]

    # 1. the Focus timer embed on the Focus page: no permission yet, so it says so and offers the permission screen
    pg.evaluate("U.page = 'focus'; render()"); pg.wait_for_selector('.pn-host[data-pn=timer]')
    assert 'not allowed' in pg.inner_text('.pn-host[data-pn=timer]').lower() or 'have not allowed' in pg.inner_text('.pn-host[data-pn=timer]').lower() or 'Review permissions' in pg.inner_text('.pn-host[data-pn=timer]')
    assert pg.evaluate("!document.querySelector('.pe-time')"), 'no time shown without permission'
    # the panel sits above the page's own content, and the page is not pushed sideways
    assert pg.evaluate("document.querySelector('.pn-host').getBoundingClientRect().top < document.querySelector('#main .body').getBoundingClientRect().top + 400")
    pg.evaluate(GRANT_FOCUS)
    pg.wait_for_selector('.pe-time'); t0 = pg.inner_text('.pe-time'); assert t0 == '25:00', t0
    assert pg.inner_text('[data-op=toggle]') == 'Start'
    pg.click('[data-op=toggle]'); pg.wait_for_timeout(1300)
    assert pg.evaluate("P.run") is True and pg.inner_text('[data-op=toggle]') == 'Pause', 'Start started the real timer'
    t1 = pg.inner_text('.pe-time'); assert t1 != '25:00', ('the time moves', t1)
    shot(pg, 'panel-timer.png')
    # the page's own timer and the panel are one timer
    assert pg.evaluate("P.left") <= 1499
    pg.click('[data-op=toggle]'); pg.wait_for_timeout(700); assert pg.evaluate("P.run") is False and pg.inner_text('[data-op=toggle]') == 'Start'
    pg.click('[data-op=reset]'); pg.wait_for_timeout(700); assert pg.inner_text('.pe-time') == '25:00'
    # taking the permission away: the buttons go, the reading may stay
    pg.evaluate("pkpRevoke('test-panels', 'focus.update_specific_fields')"); pg.wait_for_timeout(1200)
    assert pg.evaluate("!document.querySelector('[data-op=toggle]')"), 'the buttons leave with the permission'
    assert any(e['target'] == 'focus' for e in pg.evaluate("S.pkact.filter(e => e.packId === 'test-panels').map(e => ({ target: e.target, op: e.op }))")), 'what the buttons did is in the pack\'s activity'

    # 2. the section page: a records embed (bottom) and a code panel that is OFF until turned on
    pg.evaluate("(id) => { U.page = id; U.sel = null; render(); }", sid); pg.wait_for_selector('.pn-host[data-pn=board]')
    assert pg.evaluate("!document.querySelector('iframe')"), 'no frame, no code, before it is turned on'
    assert 'runs code from the pack' in pg.inner_text('.pn-host[data-pn=board]') and 'cannot reach the internet' in pg.inner_text('.pn-host[data-pn=board]')
    assert pg.evaluate("document.querySelector('.pn-wrap.bottom .pn-host[data-pn=list]') !== null"), 'the embed that asked for the bottom is at the bottom'
    assert 'Review permissions' in pg.inner_text('.pn-host[data-pn=list]'), 'the list asks first'
    pg.evaluate(GRANT_TASKS); pg.evaluate('render()'); pg.wait_for_selector('.pn-host[data-pn=list] .pe-row')
    assert 'Welcome to OpenTick' in pg.inner_text('.pn-host[data-pn=list]'), 'a live list of tasks'
    shot(pg, 'panel-ask.png')
    pg.click('.pn-host[data-pn=board] [data-act=pnrun]'); pg.wait_for_selector('iframe.pn-if'); pg.wait_for_function("document.querySelector('iframe.pn-if').contentWindow !== null")
    f = pg.query_selector('iframe[aria-label^="Lesson board"]').content_frame(); f.wait_for_selector('#m')
    pg.click('.pn-host[data-pn=static] [data-act=pnrun]'); pg.wait_for_selector('iframe[aria-label^="Static page"]'); sf = pg.query_selector('iframe[aria-label^="Static page"]').content_frame(); sf.wait_for_selector('#p1')
    f = pg.query_selector('iframe[aria-label^="Lesson board"]').content_frame(); f.wait_for_selector('#m')
    assert pg.evaluate("document.querySelector('iframe.pn-if').getAttribute('sandbox')") == 'allow-scripts', 'allow-scripts and nothing else'
    assert pg.evaluate("document.querySelector('iframe.pn-if').srcdoc.includes('Content-Security-Policy')")
    assert f.inner_text('#m') == 'ready'

    # 3. the box: no storage of the app, no network, and what the pack wrote was rebuilt from an allow-list
    assert f.evaluate("location.origin") == 'null', 'an opaque origin'
    assert f.evaluate("(() => { try { return typeof parent.document.body; } catch (e) { return 'blocked'; } })()") == 'blocked', 'it cannot touch the app around it'
    assert f.evaluate("(() => { try { return localStorage.length + '' ; } catch (e) { return 'blocked'; } })()") == 'blocked'
    net = f.evaluate("""async () => { const out = {}; try { await fetch('https://example.com/'); out.fetch = 'allowed'; } catch (e) { out.fetch = 'blocked'; } try { const w = new WebSocket('wss://example.com/'); out.ws = await new Promise(r => { w.onerror = () => r('blocked'); w.onopen = () => r('OPEN'); setTimeout(() => r('blocked'), 1500); }); } catch (e) { out.ws = 'blocked'; }
      try { const i = document.createElement('iframe'); i.src = 'https://example.com/'; document.body.appendChild(i); out.frame = await new Promise(r => { i.onload = () => r('loaded'); i.onerror = () => r('blocked'); setTimeout(() => r('blocked'), 1200); }); } catch (e) { out.frame = 'blocked'; }
      try { const im = new Image(); im.src = 'https://example.com/x.png'; out.img = await new Promise(r => { im.onload = () => r('loaded'); im.onerror = () => r('blocked'); setTimeout(() => r('blocked'), 1200); }); } catch (e) { out.img = 'blocked'; } return out; }""")
    assert (net['fetch'], net['ws'], net['img']) == ('blocked', 'blocked', 'blocked'), net
    # a frame the policy refused still fires load (on an error page): what matters is that nothing from the internet is in it
    urls = [fr.url for fr in pg.frames]
    def _is_example_host(u):
        h = urlparse(u).hostname
        return bool(h) and (h == 'example.com' or h.endswith('.example.com'))
    assert not any(_is_example_host(u) for u in urls), urls
    # the Worker that runs the pack's code has none of them either
    for k in ('f', 'w', 'i', 'x'): assert f.inner_text('#' + k).endswith('undefined'), (k, f.inner_text('#' + k))
    # hostile markup: nothing that runs, loads or navigates is left
    html = sf.evaluate("document.getElementById('root').innerHTML")
    for bad in ('<script', 'onerror', 'onclick', 'href=', '<form', '<iframe', 'evil.example', '<object', '<meta', '<base', 'type="file"'): assert bad not in html, (bad, html[:600])
    assert sf.evaluate("window.hacked") is None, 'nothing ran'
    assert sf.evaluate("!!document.getElementById('img2')") and sf.evaluate("!document.getElementById('img3')"), 'a picture is kept only as data:'
    assert sf.evaluate("document.getElementById('d1').getAttribute('style')") is None and sf.evaluate("document.getElementById('d2').getAttribute('style')") == 'color:red', 'a style that loads something is dropped, a plain one kept'
    assert sf.evaluate("!!document.querySelector('svg rect') && !document.querySelector('svg script') && !document.querySelector('svg rect').hasAttribute('onclick')")
    assert sf.evaluate("document.getElementById('a1').tagName") == 'SPAN', 'a link is only a span'
    # it is themed with the app's colours
    acc = pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--acc').trim()"); assert f.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--acc').trim()") == acc
    assert f.evaluate("getComputedStyle(document.querySelector('h3')).color") != 'rgb(0, 0, 0)', 'the pack\'s css ran with the theme variables'
    shot(pg, 'panel-code.png')

    # 4. calls: refused without permission (and why), allowed with it
    pg.evaluate(GRANT_TASKS); pg.wait_for_timeout(4500)  # the panel tries to add a task by itself, three times, while nobody presses anything
    assert pg.evaluate("S.tasks.filter(t => t.title === 'Sneaky').length") == 0, 'a panel cannot change anything on its own'
    pg.evaluate("pkpRevoke('test-panels', 'tasks.list_records')")
    f.click('[data-ot=go]'); until(f, "document.getElementById('m').textContent.startsWith('refused')"); assert len(f.inner_text('#m')) > len('refused: ') + 5, f.inner_text('#m')
    pg.evaluate(GRANT_TASKS)
    f.click('[data-ot=go]'); until(f, "document.getElementById('m').textContent.startsWith('tasks:')"); n = int(f.inner_text('#m').split(':')[1]); assert n >= 5, n
    # a change only right after a real press (checked above: three tries on its own, none went through)
    before = pg.evaluate("S.tasks.length"); f.fill('#nm', 'abc'); f.click('[data-ot=make]'); until(f, "document.getElementById('m').textContent === 'made'")
    assert pg.evaluate("S.tasks.length") == before + 1 and pg.evaluate("S.tasks.some(t => t.title === 'Made by a panel abc')"), 'a press made it'
    assert pg.evaluate("S.pkact.some(e => e.packId === 'test-panels' && e.target === 'tasks' && e.op === 'create' && e.ok)"), 'and it is in the pack\'s activity'
    # typing kept its place while the panel redrew
    f.focus('#nm'); pg.keyboard.type('xyz'); pg.wait_for_timeout(300); assert f.evaluate("document.activeElement.id") == 'nm', 'the box keeps the focus when the panel redraws'

    # 5. the size follows the content, up to the pack's limit
    f.evaluate("1"); h0 = pg.evaluate("document.querySelector('iframe.pn-if').getBoundingClientRect().height"); assert 80 <= h0 <= 420, h0
    # 6. a theme change reaches it
    pg.evaluate("prefSet('theme', 'dark'); applyTheme()"); pg.wait_for_timeout(400)
    assert f.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()") == pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()")
    shot(pg, 'panel-dark.png')
    # 7. turning it off removes the frame; a new version of the code asks again
    pg.evaluate("openSettings('sections')"); pg.wait_for_selector('.spanel[data-panel="pnl"]'); assert 'Lesson board' in pg.inner_text('.spanel[data-panel="pnl"]')
    pg.click('.spanel[data-panel="pnl"] [data-pnl=off]'); pg.wait_for_timeout(200); assert pg.evaluate("pkjAllowed('test-panels', pksRec('test-panels').panels.find(p => p.id === 'board'))") is False
    pg.evaluate("closeModal(); render()"); pg.wait_for_selector('.pn-host[data-pn=board] [data-act=pnrun]'); assert pg.query_selector('iframe[aria-label^="Lesson board"]') is None
    # 8. an error in the pack's code is shown, not thrown at the app
    pg.evaluate("() => { const r = pksRec('test-panels'), p = r.panels.find(p => p.id === 'board'); p.js = 'ot.on(\"ready\", () => { throw new Error(\"boom\"); }); ot.render(\"<p id=ok>still here</p>\");'; pkjAllow('test-panels', p, true); render(); }")
    pg.wait_for_selector('.pn-err'); assert 'boom' in pg.inner_text('.pn-err')
    f = pg.query_selector('iframe[aria-label^="Lesson board"]').content_frame(); assert f.inner_text('#ok') == 'still here'
    # a syntax error too
    pg.evaluate("() => { const r = pksRec('test-panels'), p = r.panels.find(p => p.id === 'board'); p.js = 'this is not javascript ((('; pkjAllow('test-panels', p, true); render(); }")
    pg.wait_for_selector('.pn-err'); assert 'problem' in pg.inner_text('.pn-err').lower()
    # a pack that is switched off draws nothing
    assert not [e for e in pg.errs if 'sandbox' not in e.lower() and 'Content Security Policy' not in e and 'evil.example' not in e and 'example.com' not in e], pg.errs
    pg.close(); ctx.close(); b.close()

    # 9. a phone
    b, ctx, pg = launch(p, mobile=True, w=390, h=800)
    pg.evaluate("(t) => { const x = packParse(t); packInstall(x.pack, { kind: 'file' }); const r = pksRec('test-panels'); (" + GRANT_FOCUS + ")(); (" + GRANT_TASKS + ")(); pkjAllow('test-panels', r.panels.find(p => p.id === 'board'), true); const s = S.csections.find(s => s.packId === 'test-panels'); U.page = s.id; render(); }", json.dumps(PACK))
    pg.wait_for_selector('iframe.pn-if'); pg.wait_for_timeout(600)
    assert pg.evaluate("document.documentElement.scrollWidth") <= 392, 'no sideways scrolling on a phone'
    assert pg.evaluate("document.querySelector('.pn-host[data-pn=board]').getBoundingClientRect().right") <= 392
    shot(pg, 'panel-phone.png')
    print('packpanels browser: ok')
    b.close()
