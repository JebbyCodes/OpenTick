"""0.12.0: the floating bar with the time and Sync stays above the phone's bottom bar. With the sidebar hidden (a saved setting, also what Focus mode sets) a more
specific rule dropped the bar to the bottom edge, behind the tab bar, and it stayed there. Checked at phone sizes in both orientations, with the sidebar shown and
hidden, with a taller tab bar, and for the toast and the + button too."""
from lib import *

SIZES = [(390, 780), (360, 640), (412, 915), (667, 375), (736, 414), (844, 390), (915, 412)]

def boxes(pg):
    return pg.evaluate("""()=>{const r=s=>{const b=document.querySelector(s); if(!b) return null; const c=getComputedStyle(b); if(c.display==='none'||c.visibility==='hidden') return null; const x=b.getBoundingClientRect(); return {l:x.left,t:x.top,r:x.right,b:x.bottom}};
      return {dock:r('#dock'), tab:r('#tabbar'), fab:r('.fab'), vw:innerWidth, vh:innerHeight}}""")

def apart(a, b): return a is None or b is None or a['b'] <= b['t'] + 0.5 or a['t'] >= b['b'] - 0.5 or a['r'] <= b['l'] or a['l'] >= b['r']

with sync_playwright() as p:
    for (w, h) in SIZES:
        bw, ctx, pg = launch(p, mobile=True, w=w, h=h)
        for side in (True, False):
            pg.evaluate("(s)=>{S.settings.ui.side=s; uiApply();}", side); pg.wait_for_timeout(150)
            bx = boxes(pg); d, t = bx['dock'], bx['tab']
            assert d, ('the dock is shown', w, h, side)
            assert d['l'] >= 0 and d['r'] <= bx['vw'] + 0.5 and d['t'] >= 0 and d['b'] <= bx['vh'] + 0.5, ('inside the screen', w, h, side, d)
            assert apart(d, t), ('the dock is not under the tab bar', w, h, 'sidebar shown' if side else 'sidebar hidden', d, t)
            if t:
                assert apart(bx['fab'], t), ('the + button is not under the tab bar', w, h, bx['fab'], t)
                assert apart(d, bx['fab']), ('the dock and the + button do not overlap', w, h, d, bx['fab'])
        if boxes(pg)['tab']:
            # a taller tab bar (long labels wrapping): everything that floats follows it
            pg.evaluate("document.querySelector('#tabbar').style.paddingBottom='34px'"); pg.wait_for_timeout(200)
            for side in (True, False):
                pg.evaluate("(s)=>{S.settings.ui.side=s; uiApply();}", side); pg.wait_for_timeout(120)
                bx = boxes(pg); assert apart(bx['dock'], bx['tab']), ('the dock follows a taller tab bar', w, h, side, bx['dock'], bx['tab'])
            pg.evaluate("toast('A message')"); pg.wait_for_timeout(350)
            tb = pg.evaluate("(()=>{const x=document.querySelector('#toast').getBoundingClientRect(); return {l:x.left,t:x.top,r:x.right,b:x.bottom}})()")
            assert apart(tb, boxes(pg)['tab']), ('the toast is above the tab bar', w, h, tb)
        assert not pg.errs, pg.errs
        bw.close()
print('the time and Sync bar stays above the phone tab bar at', len(SIZES), 'sizes, portrait and landscape, with the sidebar shown or hidden')
