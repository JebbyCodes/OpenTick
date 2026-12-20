"""0.11.0 time format: one setting (Settings → General → Time format) for the whole app, including the time boxes of every form, whatever the browser's own language says."""
from lib import *

with sync_playwright() as p:
    for loc, h24 in (('en-US', False), ('en-GB', False), ('en-US', True), ('en-GB', True)):
        b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 1400, 'height': 800}, locale=loc); pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.goto('file://' + DIST); pg.wait_for_selector('#main')
        pg.evaluate(f"S.settings.clock.h24 = {'true' if h24 else 'false'}; save()")
        pg.evaluate("const t=newTask({title:'Timed', due: todayStr(), time:'15:30'}); S.tasks.push(t); U.page='tasks'; U.sel=t.id; render()")
        pg.wait_for_selector('#detail input[data-f=time]'); pg.wait_for_timeout(250)
        shown = pg.input_value('#detail input[data-f=time]'); want = '15:30' if h24 else '3:30 PM'
        assert shown == want, (loc, h24, 'the box is written the way Settings says', shown)
        assert pg.evaluate("document.querySelector('#detail input[data-f=time]').value") == '15:30', 'the value other code reads is always HH:MM'
        box = pg.locator('#detail input[data-f=time]')
        # typing: many ways to say a time
        for typed, hm in (('9am', '09:00'), ('9:45 pm', '21:45'), ('1530', '15:30'), ('0730', '07:30'), ('12am', '00:00'), ('12pm', '12:00'), ('18', '18:00')):
            box.fill(typed); box.press('Enter'); pg.wait_for_timeout(80)
            got = pg.evaluate("getT(U.sel).time"); assert got == hm, (loc, h24, typed, got)
            sh = pg.input_value('#detail input[data-f=time]'); assert (sh == hm) if h24 else sh.endswith(('AM', 'PM')), (typed, sh)
        box.fill('nonsense'); box.press('Enter'); pg.wait_for_timeout(80)
        assert pg.evaluate("getT(U.sel).time") == '18:00', 'a mistyped time changes nothing'
        assert pg.input_value('#detail input[data-f=time]') == ('18:00' if h24 else '6:00 PM'), 'and the box shows the time again'
        box.fill(''); box.press('Enter'); pg.wait_for_timeout(80); assert not pg.evaluate("getT(U.sel).time"), 'empty clears the time'
        box.fill('7:05'); box.press('Tab'); pg.wait_for_timeout(80); assert pg.evaluate("getT(U.sel).time") in ('07:05', '19:05'), 'blur commits too'
        box.focus(); pg.evaluate("getT(U.sel).time='10:00'; renderDetail()"); pg.wait_for_timeout(150)
        pg.locator('#detail input[data-f=time]').focus(); pg.keyboard.press('ArrowUp'); pg.wait_for_timeout(80); assert pg.evaluate("getT(U.sel).time") == '10:05', 'arrow up: five minutes'
        # the setting changed live: boxes and times rewritten
        pg.evaluate("timeFmtSet(%s)" % ('false' if h24 else 'true')); pg.wait_for_timeout(300)
        now = pg.input_value('#detail input[data-f=time]'); assert now == ('10:05 AM' if h24 else '10:05'), (loc, 'repainted', now)
        # history uses it as well
        pg.evaluate("histNote && histNote('a', 'Hello'); U.page='history'; render()"); pg.wait_for_timeout(250)
        t = pg.evaluate("document.querySelector('.hrow time') && document.querySelector('.hrow time').textContent")
        if t: assert (':' in t) and (('AM' in t or 'PM' in t) == h24), (loc, h24, 'history time follows the setting', t)
        assert not errs, errs; b.close()
print('ok')
