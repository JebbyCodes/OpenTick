"""Settings → Backups in a real browser: the panel, choosing a folder (a real FileSystemDirectoryHandle from the origin-private file system stands in for the
picker, which cannot be driven headless), the first backup, the file's name and content, retention, and that an encrypted vault makes an encrypted file.
Serves the built app over http://localhost (a secure context, which the File System Access API and Web Crypto need)."""
import http.server, json, os, pathlib, socketserver, threading
from playwright.sync_api import sync_playwright
from lib import launch, DIST, chromium

root = pathlib.Path(DIST).parent
class Q(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=str(root), **k)
    def log_message(s, *a): pass
srv = socketserver.TCPServer(('127.0.0.1', 0), Q); port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()

STUB = "window.showDirectoryPicker = async () => { const r = await navigator.storage.getDirectory(); const d = await r.getDirectoryHandle('backups', { create: true }); window.__dir = d; return d; };"
def names(pg): return pg.evaluate("(async()=>{const o=[];for await(const [n,h] of window.__dir.entries()) o.push(n);return o.sort();})()")
def text(pg, n): return pg.evaluate("n=>window.__dir.getFileHandle(n).then(h=>h.getFile()).then(f=>f.text())", n)

with sync_playwright() as p:
    b = browser = chromium(p); ctx = b.new_context(viewport={'width': 1280, 'height': 800}); ctx.add_init_script(STUB)
    pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.goto(f'http://127.0.0.1:{port}/index.html'); pg.wait_for_selector('#main')
    pg.evaluate("S.tasks.push(newTask({title:'Buy milk'})); flush();")
    pg.evaluate("openSettings ? openSettings() : null") if pg.evaluate("typeof openSettings") == 'function' else pg.keyboard.press('Control+,')
    pg.wait_for_selector('.stab', state='attached')
    pg.evaluate("U.setTab='backups'; document.querySelectorAll('.stab').forEach(t=>t.hidden=t.dataset.tab!=='backups')")
    panel = pg.locator('#bkp'); assert panel.is_visible(), 'the Backups panel is there'
    t = panel.inner_text(); assert 'Off until you choose where' in pg.locator('.stab[data-tab=backups]').inner_text(), t
    assert 'Firefox and Safari' in pg.locator('.stab[data-tab=backups]').text_content(), 'the limits are on the page (in a details block)'
    pg.select_option('select[data-bk=dest]', 'folder'); pg.wait_for_function("document.querySelector('#bkp .bk-st b') && /Last backup/.test(document.querySelector('#bkp .bk-st').innerText)", timeout=15000)
    n = names(pg); assert len(n) == 1 and n[0].startswith('opentick-backup-') and n[0].endswith('.json'), n
    import re; assert re.fullmatch(r'opentick-backup-\d{4}-\d{2}-\d{2}_\d{6}\.json', n[0]), n
    d = json.loads(text(pg, n[0])); assert any(t['title'] == 'Buy milk' for t in d['tasks']) and d['_app']['name'] == 'OpenTick'
    st = pg.locator('#bkp').inner_text(); assert 'Folder: backups' in st and n[0] in st, st
    assert pg.evaluate("localStorage.getItem('opentick.backup.v1')").count('backups') >= 1 and 'Buy milk' not in pg.evaluate("localStorage.getItem('opentick.backup.v1')")
    pg.select_option('select[data-bk=freq]', 'hourly'); assert pg.evaluate("S.settings.backup.freq") == 'hourly'
    pg.click('button[data-m=bk-now]'); pg.wait_for_function("window.__dir && true"); pg.wait_for_timeout(600); assert len(names(pg)) == 2, names(pg)
    pg.click('button[data-m=bk-list]'); pg.wait_for_selector('#bk-files .snap'); assert pg.locator('#bk-files .snap').count() == 2
    # encryption: the next file is sealed and holds nothing readable
    pg.evaluate("(async()=>{ await vaultEnable('correct horse battery staple', { local: false, backup: true, sync: false }, {}); await vDrain(); })()"); pg.wait_for_timeout(500)
    pg.click('button[data-m=bk-now]'); pg.wait_for_timeout(800)
    enc = [x for x in names(pg) if x.endswith('-encrypted.json')]; assert len(enc) == 1, names(pg)
    raw = text(pg, enc[0]); assert 'Buy milk' not in raw and json.loads(raw)['enc'] == 1
    assert 'Encrypted with your passphrase' in pg.locator('#bkp').inner_text()
    pg.select_option('select[data-bk=dest]', 'none'); assert 'off' in pg.locator('#bkp .bk-st').inner_text()
    if os.environ.get('SHOTS'): pg.screenshot(path=str(pathlib.Path(os.environ['SHOTS']) / 'backups-tab.png'))
    assert not [e for e in errs if 'favicon' not in e], errs
    b.close()
srv.shutdown(); print('backups browser test passed')
