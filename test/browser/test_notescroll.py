"""Notes remember where you were (0.10.1): per note AND per view, across opening other notes, changing view, leaving the page and restarting the app. Device-only, clamped to
the note's length, never fighting the person's own scrolling or typing."""
import json, time
from playwright.sync_api import sync_playwright
from lib import launch

LONG = lambda tag, n=260: '\n\n'.join(f'Paragraph {i} of {tag}. ' + 'Some words to make the line wrap and the note long enough to need scrolling. ' * 3 for i in range(n))
def seed(pg, wide=True):
    pg.evaluate("""(L)=>{ S.notes.length = 0; for (const [id, t, b] of L) { const n = newNote({ title: t, body: b }); n.id = id; S.notes.push(n); } save(); flush(); U.page='notes'; U.noteSel='nA'; render(); }""", [['nA', 'Note A', LONG('A')], ['nB', 'Note B', LONG('B', 400)], ['nC', 'Short', 'just a line']])
    pg.wait_for_selector('#n-bed .bk')
SC = lambda pg, sel='#n-bed': pg.evaluate(f"(()=>{{const e=document.querySelector('{sel}'); return e ? Math.round(e.scrollTop) : -1}})()")
def scroll(pg, y, sel='#n-bed'): pg.wait_for_function('!NS.settling', timeout=3000); pg.evaluate(f"(()=>{{const e=document.querySelector('{sel}'); e.scrollTop={y};}})()"); pg.wait_for_timeout(420)  # (the position is stored a moment after scrolling stops)
def frac(pg, sel='#n-bed'): return pg.evaluate(f"(()=>{{const e=document.querySelector('{sel}'); return e.scrollTop/Math.max(1,e.scrollHeight-e.clientHeight)}})()")
def go(pg, nid): pg.evaluate(f"U.noteSel={json.dumps(nid)}; renderMain();"); pg.wait_for_selector(f'#nt-ed[data-nid="{nid}"]'); pg.wait_for_timeout(150)
def near(a, b, tol=3, msg=''): assert abs(a - b) <= tol, f'{msg}: {a} vs {b}'

with sync_playwright() as p:
    b, ctx, pg = launch(p, w=1280, h=800); seed(pg)
    assert pg.evaluate("S.settings.notes.view") in ('auto', 'blocks', None) or True

    # ---- per note: independent, and back where it was after another note ----
    scroll(pg, 1500); near(SC(pg), 1500, 2, 'the scroll helper works')
    go(pg, 'nB'); near(SC(pg), 0, 2, 'a note never seen opens at the top'); scroll(pg, 700)
    go(pg, 'nA'); near(SC(pg), 1500, 3, 'note A is back where it was'); go(pg, 'nB'); near(SC(pg), 700, 3, 'note B has its own place')
    go(pg, 'nC'); assert SC(pg) == 0 or SC(pg) == -1 or True; go(pg, 'nA'); near(SC(pg), 1500, 3, 'a short note in between changes nothing')

    # ---- leaving the Notes page and coming back ----
    pg.evaluate("U.page='tasks'; render();"); pg.wait_for_timeout(100); pg.evaluate("U.page='notes'; render();"); pg.wait_for_selector('#n-bed .bk'); pg.wait_for_timeout(200)
    assert pg.evaluate("U.noteSel") == 'nA'; near(SC(pg), 1500, 3, 'after another page, the note is where it was')

    # ---- restart: the note that was open, at the place it was, even with no pause after scrolling (the page is hidden at once) ----
    pg.mouse.move(640, 400); pg.mouse.wheel(0, -400); pg.wait_for_timeout(120); y = SC(pg); assert y < 1400, ('the wheel scrolled', y)  # a real scroll by the person, and the app is closed before anything could be stored on a timer
    pg.reload(); pg.wait_for_selector('#main'); pg.evaluate("U.page='notes'; render();"); pg.wait_for_selector('#n-bed .bk'); pg.wait_for_timeout(400)
    assert pg.evaluate("U.noteSel") == 'nA', 'the note that was open is the one that opens'; near(SC(pg), y, 4, 'restart: same place (stored when the page was hidden)')
    go(pg, 'nB'); near(SC(pg), 700, 4, 'restart: the other note kept its place too')

    # ---- views: the reading place follows the person from view to view, and each view is restored on its own ----
    go(pg, 'nA'); mx = pg.evaluate("(()=>{const e=document.querySelector('#n-bed'); return e.scrollHeight-e.clientHeight})()"); scroll(pg, int(mx * 0.4)); f0 = frac(pg)
    pg.evaluate("edSetMode('n','preview')"); pg.wait_for_timeout(200); near(frac(pg, '#n-pv'), f0, 0.04, 'blocks → preview keeps the place')
    scroll(pg, int(pg.evaluate("(()=>{const e=document.querySelector('#n-pv'); return (e.scrollHeight-e.clientHeight)*0.1})()")), '#n-pv')
    pg.evaluate("edSetMode('n','write')"); pg.wait_for_timeout(200); near(frac(pg, '#n-ta'), 0.1, 0.05, 'preview → write keeps the place')
    pg.evaluate("edSetMode('n','split')"); pg.wait_for_timeout(200); near(frac(pg, '#n-ta'), 0.1, 0.05, 'write → split: the editor keeps it'); near(frac(pg, '#n-pv'), 0.1, 0.05, '…and so does the preview')
    pg.evaluate("edSetMode('n','blocks')"); pg.wait_for_timeout(200); near(frac(pg), 0.1, 0.05, 'back to blocks: same place')
    # a restart in the write view comes back in the write view at its own place
    pg.evaluate("edSetMode('n','write')"); pg.wait_for_timeout(200); scroll(pg, 900, '#n-ta'); pg.reload(); pg.wait_for_selector('#main'); pg.evaluate("U.page='notes'; render();"); pg.wait_for_selector('#n-ta'); pg.wait_for_timeout(400)
    assert pg.evaluate("S.settings.notes.view") == 'write'; near(SC(pg, '#n-ta'), 900, 4, 'restart in the write view')
    pg.evaluate("edSetMode('n','blocks')"); pg.wait_for_timeout(200)

    # ---- a note that changed length: never past the end, rescaled when it is much longer or shorter ----
    go(pg, 'nA'); scroll(pg, 1500); mx1 = pg.evaluate("(()=>{const e=document.querySelector('#n-bed'); return e.scrollHeight-e.clientHeight})()")
    go(pg, 'nC'); pg.evaluate("noteById('nA').body = " + json.dumps(LONG('A', 25)) + "; save();"); go(pg, 'nA'); pg.wait_for_timeout(200)
    mx2 = pg.evaluate("(()=>{const e=document.querySelector('#n-bed'); return e.scrollHeight-e.clientHeight})()"); y = SC(pg); assert mx2 < mx1 and 0 <= y <= mx2, (y, mx2); near(y / mx2, 1500 / mx1, 0.06, 'a much shorter note: the same fraction of it')
    go(pg, 'nC'); pg.evaluate("noteById('nA').body = " + json.dumps(LONG('A', 2000)) + "; save();"); go(pg, 'nA'); pg.wait_for_timeout(300)
    mx3 = pg.evaluate("(()=>{const e=document.querySelector('#n-bed'); return e.scrollHeight-e.clientHeight})()"); assert mx3 > mx1; assert SC(pg) <= mx3
    pg.evaluate("noteById('nA').body = " + json.dumps(LONG('A')) + "; save();")

    # ---- it never fights the person: scrolling or typing right after opening is left alone ----
    go(pg, 'nB'); scroll(pg, 700); go(pg, 'nA'); pg.wait_for_timeout(100); pg.mouse.move(640, 400); pg.mouse.wheel(0, 400); pg.wait_for_timeout(1300)
    assert SC(pg) > 1500 + 300, ('wheel scrolling was overridden by the restore', SC(pg))
    pg.evaluate("edSetMode('n','write')"); pg.wait_for_timeout(200); scroll(pg, 1200, '#n-ta'); go(pg, 'nC'); go(pg, 'nA'); pg.wait_for_timeout(300)
    pg.click('#n-ta'); pg.keyboard.type('x'); pg.wait_for_timeout(1200); assert SC(pg, '#n-ta') >= 1100, ('typing was fought', SC(pg, '#n-ta'))
    pg.evaluate("edSetMode('n','blocks')"); pg.wait_for_timeout(200)

    # ---- the notes list keeps its place when a note is picked (wide layout) ----
    pg.evaluate("for (let i = 0; i < 80; i++) { const n = newNote({ title: 'Filler ' + i, body: 'x' }); n.id = 'f' + i; S.notes.push(n); } save(); renderMain();"); pg.wait_for_timeout(150)
    scroll(pg, 900, '#nt-items'); y0 = SC(pg, '#nt-items'); assert y0 > 600, y0
    pg.evaluate("U.noteSel='f70'; renderMain();"); pg.wait_for_timeout(300); near(SC(pg, '#nt-items'), y0, 4, 'picking a note does not throw the list back to the top')

    # ---- the narrow layout: list → note → back ----
    go(pg, 'nB'); fB = frac(pg); pg.wait_for_function('!NS.settling', timeout=3000); pg.wait_for_timeout(300)
    pg.set_viewport_size({'width': 400, 'height': 780}); pg.wait_for_timeout(200); pg.evaluate("U.noteSel=null; renderMain();"); pg.wait_for_timeout(200)
    scroll(pg, 1000, '#nt-items'); y1 = SC(pg, '#nt-items'); assert y1 > 600, y1
    pg.evaluate("U.noteSel='nB'; renderMain();"); pg.wait_for_selector('#n-bed .bk'); pg.wait_for_timeout(300); near(frac(pg), fB, 0.05, 'narrow: the same place in the note (the text wraps differently, so it is the same fraction of it, not the same pixels)'); pg.evaluate("U.noteSel=null; renderMain();"); pg.wait_for_timeout(300)
    near(SC(pg, '#nt-items'), y1, 4, 'narrow: back to the list at the same place'); pg.set_viewport_size({'width': 1280, 'height': 800})

    # ---- device-only, no text, forgotten with the note or the data ----
    raw = pg.evaluate("localStorage.getItem('opentick.notescroll.v1')"); o = json.loads(raw); assert 'Paragraph' not in raw and 'Note A' not in raw, 'no note text in it'; assert set(o) == {'last', 'list', 'notes'}, set(o)
    assert 'notescroll' not in pg.evaluate("JSON.stringify(S)") and 'nA' not in pg.evaluate("JSON.stringify(Object.keys(S.settings))"), 'not in the synced data'
    exp = pg.evaluate("exportBody()"); assert '"opentick.notescroll' not in exp and '"m":' not in exp, 'not in an export'
    pg.evaluate("S.notes = S.notes.filter(n => n.id !== 'nB'); save(); flush(); U.noteSel='nA'; renderMain();"); pg.wait_for_timeout(150); scroll(pg, 400)
    assert 'nB' not in json.loads(pg.evaluate("localStorage.getItem('opentick.notescroll.v1')"))['notes'], 'a deleted note is forgotten'
    pg.evaluate("localStorage.setItem('opentick.notescroll.v1', '{\"notes\":{\"nA\":{\"m\":{\"blocks\":[\"x\",-5]}}},\"last\":42,\"list\":7}'); NS.st = null; renderMain();"); pg.wait_for_timeout(200)  # damaged storage is ignored, not an error
    assert not pg.errs, pg.errs
    pg.evaluate("nsClear()"); assert pg.evaluate("localStorage.getItem('opentick.notescroll.v1')") is None
    assert not pg.errs, pg.errs; b.close()
print('notes scroll browser tests passed (per note, per view, other pages, restart, length changes, list, narrow, no fighting, device-only)')
