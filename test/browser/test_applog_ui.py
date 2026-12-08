"""The diagnostic log in a real browser (0.10.1): the Settings panel, changing the detail, an uncaught error ending up in the log, Export log saving a real .log file,
what the file must not hold, Clear log, and that the choice survives a restart. (The desktop file sink needs the Tauri shell, which cannot run here: the browser
fallback is what is tested.)"""
import re, time
from playwright.sync_api import sync_playwright
from lib import launch

def panel(pg):
    pg.evaluate("openSettings('about')"); pg.wait_for_selector('#lgp', state='attached')  # the log is under Help & about
    pg.evaluate("document.querySelector('#lgp').scrollIntoView()"); pg.wait_for_selector('#lgp', state='visible')
    return pg.locator('#lgp')

with sync_playwright() as p:
    b, ctx, pg = launch(p, w=1280, h=900, accept_downloads=True)
    # ---- the panel: quiet by default, plain words ----
    P = panel(pg)
    assert pg.locator('#lg-lv').input_value() == 'error', 'the default is Errors only'
    txt = P.inner_text(); assert 'never contains the text of your notes' in txt.replace('\n', ' ') or 'never' in txt, txt[:300]
    assert 'Export log' in txt and 'Clear log' in txt and 'Show log file' not in txt, 'the folder button exists only in the desktop app'
    opts = pg.locator('#lg-lv option').all_inner_texts(); assert len(opts) == 6, opts
    assert pg.locator('#lg-mb').input_value() == '2'

    # ---- detail: Info, and an uncaught error with the person's words in it ----
    pg.select_option('#lg-lv', 'info'); pg.wait_for_timeout(100)
    assert pg.evaluate("lgCfg().level") == 'info' and 'info' in (pg.evaluate("localStorage.getItem('opentick.log.v1')") or '')
    assert pg.locator('#lg-desc').inner_text().strip(), 'the choice is explained in words'
    pg.evaluate("logI('app', 'a visible event', { n: 3 })")
    pg.evaluate("setTimeout(() => { throw new Error('crash while saving \"Secret diary title\" for jane.doe@example.com') }, 0)"); pg.wait_for_timeout(250)
    pg.evaluate("(() => { Promise.reject(new Error('rejected with token=abcdefghijklmnop12345')); return 1; })()"); pg.wait_for_timeout(250)
    pg.errs.clear()  # (those two errors were thrown on purpose)

    # ---- Export log: a real file ----
    with pg.expect_download() as d: pg.click('[data-m="lg-export"]')
    dl = d.value; assert re.fullmatch(r'opentick-\d{4}-\d{2}-\d{2}\.log', dl.suggested_filename), dl.suggested_filename
    body = open(dl.path(), encoding='utf-8').read()
    assert body.startswith('OpenTick diagnostic log'), body[:80]
    assert re.search(r'^\d{4}-\d{2}-\d{2}T[\d:.]+Z INFO  \[app\] a visible event \{"n":3\}$', body, re.M), body
    assert re.search(r'ERROR \[app\] uncaught error', body) and 'crash while saving' in body, 'the error is in the log'
    assert 'unhandled promise rejection' in body
    for bad in ['Secret diary title', 'jane.doe', 'abcdefghijklmnop12345']: assert bad not in body, f'{bad!r} must not be in the exported file'
    assert 'no passphrases' in body, 'the file says what it does not hold'

    # ---- Clear log ----
    pg.click('[data-m="lg-clear"]'); pg.wait_for_timeout(300)
    btn = pg.locator('button', has_text=re.compile(r'^Clear$')); btn.last.click(); pg.wait_for_timeout(300)
    P = panel(pg)  # (the confirmation replaced the Settings window: open it again)
    with pg.expect_download() as d2: pg.click('[data-m="lg-export"]')
    after = open(d2.value.path(), encoding='utf-8').read(); assert 'crash while saving' not in after and 'a visible event' not in after, 'the log was cleared'

    # ---- the choice survives a restart; the limit is a real choice ----
    pg.select_option('#lg-mb', '5'); pg.wait_for_timeout(100)
    pg.reload(); pg.wait_for_selector('#main'); P = panel(pg)
    assert pg.locator('#lg-lv').input_value() == 'info' and pg.locator('#lg-mb').input_value() == '5', 'the level and size were kept'
    # Off really is off
    pg.select_option('#lg-lv', 'off'); pg.evaluate("logE('app', 'should not be written')"); pg.wait_for_timeout(200)
    with pg.expect_download() as d3: pg.click('[data-m="lg-export"]')
    assert 'should not be written' not in open(d3.value.path(), encoding='utf-8').read(), 'Off writes nothing'
    assert not pg.errs, pg.errs
    b.close()
print('diagnostic log UI test passed')
