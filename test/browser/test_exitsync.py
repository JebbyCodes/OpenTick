"""0.11.0: leaving the app never skips or loses a sync.
Tick a task and close the window straight away: the shell asks the page first (event "opentick-quit-asked"), the page shows a "Syncing…" screen, finishes the
sync and only then exits (command bg_quit). Nothing to send: it exits at once with no screen. Offline / too slow / "Stay open" are handled, and in a plain browser
tab the sync starts the moment the page is hidden. The Tauri shell is faked here (window.__TAURI__ records every command and holds the event listener)."""
from lib import *

FAKE_SHELL = """(() => { window.__inv = []; window.__ev = {};
  window.__TAURI__ = { core: { invoke: async (c, a) => { window.__inv.push([c, a || null]); return c === 'bg_take_fired' ? [] : null; } },
    event: { listen: async (n, cb) => { window.__ev[n] = cb; return () => {}; } } }; })()"""

# a sync server that answers after `lat` ms and remembers what was written
PROVIDER = """([lat, hang]) => { window.__srv = { reads: 0, writes: 0, body: null }; const slow = ms => new Promise(r => setTimeout(r, ms));
  PROVIDERS.webdav = { ...PROVIDERS.webdav,
    read: async () => { __srv.reads++; if (hang) await slow(60000); await slow(lat); return __srv.body ? { status: 'ok', text: __srv.body, rev: 'r' + __srv.writes } : { status: 'missing' }; },
    write: async (pc, text) => { __srv.writes++; await slow(lat); __srv.body = text; return { rev: 'r' + __srv.writes }; } };
  Sync.cfg.provider = 'webdav'; Sync.cfg.auto = true; Sync.cfg.webdav.url = 'https://dav.example/'; }"""

def inv(pg): return pg.evaluate("__inv.map(x => x[0])")
def ask(pg, i=4242): pg.evaluate("(i) => __ev['opentick-quit-asked']({ payload: i })", i)
def tick_one(pg):
    pg.evaluate("""(() => { const t = newTask({ title: 'Pay rent', due: todayStr() }); S.tasks.push(t); flush(); U.page = 'tasks'; U.sel = t.id; render(); toggleDone(t); })()""")

with sync_playwright() as p:
    # ---- desktop shell: tick a task, close the window straight away ----
    b, ctx, pg = launch(p, w=1280, h=800, init=FAKE_SHELL)
    pg.evaluate(PROVIDER, [500, False])
    pg.evaluate("exArm()"); pg.wait_for_timeout(100)
    assert ['bg_exit_guard', {'on': True}] in pg.evaluate("__inv"), 'the shell is told to ask before it exits while sync is on'
    tick_one(pg)
    ask(pg)  # the window's close button
    pg.wait_for_selector('#exit-sync:not([hidden])', timeout=3000)
    assert pg.inner_text('#exs-t') == 'Syncing your changes…', pg.inner_text('#exs-t')
    assert pg.evaluate("document.getElementById('exit-sync').getAttribute('role')") == 'alertdialog'
    assert pg.evaluate("document.activeElement && document.activeElement.dataset.exs") == 'stay', 'focus is inside the screen'
    assert ['bg_exit_ack', {'id': 4242}] in pg.evaluate("__inv"), 'the shell is told the page is working on it, so it does not give up after 3 seconds'
    assert 'bg_quit' not in inv(pg), 'it does not exit before the sync has finished'
    pg.wait_for_function("__inv.some(x => x[0] === 'bg_quit')", timeout=8000)
    srv = pg.evaluate("({ w: __srv.writes, body: __srv.body, same: Sync.cfg.fp === fingerprint(snapshot()) })")
    assert srv['w'] >= 1 and srv['same'], f'the change was sent before the app left: {srv}'
    body = (srv['body'] or '').replace(' ', ''); assert 'Payrent' in body and '"status":"done"' in body, 'the finished task is in what was sent'
    assert pg.inner_text('#exs-t') == 'All synced'
    # a second close while it already left does nothing odd
    b.close()

    # ---- nothing to send: no screen at all, it exits straight away ----
    b, ctx, pg = launch(p, w=1280, h=800, init=FAKE_SHELL)
    pg.evaluate(PROVIDER, [50, False])
    pg.evaluate("(async () => { await syncNow(); })()"); pg.wait_for_function("!Sync.busy && Sync.state === 'ok'", timeout=5000)
    pg.evaluate("__inv.length = 0")
    ask(pg, 77)
    pg.wait_for_function("__inv.some(x => x[0] === 'bg_quit')", timeout=3000)
    assert pg.evaluate("(() => { const e = document.getElementById('exit-sync'); return !e || e.hidden })()"), 'nothing was pending, so there is no "Syncing…" screen'
    b.close()

    # ---- offline: it says so, keeps the data, and leaves after a moment; the person can also stay ----
    b, ctx, pg = launch(p, w=1280, h=800, init=FAKE_SHELL)
    pg.evaluate(PROVIDER, [50, False]); tick_one(pg)
    ctx.set_offline(True); pg.evaluate("Object.defineProperty(navigator, 'onLine', { get: () => false, configurable: true })")
    ask(pg, 5)
    pg.wait_for_function("document.getElementById('exs-t') && document.getElementById('exs-t').textContent === 'Closing without syncing'", timeout=4000)
    assert 'offline' in pg.inner_text('#exs-d').lower() and 'saved on this device' in pg.inner_text('#exs-d')
    pg.click('[data-exs=stay]'); pg.wait_for_timeout(250)
    assert pg.evaluate("document.getElementById('exit-sync').hidden") is True and 'bg_exit_cancel' in inv(pg), 'Stay open tells the shell to forget the exit'
    pg.wait_for_timeout(3800); assert 'bg_quit' not in inv(pg), 'and it does not exit afterwards'
    ask(pg, 6); pg.wait_for_function("__inv.some(x => x[0] === 'bg_quit')", timeout=8000)  # asked again: leaves after the short message
    b.close()

    # ---- a server that never answers cannot keep the app open ----
    b, ctx, pg = launch(p, w=1280, h=800, init=FAKE_SHELL)
    pg.evaluate(PROVIDER, [50, True]); tick_one(pg); pg.evaluate("EX_MAX = 900")
    ask(pg, 9); pg.wait_for_selector('#exit-sync:not([hidden])')
    pg.wait_for_function("__inv.some(x => x[0] === 'bg_quit')", timeout=9000)
    assert 'longer than expected' in pg.inner_text('#exs-d'), pg.inner_text('#exs-d')
    pg.keyboard.press('Escape')  # (after it left) harmless
    b.close()

    # ---- Exit now: asks first, because leaving before the sync finishes keeps the latest changes only on this device until the next start ----
    b, ctx, pg = launch(p, w=1280, h=800, init=FAKE_SHELL)
    pg.evaluate(PROVIDER, [1200, False]); tick_one(pg); ask(pg, 11); pg.wait_for_selector('#exit-sync:not([hidden])')
    assert pg.inner_text('[data-exs=quit]') == 'Exit now'
    pg.click('[data-exs=quit]'); pg.wait_for_selector('.exs-ask:not([hidden])', timeout=2000)
    assert 'bg_quit' not in inv(pg), 'pressing Exit now does not leave straight away: it asks first'
    txt = pg.inner_text('.exs-ask').lower()
    assert 'exit before syncing finishes?' in txt and 'not been synced yet' in txt and 'saved on this device' in txt and 'if there are any' in txt, txt
    assert pg.evaluate("document.activeElement.dataset.exs") == 'keep', 'the safe answer has the focus'
    assert pg.evaluate("getComputedStyle(document.getElementById('exs-t')).display") == 'none', 'only the question is on the screen'
    pg.keyboard.press('Escape'); pg.wait_for_selector('.exs-ask', state='hidden', timeout=1000)  # Esc answers "keep syncing", it does not make the app stay open
    assert pg.evaluate("document.getElementById('exit-sync').hidden") is False and pg.inner_text('#exs-t') == 'Syncing your changes…'
    pg.click('[data-exs=quit]'); pg.wait_for_selector('.exs-ask:not([hidden])'); pg.click('[data-exs=keep]'); pg.wait_for_selector('.exs-ask', state='hidden')
    pg.wait_for_function("__inv.some(x => x[0] === 'bg_quit')", timeout=9000)  # (it kept syncing and left when done)
    assert pg.evaluate("__srv.writes >= 1 && Sync.cfg.fp === fingerprint(snapshot())"), 'Keep syncing really did finish the sync before leaving'
    b.close()

    b, ctx, pg = launch(p, w=1280, h=800, init=FAKE_SHELL)
    pg.evaluate(PROVIDER, [30000, False]); tick_one(pg); ask(pg, 12); pg.wait_for_selector('#exit-sync:not([hidden])')
    pg.click('[data-exs=quit]'); pg.wait_for_selector('.exs-ask:not([hidden])'); pg.click('[data-exs=force]')
    pg.wait_for_function("__inv.some(x => x[0] === 'bg_quit')", timeout=3000)
    assert pg.evaluate("Sync.cfg.fp !== fingerprint(snapshot())"), 'Exit anyway leaves at once, with the change still unsynced (it is saved on this device)'
    b.close()

    # while the question is up the sync goes on: if it finishes first, the question is replaced by "All synced" and the app leaves
    b, ctx, pg = launch(p, w=1280, h=800, init=FAKE_SHELL)
    pg.evaluate(PROVIDER, [700, False]); tick_one(pg); ask(pg, 13); pg.wait_for_selector('#exit-sync:not([hidden])')
    pg.click('[data-exs=quit]'); pg.wait_for_selector('.exs-ask:not([hidden])')
    pg.wait_for_function("__inv.some(x => x[0] === 'bg_quit')", timeout=9000)
    assert pg.evaluate("document.getElementById('exs-t').textContent") == 'All synced'
    b.close()

    # nothing left to send (or it has already said it could not sync): Exit now does not ask, there is nothing to warn about
    b, ctx, pg = launch(p, w=1280, h=800, init=FAKE_SHELL)
    pg.evaluate(PROVIDER, [50, False]); tick_one(pg); ctx.set_offline(True); pg.evaluate("Object.defineProperty(navigator, 'onLine', { get: () => false, configurable: true })")
    ask(pg, 14); pg.wait_for_function("document.getElementById('exs-t') && document.getElementById('exs-t').textContent === 'Closing without syncing'", timeout=4000)
    pg.click('[data-exs=quit]'); pg.wait_for_function("__inv.some(x => x[0] === 'bg_quit')", timeout=1500)
    assert pg.evaluate("document.querySelector('.exs-ask').hidden") is True
    b.close()

    # ---- the screen is a proper dialog: Escape stays, Tab stays inside ----
    b, ctx, pg = launch(p, w=1280, h=800, init=FAKE_SHELL)
    pg.evaluate(PROVIDER, [900, False]); tick_one(pg); ask(pg, 3); pg.wait_for_selector('#exit-sync:not([hidden])')
    pg.keyboard.press('Tab'); assert pg.evaluate("document.activeElement.dataset.exs") == 'quit'
    pg.keyboard.press('Tab'); assert pg.evaluate("document.activeElement.dataset.exs") == 'stay'
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    assert pg.evaluate("document.getElementById('exit-sync').hidden") is True and 'bg_quit' not in inv(pg)
    # layout: the card fits a phone-sized window too
    pg.set_viewport_size({'width': 320, 'height': 560}); ask(pg, 4); pg.wait_for_selector('#exit-sync:not([hidden])')
    r = pg.evaluate("(() => { const c = document.querySelector('.exs-card').getBoundingClientRect(); return { l: c.left, r: c.right, vw: innerWidth, t: c.top, bt: c.bottom, vh: innerHeight } })()")
    assert r['l'] >= 0 and r['r'] <= r['vw'] and r['t'] >= 0 and r['bt'] <= r['vh'], r
    shot(pg, 'exit-sync.png')
    b.close()

    # ---- a browser tab (no shell): the sync starts the moment the page is hidden, and a close asks first while something is unsent ----
    b, ctx, pg = launch(p, w=1280, h=800)
    pg.evaluate(PROVIDER, [200, False]); tick_one(pg)
    assert pg.evaluate("exDirty()") is True
    prevented = pg.evaluate("(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented })()")
    assert prevented, 'closing the tab while a change is unsent asks first'
    pg.wait_for_function("__srv.writes >= 1", timeout=6000)  # (the page started sending as it was asked: well before the usual 5 seconds)
    pg.wait_for_function("!Sync.busy && Sync.cfg.fp === fingerprint(snapshot())", timeout=6000)
    prevented = pg.evaluate("(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented })()")
    assert not prevented, 'once everything is sent, closing is not interrupted'
    pg.evaluate("(() => { const t = newTask({ title: 'Second', due: todayStr() }); S.tasks.push(t); flush(); Object.defineProperty(document, 'hidden', { get: () => true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); })()")
    pg.wait_for_function("__srv.writes >= 2", timeout=3000)
    assert not pg.errs, pg.errs
    b.close()
print('exit-sync browser tests passed (syncs before the app exits, nothing-to-send leaves at once, offline / stuck / stay open, a browser tab sends as it is hidden)')
