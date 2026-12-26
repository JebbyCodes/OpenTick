"""0.12.0 tactile feedback. Before: 6-14 ms pulses on navigator.vibrate only (too faint to feel, nothing at all on iPhone/iPad). Now: the app's own haptics when the shell has them
(Android and iOS apps), web vibration otherwise with pulses a motor can render, a strength setting, a fall-back when the shell refuses, and an honest message when the device cannot."""
import json
from lib import *

ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36'
IOS_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148'
VIB = "window.__vib = []; Object.defineProperty(navigator, 'vibrate', { value: p => { window.__vib.push(p); return true; }, configurable: true });"
NOVIB = "Object.defineProperty(navigator, 'vibrate', { value: undefined, configurable: true });"
def shell(fail=False): return "window.__calls = []; window.__TAURI__ = { core: { invoke: async (c, a) => { if (c.startsWith('plugin:haptics')) window.__calls.push([c, a]); %s return null; } } };" % ("if (c.startsWith('plugin:haptics')) throw new Error('no plugin');" if fail else "")

def setup(p, ua=None, init=''):
    kw = {'user_agent': ua} if ua else {}
    b, ctx, pg = launch(p, mobile=True, init=init, **kw); pg.evaluate("S.settings.a11y.tactile = true; S.settings.sound.on = false"); return b, pg

with sync_playwright() as p:
    # ---- the web: off does nothing; on, pulses scale with strength and are long enough to feel
    b, pg = setup(p, ANDROID_UA, VIB)
    pg.evaluate("S.settings.a11y.tactile = false; tactile('done'); sfx('done')"); assert pg.evaluate('window.__vib') == [], 'off means off'
    pg.evaluate("S.settings.a11y.tactile = true; S.settings.a11y.tacLevel = 'medium'; tactile('tap', true)"); assert pg.evaluate('window.__vib')[-1] == [15], pg.evaluate('window.__vib')
    pg.evaluate("tactile('done', true)"); assert pg.evaluate('window.__vib')[-1] == [32, 55, 20]
    pg.evaluate("S.settings.a11y.tacLevel = 'strong'; tactile('done', true)"); st = pg.evaluate('window.__vib')[-1]; assert st[0] > 55 and st[1] == 55 and st[2] > 35, st
    pg.evaluate("S.settings.a11y.tacLevel = 'light'; tactile('tap', true)"); assert 10 <= pg.evaluate('window.__vib')[-1][0] <= 12
    assert all(min(x for i, x in enumerate(v) if i % 2 == 0) >= 10 for v in pg.evaluate('window.__vib')), 'no pulse under 10 ms (what 0.11 sent could not be felt)'
    pg.evaluate("S.settings.a11y.tacLevel = 'medium'; window.__vib.length = 0; sfx('trash')"); assert pg.evaluate('window.__vib')[0] == [45], 'the cue is felt through the sound setting being off'
    # a press under a finger: one light tap
    pg.wait_for_timeout(80); pg.evaluate("window.__vib.length = 0"); pg.dispatch_event('#tabbar button, .fab', 'pointerdown', {'pointerType': 'touch', 'isPrimary': True}); assert pg.evaluate('window.__vib') == [[15]], pg.evaluate('window.__vib')
    # picking something up with a long press always buzzes (it is a signal, not decoration), and the setting off does not silence it
    pg.evaluate("S.settings.a11y.tactile = false; window.__vib.length = 0; buzz(18)"); assert pg.evaluate('window.__vib') == [20], pg.evaluate('window.__vib')
    assert not pg.errs, pg.errs; b.close()

    # ---- the Android app: the shell's haptics, with the right feel for each kind and strength
    b, pg = setup(p, ANDROID_UA, VIB + shell()); assert pg.evaluate('tactileNative()') is True
    for kind, strength, want in [('tap', 'medium', ['impact_feedback', {'style': 'light'}]), ('tap', 'light', ['selection_feedback', {}]), ('tap', 'strong', ['impact_feedback', {'style': 'medium'}]),
                                 ('done', 'medium', ['notification_feedback', {'type': 'success'}]), ('error', 'strong', ['notification_feedback', {'type': 'error'}]),
                                 ('trash', 'medium', ['impact_feedback', {'style': 'heavy'}]), ('trash', 'strong', ['impact_feedback', {'style': 'rigid'}]), ('trash', 'light', ['impact_feedback', {'style': 'medium'}]),
                                 ('add', 'light', ['impact_feedback', {'style': 'soft'}])]:
        pg.evaluate("([k, l]) => { S.settings.a11y.tacLevel = l; window.__calls.length = 0; tactile(k, true); }", [kind, strength]); pg.wait_for_timeout(30)
        got = pg.evaluate('window.__calls'); assert got == [['plugin:haptics|' + want[0], want[1]]], (kind, strength, got)
    assert pg.evaluate('window.__vib') == [], 'with the shell present the web vibration is not used as well'
    pg.evaluate("window.__calls.length = 0; buzz(30)"); assert pg.evaluate('window.__calls') == [['plugin:haptics|vibrate', {'duration': 30}]]
    assert 'Haptics: the app’s own haptics' in pg.evaluate("async () => diagText(await diagCollect({}))")
    assert not pg.errs, pg.errs; b.close()
    # a shell that refuses (an older one without the plugin): the web vibration takes over, and stays
    b, pg = setup(p, ANDROID_UA, VIB + shell(True)); pg.evaluate("S.settings.a11y.tacLevel = 'medium'; tactile('done', true)"); pg.wait_for_timeout(200)
    assert pg.evaluate('window.__vib') == [[32, 55, 20]] and pg.evaluate('tactileNative()') is False, pg.evaluate('window.__vib')
    pg.evaluate("tactile('tap', true)"); assert pg.evaluate('window.__vib')[-1] == [15]; b.close()

    # ---- iPhone: no web vibration exists; the app's haptics are the only way, and a browser says so
    b, pg = setup(p, IOS_UA, NOVIB + shell()); assert pg.evaluate('isIosApp()') is True and pg.evaluate('tactileCan()') is True and pg.evaluate("runsAs()") == 'iOS app'
    pg.evaluate("S.settings.a11y.tacLevel = 'medium'; tactile('done', true)"); pg.wait_for_timeout(30); assert pg.evaluate('window.__calls') == [['plugin:haptics|notification_feedback', {'type': 'success'}]]; b.close()
    b, pg = setup(p, IOS_UA, NOVIB); assert pg.evaluate('tactileCan()') is False and pg.evaluate("tactile('done', true)") is False
    pg.evaluate("S.settings.a11y.tactile = false"); pg.evaluate("document.querySelector('#tabbar button, .burger').click()")
    pg.evaluate("openSettings('access')"); pg.wait_for_timeout(300)
    assert pg.locator('[data-pref="a11y.tacLevel"], #modal select').count() >= 1
    pg.evaluate("S.settings.a11y.tactile = true; prefApplied('a11y.tactile')"); pg.wait_for_timeout(200); assert 'cannot vibrate' in pg.inner_text('#toast'), pg.inner_text('#toast')
    assert not pg.errs, pg.errs; b.close()
    print('tactile ok')
