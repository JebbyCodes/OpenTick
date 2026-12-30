"""0.12.0: landscape. Phones turned sideways have a short screen (320-430 px) and often a notch or rounded corners at the left and right (the browser reports them as
safe-area insets, which this test simulates). Every screen, Settings page and common dialog is opened at landscape phone sizes with a notch and must show:
  * no control, heading or text under the notch or off the side of the screen (unless it sits in a strip that scrolls sideways on purpose);
  * no control cut off at the top or bottom by a box that does not scroll, and none out of reach (off screen with nothing to scroll);
  * a dialog that fits the screen, with its buttons reachable; no sideways page scroll;
  * the bar with the time and Sync, the + button, the toast and the navigation (bottom bar or side rail) not on top of each other.
Run alone:  python3 test/browser/test_landscape.py   (also part of  python3 test/browser/run.py)
The audit takes about 100 seconds a phone size, so it is three files of two sizes each: this one (the two smallest), test_landscape_mid.py and test_landscape_wide.py."""
from lib import *

SIZES = [(568, 320), (667, 375), (736, 414), (844, 390), (915, 412), (932, 430)]
SMALL, MID, WIDE = SIZES[:2], SIZES[2:4], SIZES[4:]  # one test file each, so they run side by side and each stays well inside the runner's time limit
NOTCH = {'top': 0, 'left': 47, 'bottom': 21, 'right': 47}

FIX = """(()=>{ const d=new Date(), dow=d.getDay(), td=todayStr();
  S.slots=[{id:'s1',title:'Maths lecture',days:[dow],start:'09:00',end:'10:30',color:'#4772fa',room:'B12'}];
  S.tasks.push({id:'t1',title:'Call dentist',notes:'A note on the task',listId:'inbox',due:td,time:'11:00',dur:30,priority:1,tags:['health'],subtasks:[{id:'a',title:'Find the number',done:false}],repeat:null,reminder:null,status:'open',section:null,created:Date.now(),order:9});
  if (!S.notes.length) S.notes.push({id:'n1',title:'A note',body:'# A note\\n\\nSome text.',created:Date.now(),updated:Date.now(),pinned:false,tags:[]}); })()"""

# runs in the page. Returns the problems on the screen as it is now.
AUDIT = """([L, R]) => {
  const vw = document.documentElement.clientWidth, vh = window.innerHeight, out = [], seen = new Set();
  const shown = e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0' && !e.closest('[hidden]'); };
  const ov = (s, a) => (a === 'x' ? s.overflowX : s.overflowY);
  const scrolls = (e, a) => { const s = getComputedStyle(e); return /(auto|scroll)/.test(ov(s, a)) && (a === 'x' ? e.scrollWidth > e.clientWidth + 1 : e.scrollHeight > e.clientHeight + 1); };
  const name = e => { const t = (e.getAttribute('aria-label') || e.title || e.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 26); return `${e.getAttribute('data-act') || e.getAttribute('data-m') || e.id || e.className && String(e.className).split(' ')[0] || e.tagName}${t ? ' "' + t + '"' : ''}`; };
  const tab = document.querySelector('#tabbar'), tabR = tab && getComputedStyle(tab).display !== 'none' ? tab.getBoundingClientRect() : null, rail = !!tabR && tabR.height > tabR.width;
  const sel = 'button, input:not([type=hidden]), select, textarea, a[href], [role=tab], [role=button], [data-act], h1, h2, h3, .nt-t, .tt';
  // walks up from the element: a box that scrolls on that axis makes it reachable (and from then on its box is what has to be on screen); a box that hides its overflow cuts it off
  const walk = (e, axis) => {
    let r = e.getBoundingClientRect(), a = e.parentElement; const own = r;
    while (a && a !== document.body) {
      const s = getComputedStyle(a), o = axis === 'x' ? s.overflowX : s.overflowY, ar = a.getBoundingClientRect();
      if (/(auto|scroll)/.test(o)) { if (ar.width > 0 && ar.height > 0) r = ar; }
      else if (/(hidden|clip)/.test(o) && ar.width > 0 && ar.height > 0 && s.display !== 'contents') {
        const out = axis === 'x' ? (r.right > ar.right + 2 || r.left < ar.left - 2) : (r.bottom > ar.bottom + 2 || r.top < ar.top - 2);
        if (out) return { cut: name(a), r };
      }
      a = a.parentElement;
    }
    return { cut: '', r, own };
  };
  const top = document.querySelector('.dwed') || (document.querySelector('#modal.on') ? document.querySelector('#modal') : document); // (what is under a dialog or the editor is not on screen)
  const docScrolls = document.scrollingElement.scrollHeight > vh + 1 && getComputedStyle(document.body).overflowY !== 'hidden';
  for (const e of top.querySelectorAll(sel)) {
    if (!shown(e) || e.closest('#toast, .ctx, .skiplink, #bgfx, .sr-only, #scrim')) continue;
    const own = e.getBoundingClientRect(); let bad = '';
    const wy = walk(e, 'y'), wx = walk(e, 'x');
    if (wy.cut) bad = `cut off by ${wy.cut}`; else if (wx.cut) bad = `cut off sideways by ${wx.cut}`;
    // under the notch: a control that is fully inside the box that shows it (a strip that scrolls sideways shows only part of its buttons) must be inside the safe area
    if (!bad) { const c = wx.r, fully = own.left >= c.left - 1 && own.right <= c.right + 1; if ((fully || c === own) && (own.left < L - 1 || own.right > vw - R + 1) && own.right > 0 && own.left < vw) bad = `${own.left < L - 1 ? 'under the left edge' : 'under the right edge'} (${Math.round(own.left)}..${Math.round(own.right)}, safe ${L}..${vw - R})`; }
    // off the screen with nothing to scroll
    if (!bad && !docScrolls && (wy.r.bottom > vh + 1 || wy.r.top < -1)) bad = `out of reach (${Math.round(wy.r.top)}..${Math.round(wy.r.bottom)} of ${vh})`;
    // under the side rail
    if (!bad && rail && !e.closest('#tabbar') && !e.closest('.mback, .dwed, .nt-ed.full, #dock, .fab, #side, #detail, #qb') && own.left < tabR.right - 1 && own.right > tabR.left + 1 && own.top < tabR.bottom && own.bottom > tabR.top && own.width > 4) bad = 'under the side rail';
    if (bad) { const k = name(e) + bad; if (!seen.has(k)) { seen.add(k); out.push(`${name(e)}: ${bad}`); } }
  }
  const m = document.querySelector('#modal.on .mbox'); if (m) { const r = m.getBoundingClientRect(); if (r.bottom > vh + 1 || r.top < -1) out.push(`dialog does not fit the screen height (${Math.round(r.top)}..${Math.round(r.bottom)} of ${vh})`); if (r.right > vw + 1 || r.left < -1) out.push('dialog does not fit the screen width'); }
  if (document.documentElement.scrollWidth > vw + 1) out.push(`the page scrolls sideways (${document.documentElement.scrollWidth} > ${vw})`);
  // the floating things do not sit on each other, and none is under the navigation
  const box = s => { const e = document.querySelector(s); if (!e || !shown(e)) return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
  const hit = (a, b) => a && b && a.l < b.r - 1 && a.r > b.l + 1 && a.t < b.b - 1 && a.b > b.t + 1;
  const nav = tabR ? { l: tabR.left, t: tabR.top, r: tabR.right, b: tabR.bottom } : null, dock = box('#dock'), fab = box('.fab');
  if (dock && getComputedStyle(document.querySelector('#dock')).position === 'fixed' && getComputedStyle(document.querySelector('#dock')).opacity !== '0') { if (hit(dock, nav)) out.push('the time and Sync bar is under the navigation'); if (hit(dock, fab)) out.push('the time and Sync bar overlaps the + button'); if (dock.l < L - 1 || dock.r > vw - R + 1) out.push('the time and Sync bar is under the notch'); }
  if (fab) { if (hit(fab, nav)) out.push('the + button is under the navigation'); if (fab.r > vw - R + 1) out.push('the + button is under the notch'); }
  return out;
}"""

SCROLLERS = """() => { const m = document.querySelector('#main'), vh = innerHeight, vw = innerWidth;
  // every area that scrolls up and down, and a spot on it where a finger really lands on it (not on a floating button or something drawn over it); each keeps one id for good
  const reg = window.__screg = window.__screg || { n: 0, byEl: new Map(), byId: new Map() };
  const idOf = e => { let i = reg.byEl.get(e); if (!i) { i = ++reg.n; reg.byEl.set(e, i); reg.byId.set(i, e); } return i; };
  // the part of a box that is on screen: cut by the screen and by every ancestor that hides what lies outside it (a day column that a sideways swipe has moved out of view is not under a finger)
  const vis = e => { let r = e.getBoundingClientRect(), l = Math.max(r.left, 0), t = Math.max(r.top, 0), rt = Math.min(r.right, vw), b = Math.min(r.bottom, vh);
    for (let a = e.parentElement; a && a !== document.documentElement; a = a.parentElement) { const s = getComputedStyle(a); if (/(auto|scroll|hidden|clip)/.test(s.overflowX + s.overflowY)) { const q = a.getBoundingClientRect(); l = Math.max(l, q.left); rt = Math.min(rt, q.right); t = Math.max(t, q.top); b = Math.min(b, q.bottom); } }
    return { left: l, top: t, right: rt, bottom: b, width: rt - l, height: b - t }; };
  const list = [m, ...m.querySelectorAll('*')].filter(e => { const s = getComputedStyle(e); if (!/(auto|scroll)/.test(s.overflowY) || e.scrollHeight <= e.clientHeight + 2) return false; const r = vis(e); return r.width > 40 && r.height > 24 && r.bottom > 0 && r.top < vh; });
  const chainAt = (x, y) => { const out = []; for (let a = document.elementFromPoint(x, y); a && a !== document.documentElement; a = a.parentElement) { if (getComputedStyle(a).position === 'fixed') return []; /* a floating button or bar: a swipe on it does not belong to the page */ if (reg.byEl.has(a) || list.includes(a)) out.push(idOf(a)); } return out; };
  return list.map(e => { const id = idOf(e), r = e.getBoundingClientRect(), t = Math.max(r.top, 0), b = Math.min(r.bottom, vh); let pt = null;
    for (const fy of [0.8, 0.5, 0.3, 0.9, 0.15]) { for (const fx of [0.62, 0.35, 0.8, 0.5, 0.2]) { const x = Math.min(r.left + r.width * fx, vw - 70), y = t + (b - t) * fy; const c = chainAt(x, y); if (c.includes(id)) { pt = { x, y, chain: c }; break; } } if (pt) break; }
    return { id, name: (e.className.toString().split(' ')[0] || e.tagName), x: pt && pt.x, y: pt && pt.y, chain: pt && pt.chain, top: e.scrollTop, max: e.scrollHeight - e.clientHeight }; }); }"""
STATE = """(ids) => ids.map(i => { const e = window.__screg.byId.get(i); return e && e.isConnected ? [e.scrollTop, e.scrollHeight - e.clientHeight] : null; })"""
RESET = """() => { for (const e of [document.querySelector('#main'), ...document.querySelectorAll('#main *')]) if (e.scrollTop) e.scrollTop = 0; }"""

def swipe_up(cdp, x, y, dist, steps=10):
    """A finger drags up (the content scrolls down): real touch events, so touch-action, overscroll and script handlers all take part."""
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
    for i in range(1, steps + 1): cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x, 'y': y - dist * i / steps}]})
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})

CAL_VIEWS = ['Month', 'Week', '3 days', 'Day', 'Agenda', 'Classes', 'Countdowns', 'Time zones']
SCROLL_PAGES = ['home', 'tasks', 'gantt', 'matrix', 'kanban', 'habits', 'contacts', 'stats', 'history', 'zones', 'templates', 'focus']

# notes whether the main part of the screen is replaced (what render() and renderMain() do)
WATCH = """() => { window.__redrawn = false; if (window.__watch) window.__watch.disconnect(); const m = document.querySelector('#main');
  window.__watch = new MutationObserver(() => { window.__redrawn = true; }); window.__watch.observe(m, { childList: true }); window.__watch.observe(m.parentNode, { childList: true }); }"""

def scroll_checks(pg, cdp, w, h, bad, tag='', pages=True):
    """Every scrollable area on the Calendar (all its views) and the other pages answers a finger and can be scrolled to its end; the grids keep a usable size."""
    def reach_once(label):
        """Swipe on every scrollable area (at a spot where a finger can land on it): it, and every area around it that the swipe carries on into, must end up at its end.
        Each is tried from the top of a freshly reset page, innermost first, so one swipe never moves the spot of the next."""
        found = []
        pg.evaluate(RESET); pg.wait_for_timeout(200)
        first = pg.evaluate(SCROLLERS); names = {sc['id']: sc['name'] for sc in first}; ok = set()
        for sc0 in reversed([sc for sc in first if sc['max'] >= 8]):
            if sc0['id'] in ok: continue
            pg.evaluate(RESET); pg.wait_for_timeout(150)
            sc = next((c for c in pg.evaluate(SCROLLERS) if c['id'] == sc0['id']), None)
            if sc is None or sc['chain'] is None:  # (under the floating bar at the top of the page: a person scrolls the page until it is clear, so do that and look again)
                pg.evaluate("(i) => { const e = window.__screg.byId.get(i); if (e && e.isConnected) e.scrollIntoView({ block: 'center' }); }", sc0['id']); pg.wait_for_timeout(150)
                sc = next((c for c in pg.evaluate(SCROLLERS) if c['id'] == sc0['id']), None)
            if sc is None or sc['chain'] is None: found.append(f'{w}x{h}{tag} {label}: "{sc0["name"]}" scrolls but a finger cannot land on it (something covers all of it)'); continue
            for c in sc['chain']: names.setdefault(c, '?')
            x, y = min(sc['x'], w - NOTCH['right'] - 20), min(max(sc['y'], 24), h - 30)
            before = pg.evaluate(STATE, sc['chain'])
            for _ in range(8):
                swipe_up(cdp, x, y, min(220, h * 0.5)); pg.wait_for_timeout(80)
            pg.wait_for_timeout(250)
            after = pg.evaluate(STATE, sc['chain'])
            for i, b4, st in zip(sc['chain'], before, after):
                nm = names.get(i, '?')
                if st is None: found.append(f'{w}x{h}{tag} {label}: the screen was redrawn while swiping on "{sc0["name"]}"'); continue
                if st[1] - st[0] <= 3: ok.add(i)
                elif b4 and st[0] <= b4[0] + 1: found.append(f'{w}x{h}{tag} {label}: "{nm}" does not scroll when swiped on "{sc0["name"]}" (stays at {round(st[0])} of {round(st[1])})')
                else: found.append(f'{w}x{h}{tag} {label}: "{nm}" stops at {round(st[0])} of {round(st[1])} when swiped on "{sc0["name"]}"')
        return found
    def reach(label, reopen):
        # The app redraws some screens by itself (the timetable once a minute, see main.js). A redraw in the middle of a swipe throws away the boxes being
        # measured and says nothing about scrolling. Only then is a problem measured again, on the screen opened afresh; a problem on a screen that was
        # not redrawn is reported at once, and a swipe that itself causes a redraw does so every time.
        for attempt in (1, 2, 3):
            pg.evaluate(WATCH)
            found = reach_once(label)
            if not found: return
            if attempt == 3 or not pg.evaluate('window.__redrawn'): break
            print(f'  {w}x{h}{tag} {label}: the screen was redrawn while it was being measured, measuring it again ({attempt}/2). Found: {found[0]}', flush=True)
            reopen()
        bad.extend(found)
    def open_page(page):
        pg.evaluate("(p) => { closeModal(); U.page = p; U.sel = null; render(); }", page); pg.wait_for_timeout(180)
    def open_view(page, v):
        open_page(page)
        found = pg.evaluate("(v) => { const b = [...document.querySelectorAll('#main .vtabs button')].find(b => b.textContent.trim() === v); if (b) b.click(); return !!b; }", v)
        pg.wait_for_timeout(250)
        return found
    for v in CAL_VIEWS:
        for page in ('calendar',):  # (the timetable page is the same screen with the grid views selected)
            if not open_view(page, v): continue
            reach(f'{page} {v}', lambda: open_view(page, v))
            u = pg.evaluate("""() => { const q = s => document.querySelector(s), r = e => e && e.getBoundingClientRect(); const d = q('.day'), body = q('.tt-body'), sc = q('.tt-scroll'), top = q('.tt-top');
              return { day: d ? r(d).height : null, grid: sc && top ? r(sc).height - r(top).height : null }; }""")
            if u['day'] is not None and u['day'] < 54: bad.append(f'{w}x{h}{tag} {page} {v}: month cells are only {round(u["day"])} px high (room for the date and two entries needs 54)')
            if u['grid'] is not None and u['grid'] < min(170, h * 0.5): bad.append(f'{w}x{h}{tag} {page} {v}: the hour grid shows only {round(u["grid"])} px (the headers take the rest)')
    for page in (SCROLL_PAGES if pages else []):
        open_page(page); reach(page, lambda: open_page(page))

SETTING_TABS = ['general', 'appearance', 'input', 'notes', 'notifications', 'sound', 'access', 'keys', 'sections', 'data', 'backups', 'integrity', 'widgets', 'about']
PAGES = ['home', 'tasks', 'notes', 'calendar', 'timetable', 'gantt', 'matrix', 'habits', 'focus', 'templates', 'contacts', 'stats', 'history', 'countdowns', 'zones', 'kanban']
DIALOGS = ['openListForm(null, "")', 'openProjectForm(null)', 'openSync()', 'openAbout()', 'packCodeOpen("")', 'packLibraryOpen()', 'askConfirm("Delete this?", "It cannot be undone.")', 'openImport()']

def run(w, h, shots=False):
    bad = []
    with sync_playwright() as p:
        b, ctx, pg = launch(p, mobile=True, w=w, h=h)
        cdp = ctx.new_cdp_session(pg); cdp.send('Emulation.setSafeAreaInsetsOverride', {'insets': NOTCH})
        pg.evaluate(FIX); pg.wait_for_timeout(200)
        def check(label, js=None, wait=180):
            if js: pg.evaluate(js)
            pg.wait_for_timeout(wait)
            pg.wait_for_function("!document.getAnimations().some(a => a instanceof CSSTransition)", timeout=4000)  # (a menu drawer that is still sliding shut is a moving picture, not a layout)
            for m in pg.evaluate(AUDIT, [NOTCH['left'], NOTCH['right']]): bad.append(f'{w}x{h} {label}: {m}')
            shot(pg, f'landscape-{w}x{h}-{label.replace(" ", "_").replace("/", "_")}.png')
        def clean(): pg.evaluate("closeModal(); document.body.classList.remove('drawer'); U.sel=null; U.noteSel=null")
        for page in PAGES:
            clean(); check(f'page {page}', f"U.page='{page}'; U.sel=null; render()")
        clean(); check('task panel', "U.page='tasks'; U.sel='t1'; render()")
        clean(); check('menu drawer', "U.page='tasks'; U.sel=null; render(); document.body.classList.add('drawer')", 400)
        clean(); check('note open', "U.page='notes'; U.noteSel=S.notes[0].id; render()")
        for t in SETTING_TABS:
            clean(); check(f'settings {t}', f"openSettings('{t}')", 320)
        for d in DIALOGS:
            clean(); check('dialog ' + d.split('(')[0], f"void ({d})", 200)
        clean(); check('help', "openHelp()", 250)
        clean(); pg.evaluate("U.page='tasks'; render(); void dwEdit(null)"); pg.wait_for_selector('.dwed'); check('drawing editor', None, 300); pg.evaluate("dwClose()")
        scroll_checks(pg, cdp, w, h, bad)
        pg.evaluate("S.settings.ui.scale = 1.25; applyScale(); closeModal()"); pg.wait_for_timeout(300)  # the interface zoomed in (Settings > Appearance)
        scroll_checks(pg, cdp, w, h, bad, ' at 125%', pages=False)
        errs = [e for e in pg.errs if 'ERR_' not in e]
        if errs: bad.append(f'{w}x{h}: page errors {errs[:2]}')
        b.close()
    return bad

if __name__ == '__main__':
    import sys
    sizes = [tuple(map(int, a.split('x'))) for a in sys.argv[1:]] or SMALL
    allbad = []
    for w, h in sizes:
        print(f'auditing {w}x{h} …', flush=True); allbad += run(w, h)
    if allbad:
        print('\n'.join(allbad)); raise SystemExit(f'{len(allbad)} landscape layout problems')
    print(f'landscape audit passed ({len(sizes)} phone sizes with a notch; {len(PAGES)} pages, task panel, menu, note, {len(SETTING_TABS)} Settings pages, {len(DIALOGS)} dialogs, help, drawing editor; touch scrolling of every Calendar view and {len(SCROLL_PAGES)} pages, also zoomed to 125%)')
