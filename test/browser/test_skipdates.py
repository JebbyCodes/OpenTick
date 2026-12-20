"""Skipping dates of a repeating task, through the real screens.
The reported bug: skip the date a repeating task is due on and the task view still says that date; skip two dates in a row and the due date
must land on the first one that is not skipped. Also: the one-click "Skip" button, Undo, the right-click menu, and a phone width."""
from lib import *

FIX = """(() => { const t = newTask({ title: 'Team call', due: todayStr(), time: '10:00', repeat: { unit: 'week', every: 1 } }); S.tasks.push(t); U.sel = t.id; render(); return [t.id, t.due]; })()"""
PLUS = "(n) => ymd(addDays(pYmd(getT(U.sel).due), n))"
DUE = "() => document.querySelector('#detail [data-f=due]').value"
bad = []
with sync_playwright() as p:
    for w, h, mob in ((1280, 900, False), (390, 780, True)):
        b, ctx, pg = launch(p, mobile=mob, w=w, h=h); tid, d0 = pg.evaluate(FIX); pg.evaluate("(id) => { setNav('all'); U.sel = id; render(); }", tid); pg.wait_for_timeout(250)
        d7, d14, d21 = (pg.evaluate("(n) => ymd(addDays(pYmd('%s'), n))" % d0, n) for n in (7, 14, 21))
        def due(): return pg.evaluate(DUE)
        tag = f'{w}px'
        if due() != d0: bad.append(f'{tag}: the task view shows {due()}, expected {d0}')
        btn = pg.locator('#detail [data-act=excskip]')
        if btn.count() != 1 or 'Skip' not in btn.inner_text(): bad.append(f'{tag}: no "Skip" button in the task view')
        # the dialog: skip the date it is due on (the reported case)
        pg.click('#detail [data-act=excadd]'); pg.wait_for_selector('#ex-d')
        if pg.evaluate("document.querySelector('#ex-d').value") != d0: bad.append(f'{tag}: the dialog does not offer the date the task is due on first')
        pg.check('#ex-skip'); shot(pg, f'skip-dialog-{w}.png'); pg.click('#modal [data-m=ok]'); pg.wait_for_timeout(250)
        if due() != d7: bad.append(f'{tag}: after skipping {d0} the task view shows {due()}, expected {d7}')
        # and the next date too: now the one it is due on is d7
        pg.click('#detail [data-act=excadd]'); pg.wait_for_selector('#ex-d')
        if pg.evaluate("document.querySelector('#ex-d').value") != d7: bad.append(f'{tag}: second dialog does not start at {d7}')
        pg.check('#ex-skip'); pg.click('#modal [data-m=ok]'); pg.wait_for_timeout(250)
        if due() != d14: bad.append(f'{tag}: after skipping {d0} and {d7} the task view shows {due()}, expected {d14}')
        chips = pg.locator('#detail .remchip.exc.skip').count()
        if chips != 2: bad.append(f'{tag}: expected 2 skipped dates listed under Changes, found {chips}')
        # take the first skip back: the task is due on that date again (the dates in between are still skipped)
        pg.click(f'#detail .remchip.exc.skip[data-d="{d0}"]'); pg.wait_for_selector('#modal [data-m=del]'); pg.click('#modal [data-m=del]'); pg.wait_for_timeout(250)
        if due() != d0: bad.append(f'{tag}: removing the skip of {d0} left the task due {due()}, expected {d0}')
        pg.evaluate("() => occSkip(getT(U.sel))"); pg.wait_for_timeout(200)
        if due() != d14: bad.append(f'{tag}: skipping {d0} again gave {due()}, expected {d14}')
        # the row in the list shows the new date, not the skipped one
        lab = pg.evaluate("() => { const t = getT(U.sel); return [dueLabel(t), document.querySelector('#main').innerText.includes(dueLabel(t))]; }")
        if not lab[1]: bad.append(f'{tag}: the task list does not show the new due date {lab[0]}')
        # skipping a later date first, then the current one, jumps over both
        pg.evaluate("() => { const t = getT(U.sel); t.exc = {}; t.due = '%s'; save(); render(); }" % d0); pg.wait_for_timeout(200)
        pg.evaluate("() => occSkip(getT(U.sel), '%s')" % d7); pg.wait_for_timeout(100)
        if due() != d0: bad.append(f'{tag}: skipping a later date moved the due date to {due()}')
        pg.click('#detail [data-act=excskip]'); pg.wait_for_timeout(250)
        if due() != d14: bad.append(f'{tag}: skip later then current: {due()}, expected {d14}')
        # Undo puts the date back
        pg.click('#toast button'); pg.wait_for_timeout(250)
        if due() != d0: bad.append(f'{tag}: Undo left {due()}, expected {d0}')
        # nothing overflows the screen
        wide = pg.evaluate("() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1")
        if wide: bad.append(f'{tag}: the page scrolls sideways')
        shot(pg, f'skip-detail-{w}.png')
        if not mob:  # the right-click menu
            pg.evaluate("() => { const t = getT(U.sel); t.exc = {}; t.due = '%s'; save(); render(); }" % d0); pg.wait_for_timeout(200)
            pg.locator('#main .task').first.click(button='right'); pg.wait_for_timeout(200)
            if not pg.locator('.ctx >> text=Skip this date').count(): bad.append(f'{tag}: no "Skip this date" in the right-click menu')
            else:
                pg.locator('.ctx >> text=Skip this date').first.click(); pg.wait_for_timeout(250)
                if pg.evaluate("() => getT(U.sel).due") != d7: bad.append(f'{tag}: the menu item did not move the date on')
        if pg.errs: bad.append(f'{tag}: page errors: {pg.errs}')
        b.close()
if bad: raise SystemExit('FAIL\n' + '\n'.join(bad))
print('skip date browser tests passed (dialog, two skips in a row, button, Undo, menu, list row, 390px)')
