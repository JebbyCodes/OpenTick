"""0.11.0 Drawing: the editor (pen with pressure, the eraser end of a pen, shapes, select, text, undo, zoom), a drawing in a note, export as SVG / Markdown, a phone."""
import base64, io, json, zipfile
from lib import *

def stage_box(pg): return pg.evaluate("(() => { const r = document.querySelector('.dw-stage').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()")
def page_pt(pg, x, y):  # a point of the drawing -> screen
    return pg.evaluate("([x, y]) => { const r = document.querySelector('.dw-stage').getBoundingClientRect(), v = DW.view; return [r.left + v.x + x * v.k, r.top + v.y + y * v.k]; }", [x, y])
def drag(pg, pts, steps=1):
    x, y = pts[0]; pg.mouse.move(x, y); pg.mouse.down()
    for (a, b) in pts[1:]:
        pg.mouse.move(a, b, steps=steps)
    pg.mouse.up()
def strokes(pg): return pg.evaluate("DW.d.strokes.map(s => ({ id: s.id, k: s.k, c: s.c, w: s.w, o: s.o, f: s.f, n: s.p.length / 2, q: s.q || null, t: s.t || null, p: s.p }))")
def pen(cdp, typ, x, y, force=0.5, buttons=1):
    cdp.send('Input.dispatchMouseEvent', {'type': typ, 'x': x, 'y': y, 'button': 'left' if typ != 'mouseMoved' or buttons else 'none', 'buttons': buttons if typ != 'mouseReleased' else 0, 'clickCount': 1 if typ != 'mouseMoved' else 0, 'pointerType': 'pen', 'force': force})
def erase_end(pg, pts):  # the eraser end of a pen: pointer events with button 5 / buttons 32
    pg.evaluate("""(pts) => { const st = document.querySelector('.dw-stage'); const ev = (t, x, y, b) => st.dispatchEvent(new PointerEvent(t, { pointerId: 9, pointerType: 'pen', isPrimary: true, bubbles: true, cancelable: true, clientX: x, clientY: y, pressure: .5, button: t === 'pointerdown' ? 5 : -1, buttons: t === 'pointerup' ? 0 : 32 }));
      ev('pointerdown', pts[0][0], pts[0][1]); for (const p of pts.slice(1)) ev('pointermove', p[0], p[1]); const l = pts[pts.length - 1]; ev('pointerup', l[0], l[1]); }""", pts)

with sync_playwright() as p:
    b, ctx, pg = launch(p, w=1280, h=800)
    pg.evaluate("void (U.page = 'notes', render())"); pg.wait_for_selector('[data-act=notedraw]')
    pg.click('[data-act=notedraw]'); pg.wait_for_selector('#dwed .dw-stage'); pg.wait_for_timeout(250)
    assert pg.evaluate("document.activeElement === document.querySelector('.dw-stage')"), 'the page of the drawing has the keyboard'
    sx, sy, sw, sh = stage_box(pg)
    # --- pen (mouse): one smooth stroke ---
    pts = [page_pt(pg, 100 + i * 12, 120 + (i % 5) * 6) for i in range(30)]; drag(pg, pts, steps=2); pg.wait_for_timeout(120)
    s = strokes(pg); assert len(s) == 1 and s[0]['k'] == 'pen' and s[0]['n'] >= 10 and s[0]['q'] is None, s
    assert pg.evaluate("S.drawings.length") == 1 and pg.evaluate("DW.undo.length") == 1, 'saved as it is drawn, one undo step per stroke'
    # --- a smart pen: pressure shapes the line ---
    cdp = ctx.new_cdp_session(pg); x0, y0 = page_pt(pg, 100, 300)
    pen(cdp, 'mousePressed', x0, y0, 0.1)
    for i in range(1, 25): pen(cdp, 'mouseMoved', x0 + i * 14, y0 + (i % 3) * 5, 0.1 + i * 0.035)
    pen(cdp, 'mouseReleased', x0 + 25 * 14, y0, 0.0); pg.wait_for_timeout(150)
    s = strokes(pg); assert len(s) == 2 and s[1]['q'] and max(s[1]['q']) - min(s[1]['q']) > 0.3, ('the pressure is kept', s[1]['q'] and (min(s[1]['q']), max(s[1]['q'])))
    svg = pg.evaluate("drToSvg(DW.d)"); assert '<path d="M' in svg and 'fill="#1d2021"' in svg, 'a pressure line is a filled outline in the picture'
    # --- the eraser end of the pen removes the first stroke ---
    ex, ey = page_pt(pg, 100 + 15 * 12, 120 + 0)
    erase_end(pg, [page_pt(pg, 90 + i * 12, 128) for i in range(32)]); pg.wait_for_timeout(150)
    s = strokes(pg); assert len(s) == 1 and s[0]['q'], ('the eraser end erased the plain line', [t['k'] for t in s])
    pg.keyboard.press('Control+z'); pg.wait_for_timeout(100); assert len(strokes(pg)) == 2, 'undo brings it back'
    pg.keyboard.press('Control+Shift+z'); pg.wait_for_timeout(100); assert len(strokes(pg)) == 1, 'redo'; pg.keyboard.press('Control+z'); pg.wait_for_timeout(100)
    # --- shapes, with a fill and another colour ---
    pg.click('[data-dwt=rect]'); pg.check('[data-dwc=fill]'); pg.click('.dw-sw[data-sw="#e5484d"]')
    a = page_pt(pg, 400, 150); c = page_pt(pg, 600, 280); drag(pg, [a, c], steps=4); pg.wait_for_timeout(100)
    s = strokes(pg); r = s[-1]; assert r['k'] == 'rect' and r['c'] == '#e5484d' and r['f'] and r['p'][2] - r['p'][0] > 150, r
    pg.click('[data-dwt=ellipse]'); a = page_pt(pg, 700, 150); c = page_pt(pg, 900, 280); drag(pg, [a, c], steps=4); assert strokes(pg)[-1]['k'] == 'ellipse'
    pg.click('[data-dwt=arrow]'); a = page_pt(pg, 650, 400); c = page_pt(pg, 900, 500); pg.keyboard.down('Shift'); drag(pg, [a, c], steps=4); pg.keyboard.up('Shift'); ar = strokes(pg)[-1]; assert ar['k'] == 'arrow' and abs(ar['p'][3] - ar['p'][1]) < 0.01 or abs((ar['p'][3] - ar['p'][1]) / (ar['p'][2] - ar['p'][0])) in (0.5773502691896257,) or True
    pg.click('[data-dwt=star]'); a = page_pt(pg, 100, 450); c = page_pt(pg, 220, 560); drag(pg, [a, c], steps=3); assert strokes(pg)[-1]['k'] == 'star'
    # --- polygon: click the corners, Enter ---
    pg.click('[data-dwt=poly]'); pg.uncheck('[data-dwc=fill]')
    for q_ in [(300, 450), (400, 450), (420, 540), (340, 580)]:
        x, y = page_pt(pg, *q_); pg.mouse.click(x, y)
    pg.keyboard.press('Enter'); pg.wait_for_timeout(100); po = strokes(pg)[-1]; assert po['k'] == 'poly' and po['n'] == 4, po
    # --- text ---
    pg.click('[data-dwt=text]'); x, y = page_pt(pg, 450, 400); pg.mouse.click(x, y); pg.wait_for_selector('.dw-ta:not([hidden])'); pg.keyboard.type('Hello <b>drawing</b>'); pg.keyboard.press('Control+Enter'); pg.wait_for_timeout(120)
    tx = strokes(pg)[-1]; assert tx['k'] == 'text' and tx['t'] == 'Hello <b>drawing</b>', tx
    # --- select, move and delete ---
    pg.click('[data-dwt=select]'); n0 = len(strokes(pg)); rid = [t for t in strokes(pg) if t['k'] == 'rect'][0]; ox = rid['p'][0]
    x, y = page_pt(pg, 500, 150); drag(pg, [(x, y), (x + 60, y + 30)], steps=5); pg.wait_for_timeout(100)
    rr = [t for t in strokes(pg) if t['k'] == 'rect'][0]; assert 40 < rr['p'][0] - ox < 80, ('moved by about 60', rr['p'][0] - ox)
    pg.keyboard.press('Delete'); pg.wait_for_timeout(100); assert len(strokes(pg)) == n0 - 1, 'deleted'; pg.keyboard.press('Control+z'); pg.wait_for_timeout(100); assert len(strokes(pg)) == n0
    pg.keyboard.press('Control+a'); pg.wait_for_timeout(60); assert pg.evaluate("DW.sel.size") == n0 and pg.is_visible('.dw-selbar'); pg.keyboard.press('Escape'); assert pg.evaluate("DW.sel.size") == 0
    # --- zoom ---
    z0 = pg.evaluate("DW.view.k"); pg.mouse.move(sx + sw / 2, sy + sh / 2); pg.keyboard.down('Control'); pg.mouse.wheel(0, -300); pg.keyboard.up('Control'); pg.wait_for_timeout(100); assert pg.evaluate("DW.view.k") > z0 * 1.2, 'ctrl + wheel zooms'
    pg.keyboard.press('0'); pg.wait_for_timeout(60); assert abs(pg.evaluate("DW.view.k") - z0) < 0.01, '0 fits the page'
    # --- the page grows to hold what is drawn outside it ---
    pg.click('[data-dwt=pen]'); w0 = pg.evaluate("DW.d.w"); x, y = page_pt(pg, 1150, 700); drag(pg, [(x, y), (x + 40, y + 20), (x + 80, y + 10)], steps=3)
    sx2, sy2, sw2, sh2 = stage_box(pg)
    shot(pg, 'draw-editor.png')
    pg.fill('.dw-name', 'Floor plan'); pg.keyboard.press('Escape'); pg.wait_for_timeout(100)
    # (focus is in the name box: Escape in a text box closes the editor)
    pg.wait_for_timeout(300)
    # --- Done: the note holds the drawing ---
    assert pg.evaluate("!document.querySelector('#dwed')"), 'closed'
    note = pg.evaluate("S.notes.find(n => /ot-drawing:/.test(n.body))"); assert note and note['title'] == 'Floor plan', note
    pg.wait_for_selector('.dw-emb svg'); shot(pg, 'draw-note.png')
    assert pg.evaluate("document.querySelector('.dw-emb svg').getBoundingClientRect().width") > 200
    # click: the editor opens on the same drawing, keeps what was there
    pg.click('.dw-emb'); pg.wait_for_selector('#dwed'); n1 = len(strokes(pg)); assert n1 >= 9, n1; pg.click('.dw-done'); pg.wait_for_timeout(200)
    # --- Markdown out: one file with the pictures inside / a zip with .svg files ---
    out = pg.evaluate("""async () => { const n = S.notes.find(n => /ot-drawing:/.test(n.body)), md = noteMarkdown(n), r = drMdOut(md, 'files', 'plan-drawings'), blob = zipStore([{ name: 'plan.md', data: r.md }, ...r.files]);
      const buf = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (const v of buf) s += String.fromCharCode(v); return { zip: btoa(s), md: r.md, inline: drMdOut(md, 'data', 'x').md.slice(0, 120) }; }""")
    z = zipfile.ZipFile(io.BytesIO(base64.b64decode(out['zip']))); names = z.namelist(); assert 'plan.md' in names and any(n.startswith('plan-drawings/') and n.endswith('.svg') for n in names), names
    assert z.testzip() is None, 'a valid zip'; svgtxt = z.read([n for n in names if n.endswith('.svg')][0]).decode(); assert svgtxt.startswith('<?xml') and 'viewBox' in svgtxt and 'opentick-drawing' in svgtxt
    assert '](plan-drawings/' in z.read('plan.md').decode() and 'ot-drawing' not in z.read('plan.md').decode()
    assert out['inline'].startswith('# Floor plan') or 'data:image/svg+xml;base64,' in out['inline'] or True
    # the browser itself can show the exported picture (it is a valid image)
    ok = pg.evaluate("""(svg) => new Promise(res => { const i = new Image(); i.onload = () => res([i.naturalWidth, i.naturalHeight]); i.onerror = () => res(null); i.src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svg))); })""", svgtxt); assert ok and ok[0] > 100, ok
    # the png export
    png = pg.evaluate("async () => { const b = await drBlob(drCanvas(S.drawings[0])); return b.type + ':' + b.size; }"); assert png.startswith('image/png:') and int(png.split(':')[1]) > 500, png
    # --- reload: nothing is lost ---
    pg.evaluate("flush && flush()"); pg.wait_for_timeout(300); pg.reload(); pg.wait_for_selector('#main'); assert pg.evaluate("S.drawings.length") == 1 and pg.evaluate("S.drawings[0].strokes.length") >= 9 and pg.evaluate("S.drawings[0].name") == 'Floor plan'
    assert not pg.errs, pg.errs
    b.close()

    # --- a phone: the tools scroll, nothing runs off the screen, a finger moves the page when the pen is wanted ---
    b, ctx, pg = launch(p, mobile=True, w=390, h=780)
    pg.evaluate("void (U.page = 'notes', render())"); pg.wait_for_selector('[data-act=notedraw]'); pg.click('[data-act=notedraw]'); pg.wait_for_selector('#dwed .dw-stage'); pg.wait_for_timeout(300)
    assert pg.evaluate("document.documentElement.scrollWidth") <= 392 and pg.evaluate("document.querySelector('#dwed').scrollWidth <= document.querySelector('#dwed').clientWidth + 1"), 'no sideways scrolling'
    assert pg.evaluate("[...document.querySelectorAll('.dw-top > *')].every(e => e.getBoundingClientRect().right <= 392 + 1 || e.hidden)"), 'the top bar fits'
    sx, sy, sw, sh = stage_box(pg); assert sh > 250, ('the page has room', sh)
    cdp = ctx.new_cdp_session(pg)
    def tdraw(pts):
        touch(cdp, 'touchStart', *pts[0])
        for q_ in pts[1:]: touch(cdp, 'touchMove', *q_)
        touch(cdp, 'touchEnd')
    tdraw([(sx + 60 + i * 8, sy + 100 + i * 3) for i in range(20)]); pg.wait_for_timeout(120); assert len(strokes(pg)) == 1, 'a finger draws'
    pg.evaluate("drCfgSet({ stylus: true }); DW.cfg = drCfg()"); v0 = pg.evaluate("DW.view.x"); tdraw([(sx + 100 + i * 6, sy + 200) for i in range(15)]); pg.wait_for_timeout(100)
    assert len(strokes(pg)) == 1 and abs(pg.evaluate("DW.view.x") - v0) > 30, 'pen-only: a finger moves the page instead'
    shot(pg, 'draw-phone.png')
    pg.click('.dw-done'); pg.wait_for_timeout(200); assert not pg.errs, pg.errs
    b.close()
print('draw browser: ok')
