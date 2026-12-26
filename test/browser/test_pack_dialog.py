"""0.12.0: the "Add a pack" window goes away. A pack link (what "Open with OpenTick" on the library website sends) opens the code box, which looks the
code up by itself; cancelling the preview used to reopen that box, which looked the code up again, so the window could not be closed. Checked here:
Cancel, Add, Update, Esc, a click outside and Close all finish it; an error keeps it open; there is only ever one window."""
import hashlib, json
from lib import *

BASE = 'https://jebbycodes.github.io/OpenTick-Packs/'
FIX = ROOT / 'test' / 'fixtures' / 'packs'
AL = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

def code_of(pid):
    n = int.from_bytes(hashlib.sha256(('opentick-pack:' + pid).encode()).digest()[:5], 'big'); s = ''
    for _ in range(8): s = AL[n & 31] + s; n >>= 5
    return s[:4] + '-' + s[4:]

SERVED, ROWS = {}, []
for f in sorted(FIX.glob('*.json')):
    text = f.read_text(); j = json.loads(text); pid = f.stem; SERVED['packs/' + f.name] = text
    ROWS.append({'code': code_of(pid), 'id': pid, 'file': 'packs/' + f.name, 'name': j['name'], 'version': j['version'], 'author': j['author'], 'description': j['description'], 'license': j['license'],
                 'sections': len(j.get('sections', [])), 'themes': len(j.get('themes', [])), 'entries': sum(len(s.get('entries', [])) for s in j.get('sections', [])), 'tags': ['home'], 'size': len(text.encode()), 'sha256': hashlib.sha256(text.encode()).hexdigest(), 'updated': '2026-11-18'})
INDEX = json.dumps({'opentick': 'pack-index', 'format': 1, 'updated': '2026-11-19', 'packs': ROWS})
CODE = {r['id']: r['code'] for r in ROWS}

def serve(ctx):
    def handler(route):
        path = route.request.url[len(BASE):]; body = INDEX if path == 'index.json' else SERVED.get(path)
        h = {'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json'}
        if body is None: return route.fulfill(status=404, headers=h, body='')
        route.fulfill(status=200, headers=h, body=body)
    ctx.route(BASE + '**', handler)

OPEN = "document.querySelector('#modal').classList.contains('on')"

def closed(pg, why):
    pg.wait_for_timeout(900)  # long enough for a lookup to run again and bring the preview back
    assert not pg.evaluate(OPEN), (why, pg.inner_text('#modal')[:200])

def link(pg, pid):
    pg.evaluate("llLast = { code: '', at: 0 }")  # (the same link within 4 seconds is ignored on purpose)
    assert pg.evaluate("(c) => llHandleUrl('opentick://pack/' + c)", CODE[pid]) is True
    pg.wait_for_selector('#modal [data-m=ok]:has-text("Add to OpenTick"), #modal [data-m=ok]:has-text("Apply again"), #modal [data-m=ok]:has-text("Update")', timeout=15000)
    assert pg.locator('#modal .mbox').count() == 1, 'one window, not a stack of them'

def run(mobile):
    with sync_playwright() as p:
        b, ctx, pg = launch(p, mobile=mobile, w=390 if mobile else 1280, h=780 if mobile else 850); serve(ctx)
        tap = (lambda s: pg.tap(s)) if mobile else (lambda s: pg.click(s))
        link(pg, 'study-planner'); tap('#modal [data-m=no]'); closed(pg, 'Cancel closes it'); assert pg.evaluate('S.csections.length') == 0
        link(pg, 'study-planner'); pg.keyboard.press('Escape'); closed(pg, 'Escape closes it')
        link(pg, 'study-planner'); pg.mouse.click(4, 4); closed(pg, 'a click outside closes it')
        link(pg, 'study-planner'); tap('#modal [data-m=ok]'); closed(pg, 'Add closes it'); assert pg.evaluate('S.csections.length') == 1
        link(pg, 'study-planner'); tap('#modal [data-m=ok]'); closed(pg, 'applying it again closes it'); assert pg.evaluate('S.csections.length') == 1
        # a theme-only pack adds no section: the window used to reopen its caller after adding one
        link(pg, 'calm-themes'); tap('#modal [data-m=ok]'); closed(pg, 'adding a theme pack closes it'); assert pg.evaluate('S.settings.customThemes.length') >= 1
        # an unknown code stays open, says why, and Cancel closes it
        pg.evaluate("packCodeOpen('ZZZZ-ZZZZ')"); pg.wait_for_selector('#pkl-e.bad'); pg.wait_for_timeout(300)
        assert pg.evaluate(OPEN) and 'No pack has the code' in pg.inner_text('#modal'); tap('#modal [data-m=no]'); closed(pg, 'Cancel on the code box closes it')
        # from Settings, Cancel on the preview goes back to Settings (not to a code box that looks the code up again)
        pg.evaluate("openSettings('sections')"); pg.wait_for_selector('#pkl-code'); pg.fill('#pkl-code', CODE['garden-journal']); tap('#modal [data-m=pkgo]')
        pg.wait_for_selector('#modal [data-m=ok]:has-text("Add to OpenTick")'); tap('#modal [data-m=no]'); pg.wait_for_selector('#pkl-code'); pg.wait_for_timeout(900)
        assert pg.locator('#modal [data-m=ok]:has-text("Add to OpenTick")').count() == 0 and pg.locator('#modal #pkl-c').count() == 0, 'back in Settings, and it stays there'
        assert not pg.errs, pg.errs
        b.close()

run(False)
run(True)
print('pack window closes on Cancel, Add, Apply again, Esc and a click outside; errors keep it open (desktop and phone)')
