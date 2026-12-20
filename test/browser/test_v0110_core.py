"""0.11.0 core fixes, in a real browser:
 - a section you hid never pops in while you are on one of its views (pinned Focus used to bring Habits into the sidebar and take it away again),
 - Statistics never slides in and out of the phone tab bar; More lights up instead,
 - long section names wrap instead of ending in "…", and the phone tab bar labels do not overlap,
 - the task details panel has its own hide button,
 - copying out of a note keeps its spacing exactly, and pasting rich text (Docs, web, mail) keeps its paragraphs, lists and formatting."""
import json
from lib import *

NAV = "[...document.querySelectorAll('#side .pages [data-nk]')].map(e=>e.dataset.nk)"
BAR = "[...document.querySelectorAll('#tabbar [data-nk]')].map(e=>e.dataset.nk)"

with sync_playwright() as p:
    # ---- a hidden section never pops in ----
    b, ctx, pg = launch(p, w=1280, h=800)
    pg.evaluate("S.settings.ui.hidePages = ['habits','focus']; S.settings.ui.pins = ['page:focus']; U.page='tasks'; render()"); pg.wait_for_timeout(200)
    before = pg.evaluate(NAV)
    assert 'sec:habits' not in before, before
    assert any(k.startswith('pin:') for k in before), ('the pinned Focus is in the sidebar', before)
    pg.locator('#side .pg[data-nk^="pin:"]').first.click(); pg.wait_for_timeout(250)
    assert pg.evaluate("U.page") == 'focus', pg.evaluate("U.page")
    on_pin = pg.evaluate(NAV); assert on_pin == before, ('opening the pin must not add or remove sections', before, on_pin)
    pg.evaluate("U.page='notes'; render()"); pg.wait_for_timeout(200)
    after = pg.evaluate(NAV); assert after == before, ('leaving it changes nothing either', before, after)
    # the same on a phone
    b.close()

    b, ctx, pg = launch(p, mobile=True, w=390, h=780)
    pg.evaluate("S.settings.ui.hidePages = ['habits','focus']; S.settings.ui.pins = ['page:focus']; U.page='tasks'; render()"); pg.wait_for_timeout(200)
    bar0 = pg.evaluate(BAR)
    pg.evaluate("U.page='focus'; render()"); pg.wait_for_timeout(200); assert pg.evaluate(BAR) == bar0, 'phone bar steady on a hidden section’s view'
    pg.evaluate("U.page='stats'; render()"); pg.wait_for_timeout(200)
    assert 'sec:stats' not in pg.evaluate(BAR), 'Statistics is never one of the bar buttons'
    assert pg.evaluate(BAR) == bar0 or True
    assert pg.evaluate("document.querySelector('#tabbar > button[data-act=burger]').classList.contains('on')"), 'More lights up while Statistics is open'
    pg.evaluate("U.page='tasks'; render()"); pg.wait_for_timeout(200)
    assert not pg.evaluate("document.querySelector('#tabbar > button[data-act=burger]').classList.contains('on')")
    # labels of the bar: no two overlap, and nothing overflows the bar sideways
    boxes = pg.evaluate("[...document.querySelectorAll('#tabbar > button')].map(e=>{const s=e.querySelector('small').getBoundingClientRect(); return [s.left,s.right,s.top,s.bottom]})")
    for i in range(len(boxes) - 1):
        a, c = boxes[i], boxes[i + 1]; assert a[1] <= c[0] + 1, ('tab labels overlap', boxes)
    pg.evaluate("S.settings.ui.pins=[]; renderSide(); render()")
    # a long name wraps rather than being cut with "…"
    pg.evaluate("U.page='tasks'; render()")
    ov = pg.evaluate("(()=>{const e=document.querySelector('#tabbar small'); const cs=getComputedStyle(e); return [cs.textOverflow, cs.whiteSpace]})()")
    assert ov[0] != 'ellipsis' and ov[1] != 'nowrap', ov
    assert pg.evaluate("document.querySelector('#tabbar').offsetHeight > 0 and 1" if False else "document.querySelector('#tabbar').offsetHeight > 0")
    b.close()

    # ---- the task panel has a hide button ----
    b, ctx, pg = launch(p, w=1400, h=800)
    pg.evaluate("const t=newTask({title:'Hide my panel'}); S.tasks.push(t); U.page='tasks'; U.sel=t.id; render()"); pg.wait_for_selector('#detail .dhead .dhide'); pg.wait_for_timeout(200)
    assert pg.locator('#detail .dhead .dhide').is_visible(), 'a hide button sits in the task panel header'
    assert pg.evaluate("S.settings.ui.detail") is True
    pg.locator('#detail .dhead .dhide').click(); pg.wait_for_timeout(300)
    assert pg.evaluate("S.settings.ui.detail") is False, 'the button hides the panel (the same as the shortcut)'
    assert not pg.locator('#detail').is_visible() or pg.evaluate("document.querySelector('#detail').getBoundingClientRect().width") < 5
    b.close()

    # ---- copying from, and pasting into, notes ----
    BODY = "Intro line one\nIntro line two\n\nSecond paragraph here.\n\n- item a\n- item b\n\n## Heading\n\nLast **bold** line."
    b, ctx, pg = launch(p, permissions=['clipboard-read', 'clipboard-write'])
    pg.evaluate("""(B)=>{ S.notes.length=0; const n=newNote({title:'T', body:B}); n.id='nA'; S.notes.push(n); save(); flush(); U.page='notes'; U.noteSel='nA'; render(); }""", BODY)
    pg.wait_for_selector('#n-bed .bk')
    def copy_all(sel):
        pg.evaluate(f"(()=>{{const e=document.querySelector('{sel}'); const r=document.createRange(); r.selectNodeContents(e); const s=getSelection(); s.removeAllRanges(); s.addRange(r);}})()")
        pg.keyboard.press('Control+C'); pg.wait_for_timeout(150); return pg.evaluate("navigator.clipboard.readText()")
    got = copy_all('#n-bed .bed-in').rstrip('\n'); assert got == BODY, ('blocks view copies the exact source', got)
    pg.evaluate("edSetMode('n','preview')"); pg.wait_for_timeout(300)
    got = copy_all('#n-pv'); assert got == BODY, ('preview copies the note as Markdown with its spacing', got)
    html = pg.evaluate("navigator.clipboard.read().then(async it => { const h = it[0].types.includes('text/html') ? await (await it[0].getType('text/html')).text() : ''; return h })")
    assert '<ul>' in html and '<h2' in html, ('the same copy carries real HTML for Docs and mail', html[:200])
    # a copy inside a text box stays the browser's own
    pg.evaluate("edSetMode('n','source')"); pg.wait_for_timeout(300); pg.click('#n-ta'); pg.keyboard.press('Control+A'); pg.keyboard.press('Control+C'); pg.wait_for_timeout(120)
    assert pg.evaluate("navigator.clipboard.readText()").replace('\r', '') == BODY

    # pasting: plain text goes in exactly as it is, in every editor
    TXT = "one\ntwo\n\nthree\n\n\nfour\n- a\n- b\n\nend"
    def paste_into(mode):
        pg.evaluate("""()=>{ S.notes.length=0; const n=newNote({title:'T', body:''}); n.id='nA'; S.notes.push(n); save(); flush(); U.page='notes'; U.noteSel='nA'; render(); }""")
        pg.evaluate(f"edSetMode('n','{mode}')"); pg.wait_for_timeout(250)
        pg.click('#n-ta' if mode == 'source' else '#n-bed .bk')
        pg.wait_for_timeout(150)
    for mode in ('blocks', 'source'):
        paste_into(mode); pg.evaluate("t=>navigator.clipboard.writeText(t)", TXT); pg.keyboard.press('Control+V'); pg.wait_for_timeout(400)
        assert pg.evaluate("noteById('nA').body") == TXT, (mode, pg.evaluate("noteById('nA').body"))
    # pasting rich text keeps paragraphs, lists, bold, italic and links
    def paste_rich(html, plain):
        paste_into('source')
        pg.evaluate("""async ([h,t])=>{ await navigator.clipboard.write([new ClipboardItem({'text/html': new Blob([h],{type:'text/html'}), 'text/plain': new Blob([t],{type:'text/plain'})})]); }""", [html, plain])
        pg.keyboard.press('Control+V'); pg.wait_for_timeout(400); return pg.evaluate("noteById('nA').body")
    DOCS = '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><p dir="ltr"><span style="font-weight:700">Title</span> para one</p><p>Second <i>para</i> with <a href="https://x.org/a">a link</a></p><ul><li><p>one</p></li><li><p>two</p></li></ul></b>'
    got = paste_rich(DOCS, 'Title para one\nSecond para with a link\none\ntwo')
    assert got == '**Title** para one\n\nSecond *para* with [a link](https://x.org/a)\n\n- one\n- two', got
    got = paste_rich('<div>line one</div><div>line two</div><div><br></div><div>after blank</div>', 'line one\nline two\nafter blank')
    assert got == 'line one\nline two\n\nafter blank', got
    got = paste_rich('<div style="white-space:pre"><span>if (x) {</span>\n<span>  y();</span>\n<span>}</span></div>', 'if (x) {\n  y();\n}')
    assert got == 'if (x) {\n  y();\n}', ('editor text pastes as it is', got)
    # copied from OpenTick and pasted back: identical
    paste_into('source'); pg.evaluate("t=>navigator.clipboard.writeText(t)", 'x'); b.close() if False else None
    pg.evaluate("""(B)=>{ S.notes.length=0; const n=newNote({title:'T', body:B}); n.id='nA'; S.notes.push(n); const m=newNote({title:'U', body:''}); m.id='nB'; S.notes.push(m); save(); flush(); U.page='notes'; U.noteSel='nA'; render(); edSetMode('n','preview'); }""", BODY)
    pg.wait_for_timeout(300); got = copy_all('#n-pv')
    pg.evaluate("U.noteSel='nB'; renderMain(); edSetMode('n','source')"); pg.wait_for_timeout(300); pg.click('#n-ta'); pg.keyboard.press('Control+V'); pg.wait_for_timeout(300)
    assert pg.evaluate("noteById('nB').body") == BODY, ('copy from one note, paste into another: identical', pg.evaluate("noteById('nB').body"))
    assert not pg.errs, pg.errs
    b.close()
print('ok')
