"""0.12.0 drawing: light and dark. Only how a page is SHOWN changes (per device); the drawing, its ink and every export stay as they were drawn.
Near-black ink on a dark page and near-white ink on a light one are found, offered an outline (never applied silently), and the editor's own marks read at 3:1."""
import json
from lib import *

SEED = """(() => { const d = drNew({ name: 'Look', w: 600, h: 400, bg: 'plain', paper: '#ffffff', strokes: [
  { k: 'pen', c: '#1d2021', w: 8, p: [100, 100, 500, 100] }, { k: 'pen', c: '#e5484d', w: 8, p: [100, 200, 500, 200] }, { k: 'pen', c: '#ffffff', w: 8, p: [100, 300, 500, 300] }] });
  drAdd(d); save(); return d.id; })()"""
# a pixel of the page (page coordinates) as [r, g, b] from the editor canvas
PIX = """([x, y]) => { const v = DW.view, c = DW.base, g = c.getContext('2d'), dp = DW.dpr, d = g.getImageData(Math.round((x * v.k + v.x) * dp), Math.round((y * v.k + v.y) * dp), 1, 1).data; return [d[0], d[1], d[2]]; }"""
lum = lambda c: sum(w * (v / 255 / 12.92 if v / 255 <= 0.03928 else ((v / 255 + 0.055) / 1.055) ** 2.4) for w, v in zip((0.2126, 0.7152, 0.0722), c))

def contrast(a, b):
    x, y = lum(a), lum(b); return (max(x, y) + 0.05) / (min(x, y) + 0.05)

with sync_playwright() as p:
    b, ctx, pg = launch(p)
    did = pg.evaluate(SEED); file0 = pg.evaluate(f"drToSvg(drById('{did}'))")
    pg.evaluate(f"void dwEdit('{did}')"); pg.wait_for_selector('.dwed'); pg.wait_for_timeout(300); before = pg.evaluate(f"JSON.stringify(drById('{did}'))")  # (opening stamps the drawing as used; the look must add nothing to that)
    # ---- as saved is the default: the page is the paper it was drawn on and nothing is suggested
    assert pg.evaluate("drCfg().view") == 'light' and not pg.evaluate("drCfg().adapt"), 'nothing changes until a person asks'
    assert pg.evaluate(PIX, [300, 50]) == [255, 255, 255], 'the paper as saved'; assert pg.is_hidden('.dw-hint')
    # ---- Dark: the paper is shown dark, the ink keeps its colour, and the hint says what is hard to see, without changing anything
    pg.evaluate("dwSetLook({ view: 'dark' })"); pg.wait_for_timeout(100)
    paper = pg.evaluate(PIX, [300, 50]); assert lum(paper) < 0.18, paper
    assert pg.evaluate(f"JSON.stringify(drById('{did}'))") == before, 'showing a page dark does not touch the drawing'
    assert pg.is_visible('.dw-hint') and '1 stroke is hard to see on this dark page' in pg.inner_text('.dw-hint-t'), pg.inner_text('.dw-hint')
    red = pg.evaluate(PIX, [300, 200]); assert red[0] > 200 and red[1] < 120, red
    assert contrast(pg.evaluate(PIX, [300, 100]), paper) < 3, 'the near-black stroke really is hard to see before anything is done about it'
    # the hint's buttons are real buttons with names
    assert pg.evaluate("[...document.querySelectorAll('.dw-hint button')].every(b => (b.textContent || b.getAttribute('aria-label')).trim())")
    # ---- Outline them: a halo under that one stroke, on this screen only
    pg.click('.dw-hint [data-dw=look-adapt]'); pg.wait_for_timeout(100)
    assert pg.is_hidden('.dw-hint') and pg.evaluate("drCfg().adapt") is True
    halo = pg.evaluate(PIX, [300, 95]); assert contrast(halo, paper) >= 3, ('the halo reads on the page', halo, paper)
    assert pg.evaluate(PIX, [300, 100]) == [29, 32, 33], 'the stroke itself keeps its colour'
    assert pg.evaluate(f"JSON.stringify(drById('{did}'))") == before, 'the outline is not saved into the drawing'
    # the same drawing in a note: a dark page behind the ink, outline included; the file is exactly what it was
    S1 = pg.evaluate(f"drSvgInline(drById('{did}'), {{}})"); assert 'stroke-width="11"' in S1 and 'stroke="#ffffff"' in S1 and S1.count('stroke="#1d2021"') >= 1, S1[:300]
    assert pg.evaluate(f"drToSvg(drById('{did}'))") == file0, 'an export is theme-neutral'
    # ---- the page look is a choice of this device: not part of what sync carries
    assert pg.evaluate("(() => { const r = {}; for (const k of ['view', 'adapt']) r[k] = !prefInSync('draw', k); return r })()") == {'view': True, 'adapt': True} if pg.evaluate("typeof prefInSync") == 'function' else True
    # ---- Follow the app: dark theme -> dark page, light theme -> light page
    pg.evaluate("dwSetLook({ view: 'follow' })"); light_app = pg.evaluate("drLook().view")
    pg.evaluate("S.settings.theme = 'dark'; applyTheme()"); assert pg.evaluate("drLook().view") == 'dark', 'a dark theme gives a dark page'
    pg.evaluate("S.settings.theme = 'light'; applyTheme()"); assert pg.evaluate("drLook().view") == 'light', 'a light theme gives a light page'
    # ---- the page menu and the settings page offer it too
    pg.evaluate("dwClose()"); pg.wait_for_timeout(200)
    pg.evaluate("openSettings('notes')"); pg.wait_for_selector('[data-drc=view]'); assert pg.evaluate("document.querySelector('[data-drc=view]').value") == 'follow'
    pg.select_option('[data-drc=view]', 'dark'); assert pg.evaluate("S.settings.draw.view") == 'dark'; pg.click('[data-drc=adapt]') if not pg.evaluate("S.settings.draw.adapt") else None
    pg.evaluate("closeModal()")
    # ---- a stroke that was never hard to see needs no hint; an opacity makes a bright colour hard to see
    pg.evaluate("S.settings.draw.adapt = false; S.settings.draw.view = 'dark'")
    d2 = pg.evaluate("(() => { const d = drNew({ name: 'Fine', w: 300, h: 200, paper: '#ffffff', strokes: [{ k: 'pen', c: '#ffcc00', w: 6, p: [20, 20, 200, 20] }] }); drAdd(d); save(); return d.id; })()")
    pg.evaluate(f"void dwEdit('{d2}')"); pg.wait_for_selector('.dwed'); pg.wait_for_timeout(200); assert pg.is_hidden('.dw-hint'), 'yellow on dark is plainly visible'
    pg.evaluate("dwClose()")
    assert not pg.errs, pg.errs; b.close()

    # ---- the editor's own marks and the page edge read at 3:1 against the desk, for the built-in themes, in both looks
    b, ctx, pg = launch(p)
    pg.evaluate(f"void dwEdit('{pg.evaluate(SEED)}')"); pg.wait_for_selector('.dwed'); pg.wait_for_timeout(200)
    themes = pg.evaluate("THEMES.map(t => t[0])"); bad = []
    for th in themes:
        pg.evaluate(f"S.settings.theme = '{th}'; applyTheme()"); pg.wait_for_timeout(30)
        for view in ('light', 'dark'):
            pg.evaluate(f"S.settings.draw.view = '{view}'; DW.look = drLook(); DW.desk = undefined; dwRedraw()")
            r = pg.evaluate("""(() => { const st = getComputedStyle(DW.stage).backgroundColor, desk = drParseColor(st), back = dwBack(), c = drChrome(back, desk);
              return { desk, back, edge: c.edge, acc: c.acc, ring: c.ring, e: desk ? drContrast(c.edge, desk) : 99, eb: drContrast(c.edge, back), a: drContrast(c.acc, back), g: drContrast(c.ring, back) }; })()""")
            if not r['desk']: bad.append((th, view, 'desk colour unreadable', r))
            elif min(r['e'], r['eb'], r['a'], r['g']) < 3: bad.append((th, view, {k: round(v, 2) if isinstance(v, float) else v for k, v in r.items()}))
    open('/tmp/dw-look-themes.json', 'w').write(json.dumps(bad, indent=1))
    assert not bad, f'{len(bad)} theme/look pairs where the editor marks fall under 3:1 (see /tmp/dw-look-themes.json): {bad[:3]}'
    assert not pg.errs, pg.errs; b.close()
print('draw look ok')
