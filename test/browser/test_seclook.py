"""0.11.0: a section can be renamed and given its own icon and colour (Settings → Appearance → Sidebar & sections); it shows in the sidebar, the phone tab bar and the page heading,
is kept after a reload, travels in the synced preferences and can be put back."""
from lib import *
with sync_playwright() as p:
    b, ctx, pg = launch(p, w=1400, h=900)
    pg.evaluate("openSettings('appearance')"); pg.wait_for_selector('#sbv [data-seclook="tasks"]')
    pg.click('#sbv [data-seclook="tasks"]'); pg.wait_for_selector('#sbv [data-sl-name]')
    pg.fill('#sbv [data-sl-name]', 'To-dos'); pg.press('#sbv [data-sl-name]', 'Tab'); pg.wait_for_timeout(200)
    assert pg.evaluate("S.settings.secLook.tasks.name") == 'To-dos'
    assert pg.evaluate("document.querySelector('#side .pg[data-sec=tasks] small').textContent") == 'To-dos'
    pg.click('#sbv [data-sl-color="#e5484d"]'); pg.wait_for_timeout(150)
    assert pg.evaluate("S.settings.secLook.tasks.color") == '#e5484d'
    assert pg.evaluate("getComputedStyle(document.querySelector('#side .pg[data-sec=tasks] svg')).color") == 'rgb(229, 72, 77)', 'the icon takes the colour'
    pg.click('#sbv [data-sl="tasks"] [data-sl-icon]'); pg.wait_for_selector('.ic-pick button[data-i]'); pg.click('.ic-pick button[data-i="star"]'); pg.wait_for_timeout(500)
    assert pg.evaluate("S.settings.secLook.tasks.icon") == 'star'
    assert pg.evaluate("!!document.querySelector('#modal.open, #modal[open]') || document.querySelector('#sbv [data-sl-name]') !== null"), 'picking an icon brings you back to Settings, not out of it'
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    pg.evaluate("secLookSet('notes', { name: 'Journal' }); U.page='notes'; render()"); pg.wait_for_timeout(200)
    assert pg.evaluate("document.querySelector('header.top h1').textContent.trim()") == 'Journal', 'the page heading carries the name'
    pg.evaluate("secLookSet('notes', { name: '' })")
    assert pg.evaluate("S.settings.secLook.notes") is None
    # a reload keeps it, and it is a synced preference
    pg.evaluate("flush()"); pg.reload(); pg.wait_for_selector('#side .pg[data-sec=tasks]')
    assert pg.evaluate("document.querySelector('#side .pg[data-sec=tasks] small').textContent") == 'To-dos'
    assert pg.evaluate("Object.keys(PREF_SYNC).includes('secLook')")
    # hostile values are cleaned
    pg.evaluate("S.settings.secLook = secLookNorm({ tasks: { name: '<img src=x onerror=alert(1)>'.repeat(5), color: 'red;background:url(x)', icon: 12 }, '../x': { name: 'no' } }); save(); renderSide()")
    assert pg.evaluate("S.settings.secLook.tasks.color") is None and '../x' not in pg.evaluate("Object.keys(S.settings.secLook)")
    assert pg.evaluate("document.querySelector('#side .pages img, #side [onerror]')") is None, 'a name is text, never markup'
    # put back
    pg.evaluate("openSettings('appearance')"); pg.wait_for_selector('#sbv [data-seclook="tasks"]'); pg.click('#sbv [data-seclook="tasks"]'); pg.click('#sbv [data-sl-reset]'); pg.wait_for_timeout(200)
    assert pg.evaluate("S.settings.secLook.tasks") is None and pg.evaluate("document.querySelector('#side .pg[data-sec=tasks] small').textContent") == 'Tasks'
    assert not pg.errs, pg.errs; b.close()
    # the phone tab bar
    b, ctx, pg = launch(p, mobile=True, w=390, h=780)
    pg.evaluate("secLookSet('notes', { name: 'Journal', color: '#34b36b' })"); pg.wait_for_timeout(200)
    assert pg.evaluate("document.querySelector('#tabbar button[data-sec=notes] small').textContent") == 'Journal'
    assert pg.evaluate("document.querySelector('#tabbar button[data-sec=notes]').classList.contains('sc')")
    b.close()
print('ok')
