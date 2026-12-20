"""0.11.0 Pack themes with a font, sounds, layout, glass and keyword colours: they reach the page, the person's own choices win, each part can be switched off, a phone works."""
import json
from lib import *

FONT = 'data:font/woff2;base64,AAAA'
PACK = {"opentick": "pack", "format": 6, "id": "paper-ink", "name": "Paper and ink", "version": "1.0.0", "themes": [
    {"name": "Paper glass", "base": "glass", "vars": {"--bg": "#fbf7ee", "--text": "#2b2118", "--acc": "#b5532b"},
     "font": {"ui": "serif", "code": "mono", "lh": 110, "faces": [{"name": "Inkwell", "data": FONT}]},
     "layout": {"rows": "airy", "radius": 14, "sidebar": "right", "sidebarWidth": 260, "detailWidth": 420},
     "glass": {"blur": 10, "tint": 60, "wall": ["#ffd7ba", "#c9e4de", "#dbcdf0"]}, "kw": {"date": "#2f6fb5"},
     "sounds": {"done": [{"freq": 523, "len": 0.1}]}, "draw": {"palette": ["#2b2118", "#b5532b"]}}]}

with sync_playwright() as p:
    b, ctx, pg = launch(p, w=1280, h=800)
    r = pg.evaluate("(t) => { const x = packParse(t); packInstall(x.pack, { kind: 'file' }); return [x.warnings, S.settings.customThemes.map(c => c.id)]; }", json.dumps(PACK)); assert r[0] == [], r
    tid = r[1][-1]; pg.evaluate("(id) => { prefSet('theme', id); applyTheme(); U.page = 'tasks'; U.nav = 'all'; render(); }", tid); pg.wait_for_timeout(300)
    assert pg.evaluate("document.documentElement.dataset.theme") == 'glass', 'it is built on the Glass theme'
    ff = pg.evaluate("getComputedStyle(document.body).fontFamily"); assert 'Charter' in ff, ('the theme sets the font', ff)
    assert pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--ot-lh').trim()") == '1.1'
    assert pg.evaluate("document.documentElement.style.getPropertyValue('--g-blur')") == '10px', 'its glass numbers are used'
    assert 'ffd7ba' in pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--g-wall')").replace(' ', '').lower().replace('rgb(255,215,186)', 'ffd7ba') or 'rgb(255, 215, 186)' in pg.evaluate("getComputedStyle(document.body).backgroundImage"), 'the colours behind the glass'
    assert pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--kw-date').trim()") == '#2f6fb5'
    # layout: sidebar on the right, wider panels, rounder, airier rows
    sd, mn = pg.evaluate("[document.querySelector('#side').getBoundingClientRect().left, document.querySelector('#main').getBoundingClientRect().left]"); assert sd > mn, ('the sidebar is on the right', sd, mn)
    assert abs(pg.evaluate("document.querySelector('#side').getBoundingClientRect().width") - 260) < 2
    pg.evaluate("S.tasks.length || addTask({ title: 'Check the layout' }); render()"); pg.wait_for_timeout(200)
    assert pg.evaluate("getComputedStyle(document.querySelector('.task')).borderRadius") == '14px'
    assert pg.evaluate("getComputedStyle(document.querySelector('.task')).paddingTop") == '15px'
    assert pg.evaluate("document.querySelectorAll('.rs').length === 0 || [...document.querySelectorAll('#rs-side,#rs-detail')].every(e => getComputedStyle(e).display === 'none')"), 'the drag handles are put away while the sidebar is moved'
    shot(pg, 'packlook-theme.png')
    # the person's own width wins
    pg.evaluate("S.settings.ui.sideW = 340; uiApply()"); pg.wait_for_timeout(150)
    assert abs(pg.evaluate("document.querySelector('#side').getBoundingClientRect().width") - 340) < 2, 'a panel the person resized keeps the person\'s width'
    pg.evaluate("S.settings.ui.sideW = 300; uiApply()")
    # the person's own font wins
    pg.evaluate("prefSet('look.ui', 'mono'); applyTheme()"); pg.wait_for_timeout(100)
    assert 'monospace' in pg.evaluate("getComputedStyle(document.body).fontFamily") or 'Menlo' in pg.evaluate("getComputedStyle(document.body).fontFamily"), 'the person\'s own font beats the theme\'s'
    pg.evaluate("prefSet('look.ui', 'default'); applyTheme()")
    # Settings: each part can be switched off
    pg.evaluate("openSettings('appearance')"); pg.wait_for_selector('.spanel[data-panel="plook"] [data-plk]')
    boxes = pg.evaluate("[...document.querySelectorAll('[data-plk]')].map(x => x.dataset.plk)"); assert boxes == ['font', 'sounds', 'layout', 'glass', 'kw', 'draw'], boxes
    pg.uncheck('[data-plk=layout]'); pg.wait_for_timeout(200)
    assert pg.evaluate("document.documentElement.hasAttribute('data-pl-side')") is False and pg.evaluate("S.settings.look.tp.layout") is False
    pg.uncheck('[data-plk=kw]'); pg.wait_for_timeout(200); assert pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--kw-date').trim()") != '#2f6fb5'
    pg.uncheck('[data-plk=glass]'); pg.wait_for_timeout(200); assert pg.evaluate("document.documentElement.style.getPropertyValue('--g-blur')") == '28px', 'the person\'s own glass numbers are back'
    shot(pg, 'packlook-settings.png')
    pg.check('[data-plk=layout]'); pg.wait_for_timeout(200); assert pg.evaluate("document.documentElement.getAttribute('data-pl-side')") == 'right'
    # another theme: nothing of it is left, and the panel is empty
    pg.evaluate("closeModal(); prefSet('theme', 'dark'); applyTheme()"); pg.wait_for_timeout(150)
    assert pg.evaluate("['data-pl-side', 'data-pl-rows', 'data-pl-r'].every(a => !document.documentElement.hasAttribute(a))") and pg.evaluate("document.documentElement.style.getPropertyValue('--pl-r')") == ''
    # sounds: the cue plays (no error) with the theme's notes
    pg.evaluate("(id) => { prefSet('theme', id); applyTheme(); }", tid); assert pg.evaluate("plookSound('done').n.length") == 1 and pg.evaluate("sfxPlay('done')") in (True, False)
    # a phone: the layout stays a drawer, and nothing runs off the screen
    pg.close(); ctx.close(); b.close()
    b, ctx, pg = launch(p, mobile=True, w=390, h=800)
    pg.evaluate("(t) => { const x = packParse(t); packInstall(x.pack, { kind: 'file' }); prefSet('theme', S.settings.customThemes[S.settings.customThemes.length - 1].id); applyTheme(); U.page = 'tasks'; U.nav = 'all'; render(); }", json.dumps(PACK)); pg.wait_for_timeout(300)
    assert pg.evaluate("document.documentElement.scrollWidth") <= 392, 'no sideways scrolling on a phone'
    assert pg.evaluate("document.querySelector('#side').getBoundingClientRect().right") <= 2, 'the drawer is still off to the left'
    assert not pg.errs, pg.errs
    b.close()
print('packlook browser: ok')
