"""0.10.1: the optional library account in a real browser (real WebCrypto, real IndexedDB), on a desktop and a phone-sized screen.
Linking is offered, never done by a link; the consent screen says who asked and what is sent; the key is made non-extractable and SURVIVES A RELOAD in the real IndexedDB; what the
app signs verifies with an independent implementation (Python's `cryptography`) over exactly the bytes the library service documents; the installed list is OFF until switched on
and holds only library packs; a pack from the library has "Open on the website" and "Report a problem" (a pack from a file has neither); a security report says it is private;
unlinking deletes the key; every screen fits a phone. The library and its service are played by the test, so no network is needed."""
import base64, hashlib, json, pathlib, re
from urllib.parse import quote
from cryptography.hazmat.primitives.asymmetric import ec, utils
from cryptography.hazmat.primitives import hashes
from lib import *

BASE = 'https://jebbycodes.github.io/OpenTick-Packs/'
SERVICE = 'https://lib.example'
FIX = ROOT / 'test' / 'fixtures' / 'packs'
AL = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
CORS = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type, authorization', 'Access-Control-Allow-Methods': 'POST, GET, PUT, DELETE, OPTIONS'}

def code_of(pid):
    n = int.from_bytes(hashlib.sha256(('opentick-pack:' + pid).encode()).digest()[:5], 'big'); s = ''
    for _ in range(8): s = AL[n & 31] + s; n >>= 5
    return s[:4] + '-' + s[4:]

SERVED, ROWS = {}, []
for f in sorted(FIX.glob('*.json')):
    text = f.read_text(); j = json.loads(text); pid = f.stem; SERVED['packs/' + f.name] = text
    ROWS.append({'code': code_of(pid), 'id': pid, 'file': 'packs/' + f.name, 'name': j['name'], 'version': j['version'], 'author': j['author'], 'description': j['description'], 'license': j['license'],
                 'sections': len(j.get('sections', [])), 'themes': len(j.get('themes', [])), 'entries': sum(len(s.get('entries', [])) for s in j.get('sections', [])), 'tags': []})
INDEX = json.dumps({'opentick': 'pack-index', 'format': 1, 'updated': '2026-12-01', 'packs': ROWS, 'service': SERVICE, 'usage': SERVICE})
CODE = {r['id']: r['code'] for r in ROWS}
PID = ROWS[0]['id']

def serve(ctx, st):
    def lib(route):
        path = route.request.url[len(BASE):]; body = INDEX if path == 'index.json' else SERVED.get(path)
        h = {'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json'}
        if body is None: return route.fulfill(status=404, headers=h, body='')
        route.fulfill(status=200, headers=h, body=body)
    def svc(route):
        r = route.request
        if r.method == 'OPTIONS': return route.fulfill(status=204, headers=CORS)
        path = r.url[len(SERVICE):]; st['svc'].append({'method': r.method, 'path': path, 'body': r.post_data, 'headers': {k.lower(): v for k, v in r.headers.items()}})
        if path == '/v1/pair/complete': return route.fulfill(status=200, headers={**CORS, 'Content-Type': 'application/json'}, body=json.dumps({'device': 'dev_ABCDEFGHJKMNPQRSTVWX', 'account': 'acc_TEST'}))
        if path == '/v1/me/installed' or path == '/v1/device/self': return route.fulfill(status=200 if r.method == 'PUT' else 204, headers={**CORS, 'Content-Type': 'application/json'}, body='{"ok":true}' if r.method == 'PUT' else '')
        if path == '/v1/issues':
            j = json.loads(r.post_data or '{}'); sec = j.get('category') == 'security'
            return route.fulfill(status=200 if not sec else 202, headers={**CORS, 'Content-Type': 'application/json'}, body=json.dumps({'private': True} if sec else {'issue': 12}))
        route.fulfill(status=404, headers=CORS, body='')
    ctx.route(BASE + '**', lib); ctx.route(SERVICE + '/**', svc)

def fits(pg, sel='#modal .mbox'):
    r = pg.evaluate("(s)=>{const b=document.querySelector(s); if(!b) return null; const w=document.documentElement.clientWidth; const inScroller=e=>{for(let a=e.parentElement;a&&a!==b.parentElement;a=a.parentElement){const o=getComputedStyle(a).overflowX; if(o==='auto'||o==='scroll')return true} return false}; const bad=[...b.querySelectorAll('*')].filter(e=>{const r=e.getBoundingClientRect(); return r.width>0 && (r.right>w+1||r.left<-1) && !inScroller(e)}).map(e=>e.tagName+'.'+e.className); return {sw:b.scrollWidth,cw:b.clientWidth,bad}}", sel)
    assert r and r['sw'] <= r['cw'] + 1 and not r['bad'], ('the dialog fits the screen', r)

def b64u(s): return base64.urlsafe_b64decode(s + '=' * (-len(s) % 4))

def verify(pub, req):
    """The signature the app made, checked by an independent implementation, over exactly what the service documents."""
    h = req['headers']['authorization']; assert h.startswith('OTDevice '), h
    dev, ts, nonce, sig = h[len('OTDevice '):].split('.'); raw = b64u(sig); assert len(raw) == 64, 'raw r||s, 64 bytes'
    body = (req['body'] or '').encode()
    msg = f"{req['method']}\n{req['path']}\n{ts}\n{nonce}\n{hashlib.sha256(body).hexdigest()}".encode()
    key = ec.EllipticCurvePublicNumbers(int.from_bytes(b64u(pub['x']), 'big'), int.from_bytes(b64u(pub['y']), 'big'), ec.SECP256R1()).public_key()
    key.verify(utils.encode_dss_signature(int.from_bytes(raw[:32], 'big'), int.from_bytes(raw[32:], 'big')), msg, ec.ECDSA(hashes.SHA256()))  # raises if it does not verify
    return dev

def add_from_library(pg, tap, pid):
    pg.evaluate("openSettings('sections')"); pg.wait_for_selector('#pkl-code'); pg.fill('#pkl-code', CODE[pid]); tap('#modal [data-m=pkgo]')
    pg.wait_for_selector('#modal .pk-list'); tap('#modal [data-m=ok]'); pg.wait_for_timeout(450)

def run(mobile):
    with sync_playwright() as p:
        b, ctx, pg = launch(p, mobile=mobile, w=390 if mobile else 1280, h=780 if mobile else 850)
        st = {'svc': []}; serve(ctx, st)
        tap = (lambda s: pg.tap(s)) if mobile else (lambda s: pg.click(s))
        pg.evaluate("window.__opened = []; openExternal = u => { window.__opened.push(u); }")
        # ---- not linked: it says so, and nothing is sent ----
        pg.evaluate("openSettings('sections')"); pg.wait_for_selector('#pkl-code'); pg.wait_for_timeout(150)
        txt = pg.inner_text('#modal'); assert 'library account' in txt.lower() and 'Not linked' in txt and 'Nothing is sent until you link a device' in txt, txt
        fits(pg); assert not st['svc'], 'not linked: nothing sent'
        tap('#modal [data-m=no]') if pg.locator('#modal [data-m=no]').count() else pg.keyboard.press('Escape'); pg.wait_for_timeout(100)
        # ---- a link only OFFERS: who asked, what is sent, nothing until the person presses the button ----
        pg.evaluate(f"bridgeHandleUrl('opentick://library/pair?code=ABCD-EFGH&site={quote(SERVICE, safe='')}')"); pg.wait_for_selector('#la-ok'); pg.wait_for_timeout(1500)
        txt = pg.inner_text('#modal'); assert 'Link this device to the library' in txt and 'lib.example' in txt and 'rate packs on the website' in txt, txt
        assert pg.input_value('#la-c') == 'ABCD-EFGH'; assert not [r for r in st['svc'] if r['path'].startswith('/v1/pair')], 'the link alone sent nothing'
        pg.click('#modal summary') if not mobile else pg.tap('#modal summary'); fits(pg)
        assert 'cannot be read back out' in pg.inner_text('#modal') and 'never synced or backed up' in pg.inner_text('#modal'), 'the consent text says what the key is'
        assert pg.evaluate("laCfg()") is None
        # ---- consent: now it links ----
        tap('#la-ok'); pg.wait_for_function("laCfg() !== null", timeout=8000); pg.wait_for_timeout(300)
        done = [r for r in st['svc'] if r['path'] == '/v1/pair/complete']; assert len(done) == 1
        body = json.loads(done[0]['body']); assert sorted(body) == ['code', 'label', 'proof', 'publicKey'] and sorted(body['publicKey']) == ['crv', 'kty', 'x', 'y'], body.keys()
        assert 'd' not in body['publicKey'] and body['code'] == 'ABCD-EFGH'; assert re.search(r'\(OpenTick [\w.]+\)$', body['label']), body['label']
        # the proof is a signature of "pair:CODE" that verifies with the public key that was sent
        key = ec.EllipticCurvePublicNumbers(int.from_bytes(b64u(body['publicKey']['x']), 'big'), int.from_bytes(b64u(body['publicKey']['y']), 'big'), ec.SECP256R1()).public_key(); raw = b64u(body['proof'])
        key.verify(utils.encode_dss_signature(int.from_bytes(raw[:32], 'big'), int.from_bytes(raw[32:], 'big')), b'pair:ABCD-EFGH', ec.ECDSA(hashes.SHA256()))
        info = pg.evaluate("(async () => { const k = await laKeyGet(); let ex = 'exported'; try { await crypto.subtle.exportKey('jwk', k); } catch (e) { ex = 'refused'; } return { type: k.type, extractable: k.extractable, ex, cfg: laCfg() }; })()")
        assert info['type'] == 'private' and info['extractable'] is False and info['ex'] == 'refused', info
        assert info['cfg']['share'] is False and info['cfg']['device'] == 'dev_ABCDEFGHJKMNPQRSTVWX'
        stored = pg.evaluate("JSON.stringify([localStorage.getItem('opentick.libacct.v1'), Object.keys(localStorage)])"); assert body['proof'] not in stored
        assert 'libacct' not in pg.evaluate("JSON.stringify(buildPayload())") and 'libacct' not in pg.evaluate("JSON.stringify(S.settings)"), 'not in the data or in what sync uploads'
        pg.evaluate("openSettings('sections')"); pg.wait_for_selector('#pkl-code'); txt = pg.inner_text('#modal'); assert 'Linked' in txt and 'Not shared. The website cannot see which packs you have.' in txt, txt; fits(pg)
        pg.keyboard.press('Escape'); pg.wait_for_timeout(100)
        # ---- packs: one from the library, one from a file ----
        add_from_library(pg, tap, PID)
        pg.evaluate("packInstall(packParse(" + json.dumps((FIX / (ROWS[1]['id'] + '.json')).read_text()) + ").pack, { kind: 'file' }); flush()")
        pg.wait_for_timeout(300); assert not [r for r in st['svc'] if r['path'] == '/v1/me/installed'], 'sharing is off: the packs are not sent'
        # ---- switch sharing on: ONE signed request, library packs only ----
        pg.evaluate("openSettings('sections')"); pg.wait_for_selector('[data-lacct=share]'); tap('[data-lacct=share]'); pg.wait_for_function("laCfg() && laCfg().share === true"); pg.wait_for_timeout(500)
        puts = [r for r in st['svc'] if r['path'] == '/v1/me/installed' and r['method'] == 'PUT']; assert len(puts) == 1, [r['path'] for r in st['svc']]
        sent = json.loads(puts[0]['body']); assert sorted(sent) == ['bundles', 'packs'] and sent['bundles'] == [] and [x['id'] for x in sent['packs']] == [PID], sent
        assert all(sorted(x) == ['id', 'version'] for x in sent['packs'])
        assert verify(body['publicKey'], puts[0]) == 'dev_ABCDEFGHJKMNPQRSTVWX', 'the browser\'s signature verifies in an independent implementation'
        # ---- the key survives a reload in the real IndexedDB, and still signs ----
        n = len(st['svc']); pg.reload(); pg.wait_for_selector('#main'); pg.wait_for_timeout(300)
        pg.evaluate("openExternal = u => { window.__opened.push(u); }; window.__opened = []")
        assert pg.evaluate("laCfg() !== null"); pg.evaluate("lacctPush(true)"); pg.wait_for_function("window.__x === undefined", timeout=100); pg.wait_for_timeout(800)
        again = [r for r in st['svc'][n:] if r['path'] == '/v1/me/installed']; assert len(again) == 1, [r['path'] for r in st['svc'][n:]]
        verify(body['publicKey'], again[0])
        assert again[0]['headers']['authorization'] != puts[0]['headers']['authorization'], 'a new one-time number every time'
        # ---- the pack screen: a library pack has the two links, a file pack has none ----
        pg.evaluate("openSettings('sections')"); pg.wait_for_selector('#pkl-code'); pg.fill('#pkl-code', CODE[PID]); tap('#modal [data-m=pkgo]'); pg.wait_for_selector('#modal .pk-list')
        assert pg.locator('#modal [data-m=pkweb]').count() == 1 and pg.locator('#modal [data-m=pkreport]').count() == 1; fits(pg)
        tap('#modal [data-m=pkweb]'); opened = pg.evaluate("window.__opened")
        # the page is told the look of this app (theme id and name, nothing else) after the code, in the part of the address no server receives
        assert len(opened) == 1 and opened[0].startswith(BASE + '#' + CODE[PID] + '&ot='), opened
        import base64; hello = json.loads(base64.urlsafe_b64decode(opened[0].split('&ot=')[1] + '==')); assert sorted(hello) == ['look', 'name', 'v'] and hello['v'] == 1, hello
        assert pg.locator('#modal [data-m=ok]').count() == 1, 'opening the website did not close the pack screen'
        tap('#modal [data-m=pkreport]'); pg.wait_for_selector('#lr-c'); txt = pg.inner_text('#modal'); assert 'Write nothing private' in txt and 'public issues' in txt, txt; fits(pg)
        assert pg.locator('#lr-s').is_hidden(); pg.select_option('#lr-c', 'security'); assert pg.locator('#lr-s').is_visible() and 'not made public' in pg.inner_text('#lr-s')
        pg.fill('#lr-d', 'It reads something it should not'); tap('#lr-ok'); pg.wait_for_function("document.querySelector('#lr-e').textContent.includes('kept private')", timeout=5000)
        rep = [r for r in st['svc'] if r['path'] == '/v1/issues']; assert len(rep) == 1
        j = json.loads(rep[0]['body']); assert j['category'] == 'security' and j['id'] == PID and j['description'] == 'It reads something it should not' and sorted(j['diagnostics']) == ['app', 'format', 'platform'] or sorted(j['diagnostics']) == ['app', 'platform'], j
        assert 'authorization' not in rep[0]['headers'] and 'cookie' not in rep[0]['headers'], 'a report is anonymous'
        assert pg.locator('#lr-ok').is_hidden(), 'a sent report cannot be sent twice from the same screen'
        # a public report, without the technical details
        tap('#modal [data-m=no]'); pg.wait_for_selector('#modal .pk-list'); tap('#modal [data-m=pkreport]'); pg.wait_for_selector('#lr-c'); pg.select_option('#lr-c', 'bug'); pg.uncheck('#lr-x'); tap('#lr-ok')
        pg.wait_for_function("document.querySelector('#lr-e').textContent.includes('public on GitHub as issue #12')", timeout=5000)
        j = json.loads([r for r in st['svc'] if r['path'] == '/v1/issues'][-1]['body']); assert 'diagnostics' not in j and 'description' not in j, j
        tap('#modal [data-m=no]'); pg.wait_for_selector('#modal .pk-list'); tap('#modal [data-m=no]'); pg.wait_for_timeout(150)
        # a pack from a file has neither link
        pg.evaluate("openSettings('sections')"); pg.wait_for_selector('#pkl-code'); pg.wait_for_timeout(200)
        txt = pg.inner_text('#modal'); assert pg.locator('#modal [data-m=pksrep]').count() == 1 and pg.locator('#modal [data-m=pksweb]').count() == 1, 'the installed list has the links for the library pack only'
        pg.evaluate("packOpenText(" + json.dumps((FIX / (ROWS[1]['id'] + '.json')).read_text()) + ", null)"); pg.wait_for_selector('#modal .pk-list')
        assert pg.locator('#modal [data-m=pkreport]').count() == 0 and pg.locator('#modal [data-m=pkweb]').count() == 0, 'a pack from a file has nobody to report it to'
        tap('#modal [data-m=no]'); pg.wait_for_timeout(150)
        # ---- unlink: signed, and the key is gone ----
        pg.evaluate("openSettings('sections')"); pg.wait_for_selector('[data-m=launlink]'); tap('[data-m=launlink]'); pg.wait_for_selector('#modal [data-m=ok], #modal .pri'); pg.wait_for_timeout(150)
        pg.locator('#modal button.pri, #modal [data-m=ok]').last.click() if not mobile else pg.locator('#modal button.pri, #modal [data-m=ok]').last.tap()
        pg.wait_for_function("laCfg() === null", timeout=8000); pg.wait_for_timeout(300)
        dels = [r for r in st['svc'] if r['path'] == '/v1/device/self']; assert len(dels) == 1 and dels[0]['method'] == 'DELETE'; verify(body['publicKey'], dels[0])
        assert pg.evaluate("laKeyGet()") is None, 'the key is deleted from the device'; assert pg.evaluate("localStorage.getItem('opentick.libacct.v1')") is None
        errs = [e for e in pg.errs if 'Failed to load resource' not in e]; assert not errs, errs
        b.close()

for mobile in (False, True):
    run(mobile); print(('mobile' if mobile else 'desktop'), 'ok')
print('library account: ok')
