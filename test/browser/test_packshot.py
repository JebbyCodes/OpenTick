"""0.11: pictures of a library pack in its screen. The library lists, for each pack, a picture for each look (Dark, Light, Glass and the pack's own themes). The pack's
screen shows the picture that matches the look OpenTick has now, with buttons for the others; a picture that cannot be loaded takes its block away; "Pictures in the
library" in Settings turns it off (then no picture is asked for); "Open the website" tells the website the look after the # (and nothing else), and a phone fits.
The library is played by the test (its address is answered from test/fixtures/packs and one tiny picture)."""
import base64, hashlib, json, pathlib
from lib import *

BASE = 'https://jebbycodes.github.io/OpenTick-Packs/'
FIX = ROOT / 'test' / 'fixtures' / 'packs'
AL = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
JPEG = base64.b64decode('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=')

def code_of(pid):
    n = int.from_bytes(hashlib.sha256(('opentick-pack:' + pid).encode()).digest()[:5], 'big'); s = ''
    for _ in range(8): s = AL[n & 31] + s; n >>= 5
    return s[:4] + '-' + s[4:]

SHOTS = [{'id': 'dark', 'name': 'Dark', 'kind': 'app'}, {'id': 'light', 'name': 'Light', 'kind': 'app'}, {'id': 'glass', 'name': 'Glass', 'kind': 'app'}, {'id': 'theme-0', 'name': 'Paper', 'kind': 'pack'}, {'id': 'bad id', 'name': 'x'}, {'id': 'theme-9', 'name': 'x'}]
SERVED, ROWS = {}, []
for f in sorted(FIX.glob('*.json')):
    text = f.read_text(); j = json.loads(text); pid = f.stem; SERVED['packs/' + f.name] = text
    row = {'code': code_of(pid), 'id': pid, 'file': 'packs/' + f.name, 'name': j['name'], 'version': j['version'], 'author': j['author'], 'description': j['description'], 'license': j['license'],
           'sections': len(j.get('sections', [])), 'themes': len(j.get('themes', [])), 'entries': 0, 'tags': ['home'], 'size': len(text.encode()), 'sha256': hashlib.sha256(text.encode()).hexdigest(), 'updated': '2026-11-18'}
    if pid in ('study-planner', 'garden-journal'): row['shots'] = SHOTS
    ROWS.append(row)
INDEX = json.dumps({'opentick': 'pack-index', 'format': 1, 'updated': '2026-11-19', 'packs': ROWS})
CODE = {r['id']: r['code'] for r in ROWS}

def serve(ctx, st):
    def handler(route):
        url = route.request.url; st['urls'].append(url); path = url[len(BASE):]
        h = {'Access-Control-Allow-Origin': '*'}
        if path.startswith('shots/'):
            if path.split('/')[1] in st['nopic']: return route.fulfill(status=404, headers={**h, 'Cache-Control': 'no-store'}, body='')
            return route.fulfill(status=200, headers={**h, 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store'}, body=JPEG)
        body = INDEX if path == 'index.json' else SERVED.get(path)
        if body is None: return route.fulfill(status=404, headers=h, body='')
        route.fulfill(status=200, headers={**h, 'Content-Type': 'application/json'}, body=body)
    ctx.route(BASE + '**', handler)

def pics(st): return [u[len(BASE):] for u in st['urls'] if u.startswith(BASE + 'shots/')]

def open_pack(pg, st, code):
    pg.evaluate("closeModal()"); pg.wait_for_timeout(250); pg.evaluate("openSettings('sections')"); pg.wait_for_selector('#pkl-code')
    pg.fill('#pkl-code', code); pg.click('#modal [data-m=pkgo]'); pg.wait_for_selector('#modal [data-m=ok]'); pg.wait_for_timeout(250)

def settings(pg):
    pg.evaluate("closeModal()"); pg.wait_for_timeout(250); pg.evaluate("openSettings('sections')"); pg.wait_for_selector('#pkl-code')

def run(mobile):
    with sync_playwright() as p:
        b, ctx, pg = launch(p, mobile=mobile, w=390 if mobile else 1280, h=780 if mobile else 850)
        st = {'urls': [], 'nopic': set()}; serve(ctx, st)
        pg.evaluate("openSettings('sections')"); pg.wait_for_selector('#pkl-code')
        assert 'Pictures in the library: on' in pg.inner_text('#modal'), 'on by default'
        assert pics(st) == [], 'opening Settings asks for no picture'
        # the row keeps only the pictures it may: no odd id, no theme-9
        ids = pg.evaluate("(r) => pkIndexClean(r).packs.find(x => x.id === 'study-planner').shots.map(s => s.id)", json.loads(INDEX)); assert ids == ['dark', 'light', 'glass', 'theme-0'], ids
        # the pack's screen shows the picture of the look OpenTick has (Dark here), with the other looks as buttons
        open_pack(pg, st, CODE['study-planner'])
        assert pg.locator('#modal .pks .pks-t').count() == 4 and pg.locator('#modal .pks-t[aria-pressed=true]').inner_text() == 'Dark'
        pg.wait_for_function("() => { const i = document.querySelector('#modal .pks-img'); return i && i.complete && i.naturalWidth > 0; }")
        assert pics(st) == ['shots/study-planner/dark.jpg'], pics(st)
        pg.click('#modal .pks-t:has-text("Glass")'); pg.wait_for_timeout(300)
        assert pics(st)[-1] == 'shots/study-planner/glass.jpg' and pg.locator('#modal .pks-t[aria-pressed=true]').inner_text() == 'Glass'
        assert 'Glass' in pg.get_attribute('#modal .pks-img', 'alt'), 'the picture is described'
        assert pg.locator('#modal [data-m=ok]').count() == 1, 'a click on a look does not close or install anything'
        assert pg.evaluate("S.csections.length") == 0
        if not mobile:
            r = pg.evaluate("() => { const b = document.querySelector('#modal .mbox').getBoundingClientRect(), i = document.querySelector('#modal .pks-img').getBoundingClientRect(); return [b.left <= i.left, i.right <= b.right + 1]; }"); assert r == [True, True], r
        shot(pg, 'packshot-dark.png')
        pg.click('#modal [data-m=no]'); pg.wait_for_timeout(200)
        # another look of OpenTick: the matching picture comes first
        pg.evaluate("prefSet('theme', 'glass'); applyTheme()"); pg.wait_for_timeout(200)
        open_pack(pg, st, CODE['study-planner']); assert pg.locator('#modal .pks-t[aria-pressed=true]').inner_text() == 'Glass', 'it follows the look OpenTick has'
        pg.click('#modal [data-m=no]'); pg.evaluate("prefSet('theme', 'light'); applyTheme()"); pg.wait_for_timeout(200)
        open_pack(pg, st, CODE['study-planner']); assert pg.locator('#modal .pks-t[aria-pressed=true]').inner_text() == 'Light'
        pg.click('#modal [data-m=no]'); pg.evaluate("prefSet('theme', 'gruvbox-dark'); applyTheme()")
        # a pack with no pictures has no block
        open_pack(pg, st, CODE['calm-themes']); assert pg.locator('#modal .pks').count() == 0; pg.click('#modal [data-m=no]')
        # a picture that cannot be had takes its block away
        # (a different pack: the page keeps a picture it already has by its address, so one that was fetched before cannot fail again)
        st['nopic'].add('garden-journal'); open_pack(pg, st, CODE['garden-journal']); pg.wait_for_function("() => !document.querySelector('#modal .pks')", timeout=5000); pg.click('#modal [data-m=no]'); st['nopic'].clear()
        # the website: the look goes after the #, and only that
        pg.evaluate("() => { window.__ext = []; window.openExternal = u => { window.__ext.push(u); }; }")
        settings(pg); pg.click('#modal [data-m=pksite]'); pg.wait_for_timeout(150)
        u = pg.evaluate("window.__ext[0]"); assert u.startswith(BASE + '#&ot='), u
        assert '?' not in u, 'nothing in the query: only the part after # (a browser never sends that to the server)'
        hello = json.loads(base64.urlsafe_b64decode(u.split('ot=')[1] + '==')); assert hello == {'v': 1, 'look': 'dark', 'name': 'Gruvbox Dark'}, hello
        code = pg.evaluate("pklSiteUrl('k7qm 3xrd')"); assert code.startswith(BASE + '#K7QM-3XRD&ot='), code
        pg.evaluate("prefSet('theme', 'glass-dark'); applyTheme()"); assert json.loads(base64.urlsafe_b64decode(pg.evaluate("pklSiteUrl('').split('ot=')[1]") + '=='))['look'] == 'glass'
        pg.evaluate("prefSet('theme', 'gruvbox-dark'); applyTheme()")
        # turn the pictures off: none is asked for
        settings(pg); pg.click('#modal [data-m=pkshots]'); pg.wait_for_timeout(300)
        settings(pg); assert 'Pictures in the library: off' in pg.inner_text('#modal')
        n = len(pics(st)); open_pack(pg, st, CODE['study-planner']); assert pg.locator('#modal .pks').count() == 0 and len(pics(st)) == n, 'off means off'
        assert pg.evaluate("S.settings.pkShots") is False
        bad = [e for e in pg.errs if not ('404' in e and '/shots/' in e)]; assert not bad, bad  # (the one picture the test made unavailable is the only error the page may report)
        b.close()

run(False); run(True)
print('packshot browser: ok')
