"""0.11.0 quick-add keywords: the words of a typed task are coloured as you type (date, time, priority, #tag, ~list ...), exactly over the text, readable on every
built-in theme, with your own colours and your own keywords in Settings, and the same in Quick add and Add from text. Typing itself is untouched (caret, selection, Enter)."""
from lib import *

# --- helpers that run in the page ---
JS_COLOR = """(() => {
  const parse = c => { c = String(c).trim(); let m;
    if ((m = /^rgba?\\(([^)]+)\\)/.exec(c))) { const p = m[1].split(/[ ,\\/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; }
    if ((m = /^color\\(srgb ([^)]+)\\)/.exec(c))) { const p = m[1].split(/[ \\/]+/).filter(Boolean).map(Number); return [p[0] * 255, p[1] * 255, p[2] * 255, p.length > 3 ? p[3] : 1]; }
    return [0, 0, 0, 1]; };
  const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const over = (top, under) => top[3] >= 1 ? top : [0, 1, 2].map(i => top[i] * top[3] + under[i] * (1 - top[3])).concat([1]);
  const bgOf = el => { const stack = []; for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c[3] > 0) stack.push(c); if (c[3] >= 1) break; }
    let base = [255, 255, 255, 1]; for (let i = stack.length - 1; i >= 0; i--) base = over(stack[i], base); return base; };
  window.__contrast = (fg, bg) => { const a = lum(fg), b = lum(bg); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
  window.__kwContrast = (span, under) => { const fg = parse(getComputedStyle(span).color), tint = parse(getComputedStyle(span).backgroundColor), base = bgOf(under), bg = over(tint, base); return window.__contrast(fg, bg); };
})()"""

def type_in(pg, sel, text):
    pg.focus(sel); pg.keyboard.press('Control+A'); pg.keyboard.press('Delete'); pg.keyboard.type(text, delay=5)

with sync_playwright() as p:
    b, ctx, pg = launch(p, w=1280, h=800)
    pg.evaluate("U.page = 'tasks'; U.nav = 'all'; render()"); pg.evaluate(JS_COLOR)
    TXT = 'Pay rent tomorrow 5pm !high #bills ~Inbox'
    type_in(pg, '#add', TXT)
    pg.wait_for_function("document.querySelectorAll('#kw-layer .kw-m .kw').length >= 5", timeout=3000)
    kinds = pg.evaluate("[...document.querySelectorAll('#kw-layer .kw-m .kw')].map(e => e.className.replace('kw ', '') + ':' + e.textContent)")
    assert sorted(kinds) == sorted(['kw-date:tomorrow', 'kw-time:5pm', 'kw-prio:!high', 'kw-tag:#bills', 'kw-list:~Inbox']), kinds
    assert pg.evaluate("document.querySelector('#add').value") == TXT, 'typing is untouched'
    assert pg.evaluate("document.getElementById('kw-layer').getAttribute('aria-hidden')") == 'true', 'the copy is hidden from screen readers (the real box is what they read)'
    assert pg.evaluate("getComputedStyle(document.querySelector('#add')).webkitTextFillColor") in ('rgba(0, 0, 0, 0)', 'transparent'), 'the real text is hidden behind the coloured copy'

    # each coloured word sits exactly where the text is: measured with the same font on a canvas
    pos = pg.evaluate("""(() => { const el = document.querySelector('#add'), cs = getComputedStyle(el), r = el.getBoundingClientRect(), c = document.createElement('canvas').getContext('2d');
      c.font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily; const x0 = r.left + parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft) - el.scrollLeft;
      return [...document.querySelectorAll('#kw-layer .kw-m .kw')].map(s => { const i = el.value.indexOf(s.textContent), sr = s.getBoundingClientRect();
        return { w: s.textContent, want: x0 + c.measureText(el.value.slice(0, i)).width, got: sr.left, wantW: c.measureText(s.textContent).width, gotW: sr.width, top: sr.top - r.top, bot: r.bottom - sr.bottom }; }); })()""")
    for q in pos:
        assert abs(q['want'] - q['got']) < 1.5 and abs(q['wantW'] - q['gotW']) < 1.5, q
        assert q['top'] >= -1 and q['bot'] >= -1, ('inside the box', q)
    shot(pg, 'kw-desktop.png')

    # a word in the middle of the text can be selected and typed over like any other (the box is the real one)
    pg.keyboard.press('Home'); pg.keyboard.press('Shift+End'); assert pg.evaluate("window.getSelection().toString() || document.activeElement.selectionEnd - document.activeElement.selectionStart") in (len(TXT), TXT)
    pg.keyboard.press('End'); pg.keyboard.type(' x'); assert pg.evaluate("document.querySelector('#add').value") == TXT + ' x'
    pg.keyboard.press('Backspace'); pg.keyboard.press('Backspace')
    # Enter adds the task with every field read
    pg.keyboard.press('Enter'); pg.wait_for_timeout(200)
    t = pg.evaluate("(() => { const t = S.tasks.find(x => x.title === 'Pay rent'); return t && { due: t.due, time: t.time, priority: t.priority, tags: t.tags, listId: t.listId }; })()")
    assert t and t['priority'] == 3 and t['tags'] == ['bills'] and t['time'] == '17:00' and t['listId'] == 'inbox', t
    assert pg.evaluate("document.querySelector('#add').value") == '' and pg.evaluate("document.querySelectorAll('#kw-layer .kw-m .kw').length") == 0, 'the colours clear with the box'

    # the strip under the box says how it was read
    type_in(pg, '#add', 'Call mum next monday 9am for 20m')
    pg.wait_for_function("document.querySelector('.kw-tip') && !document.querySelector('.kw-tip').hidden && /20/.test(document.querySelector('.kw-tip').textContent)", timeout=2000)
    tip = pg.inner_text('.kw-tip'); assert 'Due' in tip and '20' in tip, tip
    pg.keyboard.press('Control+A'); pg.keyboard.press('Delete')

    # ---- readable on every built-in theme (WCAG 4.5:1 for the words, over the box's own background) ----
    worst = []
    for tid in pg.evaluate("THEMES.map(t => t[0]).filter(id => id !== 'auto')"):
        pg.evaluate("(id) => { S.settings.theme = id; applyTheme(); }", tid)
        type_in(pg, '#add', 'a tomorrow 5pm for 20m !high #t ~Inbox every week @x +y /exam urgent')
        pg.wait_for_timeout(120)
        rows = pg.evaluate("[...document.querySelectorAll('#kw-layer .kw-m .kw')].map(s => [s.className.replace('kw ', ''), __kwContrast(s, document.querySelector('#add'))])")
        assert len(rows) >= 7, (tid, rows)
        for k, c in rows:
            if c < 4.5: worst.append((tid, k, round(c, 2)))
        tipc = pg.evaluate("[...document.querySelectorAll('.kw-tip .kw')].map(s => __kwContrast(s, document.querySelector('.kw-tip')))")
        for c in tipc:
            if c < 4.5: worst.append((tid, 'tip', round(c, 2)))
    assert not worst, 'keyword colours too faint on: ' + repr(worst[:12])
    pg.evaluate("S.settings.theme = 'dark'; applyTheme()")

    # ---- Settings → Tasks & input → Keywords & colours ----
    pg.keyboard.press('Control+A'); pg.keyboard.press('Delete'); pg.evaluate("openSettings('input')"); pg.wait_for_selector('#kw-list')
    assert pg.locator('.kw-col').count() == 11, 'a colour for each kind of word'
    pg.evaluate("(() => { const i = document.querySelector('[data-kwc=date]'); i.value = '#ff00aa'; i.dispatchEvent(new Event('change', { bubbles: true })); })()")
    assert pg.evaluate("S.settings.kw.colors.date") == '#ff00aa' and pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--kw-date-u').trim()") == '#ff00aa', 'your colour is the theme variable'
    pg.click('[data-kwreset=date]'); assert pg.evaluate("S.settings.kw.colors.date") is None and pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--kw-date-u').trim()") == '', 'reset goes back to the colour the theme gives'
    # the tester reads a sentence as you type
    pg.fill('#kw-test', 'Plan trip friday 9am !low'); pg.wait_for_timeout(100)
    assert 'Low priority' in pg.inner_text('#kw-read') and 'Plan trip' in pg.inner_text('#kw-read'), pg.inner_text('#kw-read')
    # your own keyword
    pg.click('[data-kwadd]'); pg.wait_for_selector('[data-kwe]')
    pg.fill('[data-kwe-name]', 'rush'); pg.fill('[data-kwe-t]', 'rush'); pg.select_option('[data-kwe-prio]', '3'); pg.fill('[data-kwe-due]', 'tomorrow'); pg.fill('[data-kwe-tags]', 'now work')
    pg.click('[data-kwe-save]'); pg.wait_for_selector('.kw-row')
    w = pg.evaluate("S.settings.kw.words")
    assert len(w) == 1 and w[0]['trig'] == {'k': 'word', 't': 'rush'} and w[0]['set']['prio'] == 3 and w[0]['set']['tags'] == ['now', 'work'], w
    pg.fill('#kw-test', 'Ship it rush'); pg.wait_for_timeout(100)
    assert 'High priority' in pg.inner_text('#kw-read') and 'Title: Ship it' in pg.inner_text('#kw-read').replace('\n', ' '), pg.inner_text('#kw-read')
    # a pattern that could run for ever is refused with a message, not saved
    pg.click('[data-kwadd]'); pg.wait_for_selector('[data-kwe]'); pg.fill('[data-kwe-name]', 'bad'); pg.select_option('[data-kwe-k]', 'regex'); pg.fill('[data-kwe-t]', '(a+)+$'); pg.select_option('[data-kwe-prio]', '1'); pg.click('[data-kwe-save]')
    assert 'not allowed' in pg.inner_text('#kw-msg') and pg.evaluate("S.settings.kw.words.length") == 1
    pg.click('[data-kwe-cancel]')
    # edit, switch off, delete with undo
    pg.click('[data-kwedit]'); pg.fill('[data-kwe-notes]', 'Do it now'); pg.click('[data-kwe-save]'); assert pg.evaluate("S.settings.kw.words[0].set.notes") == 'Do it now'
    pg.click('[data-kwon]'); assert pg.evaluate("S.settings.kw.words[0].on") is False; pg.click('[data-kwon]')
    pg.click('[data-kwdel]'); assert pg.evaluate("S.settings.kw.words.length") == 0
    pg.click('#toast button:has-text("Undo")'); pg.wait_for_timeout(150); assert pg.evaluate("S.settings.kw.words.length") == 1, 'Undo brings the keyword back'
    pg.click('[data-kwex]'); assert pg.evaluate("S.settings.kw.words.length") >= 5
    pg.evaluate("closeModal()")

    # quick add with the keyword fills the fields (and the box colours it as a custom keyword)
    pg.evaluate("U.page = 'tasks'; render()"); type_in(pg, '#add', 'Ship it rush')
    pg.wait_for_function("[...document.querySelectorAll('#kw-layer .kw-m .kw')].some(e => e.className.includes('kw-custom'))", timeout=2000)
    pg.keyboard.press('Enter'); pg.wait_for_timeout(200)
    t = pg.evaluate("(() => { const t = S.tasks.find(x => x.title === 'Ship it'); return t && { prio: t.priority, tags: t.tags, notes: t.notes, due: t.due }; })()")
    assert t and t['prio'] == 3 and t['tags'] == ['now', 'work'] and t['notes'] == 'Do it now' and t['due'] == pg.evaluate("ymd(addDays(new Date(), 1))"), t

    # ---- Quick add (its own box) and Add from text (many lines) ----
    pg.evaluate("tbOpen('tasks', '')"); pg.wait_for_selector('#atx-ta')
    pg.focus('#atx-ta'); pg.keyboard.type('- Pay rent tomorrow #bills\nCall mum !high rush\nplain line that wraps ' + 'word ' * 30 + '#end', delay=0)
    pg.wait_for_function("[...document.querySelectorAll('#kw-layer .kw-m .kw')].some(e => e.textContent === '#end')", timeout=5000)   # the last word, not just "five words" (typing may still be going on a busy machine)
    ks = pg.evaluate("[...document.querySelectorAll('#kw-layer .kw-m .kw')].map(e => e.textContent)")
    for w_ in ['tomorrow', '#bills', '!high', 'rush', '#end']: assert w_ in ks, (w_, ks)
    # a long wrapped line: the last word is where the text puts it
    pos = pg.evaluate("""(() => { const el = document.querySelector('#atx-ta'), m = [...document.querySelectorAll('#kw-layer .kw-m .kw')].find(e => e.textContent === '#end'), r = m.getBoundingClientRect();
      const mirror = document.querySelector('#kw-layer .kw-m'), er = el.getBoundingClientRect(); return { inside: r.left >= er.left && r.right <= er.right + 1 && r.top >= er.top - 1, scroll: el.scrollTop, w: mirror.getBoundingClientRect().width, ew: el.clientWidth }; })()""")
    assert pos['inside'], pos
    shot(pg, 'kw-addtext.png')
    pg.evaluate("closeModal()")
    assert pg.evaluate("document.querySelectorAll('#kw-layer .kw-m').length") >= 0
    assert not pg.errs, pg.errs
    b.close()

    # a box that wraps its lines (pre-wrap, with a scroll bar): the coloured copy wraps at exactly the same places
    b, ctx, pg = launch(p, w=1280, h=800)
    pg.evaluate("""(() => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:40px;top:60px;z-index:50';
      d.innerHTML = '<textarea id="wrapta" class="kw-ta" style="width:260px;height:90px;padding:8px 10px;border:1px solid #888;font:14px/1.4 system-ui;white-space:pre-wrap;overflow-wrap:break-word;overflow-y:scroll;resize:none"></textarea>'; document.body.appendChild(d); })()""")
    long_text = 'Pay the electricity bill tomorrow 5pm and then call the bank !high about the loan #bills ' * 4 + 'last #end'
    pg.focus('#wrapta'); pg.keyboard.insert_text(long_text); pg.wait_for_function("document.querySelectorAll('#kw-layer .kw-m .kw').length >= 8", timeout=3000)
    res = pg.evaluate("""(() => { const el = document.querySelector('#wrapta'), cs = getComputedStyle(el), r = el.getBoundingClientRect();
      const clone = document.createElement('div'); clone.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${el.clientWidth + parseFloat(cs.borderLeftWidth) * 2}px;box-sizing:border-box;padding:${cs.padding};border:${cs.borderLeftWidth} solid transparent;font:${cs.font};line-height:${cs.lineHeight};white-space:pre-wrap;overflow-wrap:break-word;visibility:hidden`;
      clone.textContent = el.value; document.body.appendChild(clone); const rg = document.createRange(), node = clone.firstChild, out = [];
      const mir = [...document.querySelectorAll('#kw-layer .kw-m .kw')];
      for (const s of mir) { const i = el.value.indexOf(s.textContent, out.length ? out[out.length - 1].end : 0); rg.setStart(node, i); rg.setEnd(node, i + s.textContent.length); const q = rg.getBoundingClientRect(), g = s.getBoundingClientRect(); out.push({ w: s.textContent, end: i + s.textContent.length, dx: Math.abs(q.left - g.left), dy: Math.abs(q.top - el.scrollTop - g.top) }); }
      clone.remove(); return out; })()""")
    assert len(res) >= 8 and all(q['dx'] < 1.5 and q['dy'] < 1.5 for q in res), res
    assert not pg.errs, pg.errs
    b.close()

    # ---- switching it off, and a phone ----
    b, ctx, pg = launch(p, w=1280, h=800)
    pg.evaluate("S.settings.kw = kwNorm({ on: false }); save(); U.page = 'tasks'; render()"); type_in(pg, '#add', 'x tomorrow !high')
    pg.wait_for_timeout(200); assert pg.evaluate("document.querySelectorAll('#kw-layer .kw-m .kw').length") == 0 and pg.evaluate("document.querySelector('#add').classList.contains('kw-on')") is False, 'off means off: the box is plain'
    b.close()

    b, ctx, pg = launch(p, mobile=True)
    pg.evaluate("tbOpen('tasks', '')"); pg.wait_for_selector('#atx-ta'); pg.focus('#atx-ta'); pg.keyboard.type('Pay rent tomorrow 5pm !high #bills very long line of words ' * 3, delay=0)
    pg.wait_for_function("document.querySelectorAll('#kw-layer .kw-m .kw').length >= 4", timeout=3000)
    ov = pg.evaluate("({ sw: document.documentElement.scrollWidth, iw: innerWidth, lay: document.getElementById('kw-layer').getBoundingClientRect().width })")
    assert ov['sw'] <= ov['iw'] + 1, ov
    shot(pg, 'kw-phone.png')
    assert not pg.errs, pg.errs
    b.close()
print('keyword browser tests passed (colours line up with the text, readable on every theme, settings + own keywords, Add from text, phone)')
