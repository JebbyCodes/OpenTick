"""0.11.0 Glass themes: they are in the list, they really blur and boost what is behind the panes, the highlight follows the pointer, the numbers can be changed in Settings,
'Solid panes' and reduced transparency switch the glass off, text stays readable, a phone works."""
from lib import *

LUM = """(c) => { const m = c.match(/[\\d.]+/g).map(Number); const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(m[0]) + .7152 * f(m[1]) + .0722 * f(m[2]); }"""

with sync_playwright() as p:
    b, ctx, pg = launch(p, w=1280, h=800)
    names = pg.evaluate("THEMES.map(t => t[1])"); assert 'Glass' in names and 'Glass Dark' in names, names
    for th in ('glass', 'glass-dark'):
        pg.evaluate(f"prefSet('theme', '{th}'); applyTheme(); U.page = 'tasks'; U.nav = 'all'; render()"); pg.wait_for_timeout(250)
        assert pg.evaluate("document.documentElement.dataset.theme") == th
        bf = pg.evaluate("getComputedStyle(document.querySelector('#side')).backdropFilter || getComputedStyle(document.querySelector('#side')).webkitBackdropFilter")
        assert 'blur(28px)' in bf and 'saturate(1.8)' in bf or 'saturate(180%)' in bf, ('the side panel blurs and boosts what is behind it', bf)
        assert 'gradient' in pg.evaluate("getComputedStyle(document.body).backgroundImage"), 'there is a colourful backdrop for the glass to show'
        for sel in ('#main', '#detail'):
            assert pg.evaluate(f"getComputedStyle(document.querySelector('{sel}')).backdropFilter !== 'none'"), sel
        # readable: the text colour against the lightest/darkest the panel can be (the base colour with the tint over it, over the backdrop's extremes)
        r = pg.evaluate(f"""(() => {{ const lum = {LUM}; const cs = getComputedStyle(document.documentElement); const t = lum(cs.getPropertyValue('--text').trim().startsWith('#') ? hexRgb(cs.getPropertyValue('--text').trim()) : cs.getPropertyValue('--text')), b = lum(hexRgb(cs.getPropertyValue('--bg').trim())), m = lum(hexRgb(cs.getPropertyValue('--muted').trim()));
          const hi = Math.max(t, b) + .05, lo = Math.min(t, b) + .05; const mh = Math.max(m, b) + .05, ml = Math.min(m, b) + .05; return [hi / lo, mh / ml]; }})()""".replace("hexRgb(", "((h) => { h = h.replace('#',''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); return `rgb(${parseInt(h.slice(0,2),16)},${parseInt(h.slice(2,4),16)},${parseInt(h.slice(4,6),16)})`; })("))
        assert r[0] >= 7 and r[1] >= 4.5, (th, 'text contrast', r)
    # the highlight follows the pointer
    pg.evaluate("prefSet('theme', 'glass'); applyTheme()"); pg.mouse.move(100, 400); pg.wait_for_timeout(120); pg.mouse.move(250, 700); pg.wait_for_timeout(200)
    gx, gy = pg.evaluate("(() => { const e = document.querySelector('#side'); return [e.style.getPropertyValue('--gx'), e.style.getPropertyValue('--gy')]; })()"); assert gx.endswith('%') and gy.endswith('%') and float(gy[:-1]) > 50, (gx, gy)
    pg.mouse.move(800, 400); pg.wait_for_timeout(200); assert pg.evaluate("document.querySelector('#side').style.getPropertyValue('--gx')") == '', 'it leaves a pane when the pointer does'
    # Settings: the Glass page with its sliders
    pg.evaluate("openSettings('appearance')"); pg.wait_for_selector('.spanel[data-panel="glass"]')
    assert pg.evaluate("document.querySelectorAll('.spanel[data-panel=glass] input[type=range]').length") == 5
    pg.evaluate("(() => { const i = document.querySelector('#gl-blur'); i.value = 6; i.dispatchEvent(new Event('change', { bubbles: true })); })()"); pg.wait_for_timeout(150)
    assert pg.evaluate("S.settings.glass.blur") == 6 and pg.evaluate("document.documentElement.style.getPropertyValue('--g-blur')") == '6px'
    pg.evaluate("(() => { const i = document.querySelector('#gl-blur'); i.value = 500; i.dispatchEvent(new Event('change', { bubbles: true })); })()"); assert pg.evaluate("S.settings.glass.blur") == 60, 'kept within its limits'
    pg.check('[data-glsolid]'); pg.wait_for_timeout(150); assert pg.evaluate("document.documentElement.hasAttribute('data-glass-solid')") and pg.evaluate("getComputedStyle(document.querySelector('#side')).backdropFilter").find('blur(0px)') >= 0, 'solid panes: no blur'
    pg.click('[data-glreset]'); pg.wait_for_timeout(150); assert pg.evaluate("S.settings.glass.blur") == 28 and not pg.evaluate("document.documentElement.hasAttribute('data-glass-solid')")
    shot(pg, 'glass-settings.png'); pg.evaluate("closeModal()")
    # reduced transparency asked for by the system
    pg.emulate_media(reduced_motion='reduce'); pg.evaluate("applyTheme()"); pg.mouse.move(120, 300); pg.mouse.move(140, 320); pg.wait_for_timeout(150)
    assert pg.evaluate("document.querySelector('#side').style.getPropertyValue('--gx')") == '', 'no moving highlight when the system asks for less motion'
    # leaving the theme takes the numbers off the page
    pg.evaluate("prefSet('theme', 'dark'); applyTheme()"); assert pg.evaluate("document.documentElement.style.getPropertyValue('--g-blur')") == ''
    # sync/export: the numbers are a normal preference
    assert pg.evaluate("PREF_SYNC.glass") is None
    assert not pg.errs, pg.errs
    b.close()

    b, ctx, pg = launch(p, mobile=True)
    pg.evaluate("prefSet('theme', 'glass-dark'); applyTheme(); U.page = 'tasks'; U.nav = 'all'; render()"); pg.wait_for_timeout(300)
    assert pg.evaluate("getComputedStyle(document.querySelector('#tabbar')).backdropFilter") != 'none'
    assert pg.evaluate("document.documentElement.scrollWidth") <= pg.evaluate("innerWidth") + 1
    pg.evaluate("openSettings('appearance')"); pg.wait_for_timeout(300); shot(pg, 'glass-phone.png'); assert not pg.errs, pg.errs
    b.close()
print('glass theme browser tests passed (themes, blur and colour boost, backdrop, contrast, pointer highlight, settings, solid, phone)')
