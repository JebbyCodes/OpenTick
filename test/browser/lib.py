"""Shared helpers for the real-browser tests (Chromium via Playwright). Run them all with:  python3 test/browser/run.py
They need `pip install playwright && playwright install chromium` and a built app (`npm run build`). They are not part of
`npm test`, which stays dependency-free."""
import os, pathlib, re, sys
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.append(str(ROOT / 'scripts' / 'screenshots'))
import pngio  # reads the pixels of a screenshot (the tests that measure colours use it)
DIST = os.environ.get('DIST', str(ROOT / 'dist' / 'index.html'))

# The tests must not depend on the internet: a site that is slow, down, or has published something new since yesterday would change the result. Two locks:
# no name outside this machine resolves, and everything else is sent to a proxy port where nothing listens. The second is needed because the headless
# browser takes a proxy from the environment (HTTPS_PROXY) even when told to use none, and a proxy resolves names itself. This machine is reached
# directly, and a request that a test answers itself with route() never gets as far as either.
OFFLINE = ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1', '--proxy-server=http://127.0.0.1:9', '--proxy-bypass-list=localhost;127.0.0.1']

def chromium(p):
    """The browser every test uses: Chromium, cut off from the internet."""
    return p.chromium.launch(args=OFFLINE)

def launch(p, mobile=False, w=None, h=None, init=None, ready='#main', dist=None, **kw):
    b = chromium(p)
    if mobile:
        ctx = b.new_context(viewport={'width': w or 390, 'height': h or 780}, has_touch=True, is_mobile=True, device_scale_factor=2, **kw)
    else:
        ctx = b.new_context(viewport={'width': w or 1280, 'height': h or 800}, **kw)
    if init: ctx.add_init_script(init)
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    def on_console(m):
        if m.type != 'error': return
        where = (m.location or {}).get('url', '') or ''
        # a player the note embeds (YouTube, Vimeo, Spotify) is someone else's page: what it logs about itself (for example that it may not focus without a click) is not the app's
        if re.match(r'https://([\w-]+\.)*(youtube-nocookie\.com|youtube\.com|vimeo\.com|spotify\.com)/', where): return
        errs.append('console.' + m.type + ': ' + m.text + (f' [{where}]' if where and not where.startswith('file:') else ''))
    pg.on('console', on_console)
    pg.goto('file://' + (dist or DIST)); pg.wait_for_selector(ready); pg.errs = errs
    return b, ctx, pg

def touch(cdp, typ, x=None, y=None):
    cdp.send('Input.dispatchTouchEvent', {'type': typ, 'touchPoints': [] if typ in ('touchEnd', 'touchCancel') else [{'x': x, 'y': y}]})

def center(pg, sel):
    b = pg.locator(sel).first.bounding_box(); return b['x'] + b['width'] / 2, b['y'] + b['height'] / 2

# a day with a long slot, short slots and two timed tasks, for the timetable tests
TT_FIXTURE = """(()=>{
 const d=new Date(), dow=d.getDay(), td=todayStr();
 S.slots=[{id:'s1',title:'Maths lecture with a really long title that wraps',days:[dow],start:'09:00',end:'10:30',color:'#4772fa',room:'B12'},
  {id:'s2',title:'Gym',days:[dow],start:'12:00',end:'12:30',color:'#34b36b'},{id:'s3',title:'Stand-up',days:[dow],start:'14:00',end:'14:15',color:'#e5484d'},
  {id:'s4',title:'Lab',days:[dow],start:'15:00',end:'17:00',color:'#8e5cf7'}];
 const mk=(id,title,time,dur)=>({id,title,notes:'',listId:'inbox',due:td,time,dur,priority:0,tags:[],subtasks:[],repeat:null,reminder:null,status:'open',section:null,created:Date.now(),order:9});
 S.tasks.push(mk('t1','Call dentist','11:00',30), mk('t2','Quick email','13:00',15));
 U.page='timetable'; render(); })()"""


def shot(pg, name, **kw):
    """Saves a screenshot for a human to look at, but only when SHOTS=<folder> is set (a screenshot costs a few hundred milliseconds and nothing asserts on it)."""
    d = os.environ.get('SHOTS')
    if not d: return None
    pathlib.Path(d).mkdir(parents=True, exist_ok=True)
    return pg.screenshot(path=str(pathlib.Path(d) / name), **kw)
