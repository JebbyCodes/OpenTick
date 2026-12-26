"""0.12.0 diagnostics: one report for About and the Log screen. It is pasted into public GitHub issues, so it is checked here for what it must hold (version, device, OS,
display, features, sync/backup state, counts) and for what it must never hold (record text, e-mail addresses, logins, server paths, the time-zone name, the full user agent)
unless "Show identifiers" is switched on - and even then no credentials. Also: the Android shell's device facts, the log export's header, the logcat mirror, JSON and GitHub forms."""
import json
from lib import *

PKG = json.loads((ROOT / 'package.json').read_text())
SECRETS = ['SECRET-TASK-TITLE', 'zed@example.com', 'hunter2', 'p4ssw0rd', 'jane', 'remote.php', 'TOKEN-abcdef0123456789abcdef01', '/home/jane']
ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36'
SEED = """() => {
  S.tasks.push({ id: 'dg1', title: 'SECRET-TASK-TITLE zed@example.com', status: 'open', list: 'inbox', created: Date.now(), updated: Date.now() });
  S.notes.push({ id: 'dgn', title: 'note with TOKEN-abcdef0123456789abcdef01', body: 'x', updated: Date.now() });
  Sync.cfg.provider = 'webdav'; Sync.cfg.last = Date.now() - 3600000; Sync.state = 'error'; Sync.msg = 'Could not reach https://jane:hunter2@dav.example.org/remote.php/dav/files/jane/OpenTick (401) for zed@example.com';
  Sync.cfg.webdav = { url: 'https://dav.example.org/remote.php/dav/files/jane/OpenTick', folder: 'OpenTick', user: 'jane', pass: 'p4ssw0rd' };
  logE('sync', 'upload failed for /home/jane/opentick/data.json with Bearer TOKEN-abcdef0123456789abcdef01', { who: 'zed@example.com' });
}"""

def report(pg, ids=False):
    return pg.evaluate("async (i) => diagText(await diagCollect({ identifiers: i }))", ids)

def clean(txt, ids):
    for s in SECRETS: assert s not in txt, ('the report holds ' + s, txt)
    assert 'undefined' not in txt and 'NaN' not in txt and '[object' not in txt, txt

with sync_playwright() as p:
    # ---- desktop browser ----
    b, ctx, pg = launch(p, mobile=False); ctx.grant_permissions(['clipboard-read', 'clipboard-write'])
    pg.evaluate(SEED); pg.wait_for_timeout(300)
    t = report(pg); clean(t, False)
    for must in ('OpenTick diagnostics · report format 1', 'Identifiers: hidden', '[OpenTick]', 'Version: ' + PKG['version'], 'Runs as: ', '[System]', 'Operating system: ', 'OS version: ', 'Browser: ', '[Device]', 'Form factor: ',
                 '[Display]', 'Screen: ', 'Interface size: ', '[Language and time]', 'Time zone: UTC', '[Storage]', '[What this device can do]', 'Web Crypto', '[Your data (counts only)]', 'Tasks: ',
                 '[Sync]', 'Sync service type: webdav', 'Last successful sync: 60 min ago', '[Backups]', '[Integrations (connected: yes/no)]', '[Diagnostic log]', 'Problem 1: '):
        assert must in t, (must, t)
    assert 'User agent (full)' not in t and 'Time zone name' not in t and 'dav.example.org' not in t, t
    assert 'Mozilla/5.0' not in t, 'the full user agent stays out unless identifiers are shown'
    # with identifiers: the user agent, the time-zone name and the server host (never the path or the login)
    ti = report(pg, True)
    for must in ('Identifiers: SHOWN', 'User agent (full): Mozilla/5.0', 'Time zone name: ', 'Server host: dav.example.org'): assert must in ti, (must, ti)
    for s in SECRETS: assert s not in ti, ('even with identifiers the report holds ' + s, ti)
    # JSON and GitHub forms are made from the same rows
    j = json.loads(pg.evaluate("async () => diagJson(await diagCollect({}))"))
    assert j['schema'] == 1 and j['identifiers'] is False and j['app']['version'] == PKG['version'] and j['sync']['provider'] == 'webdav' and isinstance(j['data']['tasks'], int), j
    gh = pg.evaluate("async () => diagGithub(await diagCollect({}))"); assert gh.startswith('<details>') and gh.rstrip().endswith('</details>') and '```' in gh
    # ---- About: shown, copied, saved ----
    pg.evaluate("openSettings('about')"); pg.click('[data-m="aboutdlg"]'); pg.wait_for_selector('.about-dlg #diag-pre'); pg.wait_for_function("document.querySelector('#diag-pre').textContent.startsWith('OpenTick diagnostics')")
    shown = pg.inner_text('#diag-pre'); clean(shown, False); assert 'Version: ' + PKG['version'] in shown
    pg.click('[data-m="diag-copy"]'); pg.wait_for_timeout(200); clip = pg.evaluate('navigator.clipboard.readText()'); assert clip.startswith('OpenTick diagnostics') and 'Operating system: ' in clip; clean(clip, False)
    pg.click('[data-m="diag-gh"]'); pg.wait_for_timeout(200); assert pg.evaluate('navigator.clipboard.readText()').startswith('<details>')
    pg.evaluate("window.__saved = []; saveBlob = async (n, bl) => { window.__saved.push([n, await bl.text()]); return true; }; 0")
    pg.click('[data-m="diag-save-json"]'); pg.wait_for_timeout(300); pg.click('[data-m="diag-save-txt"]'); pg.wait_for_timeout(300)
    sv = pg.evaluate('window.__saved'); assert [x[0][-4:] for x in sv] == ['json', '.txt'] and json.loads(sv[0][1])['schema'] == 1 and sv[1][1].startswith('OpenTick diagnostics'), sv
    assert not pg.evaluate("document.querySelector('#diag-w').classList.contains('on')")
    pg.check('#diag-ids'); pg.wait_for_function("document.querySelector('#diag-pre').textContent.includes('User agent (full)')")
    assert pg.evaluate("document.querySelector('#diag-w').classList.contains('on')") and 'Identifiers: SHOWN' in pg.inner_text('#diag-pre'); clean(pg.inner_text('#diag-pre'), True)
    pg.uncheck('#diag-ids'); pg.wait_for_function("!document.querySelector('#diag-pre').textContent.includes('User agent (full)')")
    assert pg.locator('.about-dlg').count() == 1, 'the dialog stays (no confirm window replaces it)'
    # ---- the Log screen: same panel, report at the head of an exported log, no logcat controls in a browser ----
    pg.click('[data-m="ok"]'); pg.evaluate("openSettings('about')"); pg.wait_for_timeout(200)
    assert pg.locator('[data-lg="logcat"]').count() == 0 and pg.locator('[data-m="lg-logcat"]').count() == 0, 'logcat is an Android-app thing'
    pg.evaluate("document.querySelector('#diag-d').scrollIntoView()"); pg.click('#diag-d > summary'); pg.wait_for_function("document.querySelector('#diag-d #diag-pre').textContent.startsWith('OpenTick diagnostics')")
    clean(pg.inner_text('#diag-d #diag-pre'), False)
    pg.evaluate("window.__saved = []; saveBlob = async (n, bl) => { window.__saved.push([n, await bl.text()]); return true; }; 0"); pg.click('[data-m="lg-export"]'); pg.wait_for_timeout(800)
    name, body = pg.evaluate('window.__saved')[0]; assert name.endswith('.log') and body.startswith('OpenTick diagnostic log') and 'OpenTick diagnostics · report format 1' in body and '--- log ---' in body, body[:400]
    assert 'upload failed' in body and 'SECRET-TASK-TITLE' not in body and 'hunter2' not in body and 'zed@example.com' not in body and 'TOKEN-abcdef0123456789abcdef01' not in body and '/home/jane' not in body, body
    assert not pg.errs, pg.errs; b.close()

    # ---- the Android app: the shell's device facts, logcat controls, the mirror ----
    NAT = {'os': 'android', 'arch': 'aarch64', 'cores': 8, 'model': 'Pixel 8', 'manufacturer': 'Google', 'osVersion': '14', 'sdk': 34, 'securityPatch': '2026-10-05', 'abi': 'arm64-v8a', 'buildType': 'user', 'brand': 'google'}
    INIT = """window.__calls = []; window.__TAURI__ = { core: { invoke: async (c, a) => { window.__calls.push([c, a]);
      if (c === 'diag_native') return %s; if (c === 'diag_logcat') return '01-01 10:00:00.000  100  100 I chromium: mail zed@example.com token TOKEN-abcdef0123456789abcdef01\\n01-01 10:00:01.000 100 100 I OpenTick: line 2'; return null; } } };""" % json.dumps(NAT)
    b, ctx, pg = launch(p, mobile=True, user_agent=ANDROID_UA, init=INIT); ctx.grant_permissions(['clipboard-read', 'clipboard-write'])
    pg.evaluate(SEED); t = report(pg); clean(t, False)
    for must in ('Runs as: Android app', 'Android version code: ' + str(int(PKG['version'].split('.')[0]) * 1000000 + int(PKG['version'].split('.')[1]) * 1000 + int(PKG['version'].split('.')[2])), 'OS version: 14 (API 34) [app shell]',
                 'Security patch level: 2026-10-05', 'CPU architecture: arm64-v8a', 'CPU cores: 8', 'Manufacturer: Google', 'Model: Pixel 8', 'Form factor: phone or tablet', 'App shell: device facts: available', 'Log mirrored to Android logcat: off'):
        assert must in t, (must, t)
    pg.evaluate("openSettings('about')"); pg.wait_for_timeout(200)
    assert pg.locator('[data-lg="logcat"]').count() == 1 and pg.locator('[data-m="lg-logcat"]').count() == 1
    pg.evaluate("document.querySelector('[data-lg=logcat]').scrollIntoView()"); pg.check('[data-lg="logcat"]'); assert pg.evaluate('lgCfg().logcat') is True
    pg.evaluate("window.__calls.length = 0; logE('sync', 'mirror me', { x: 1 }); lgFlush()"); pg.wait_for_timeout(500)
    sent = [c for c in pg.evaluate('window.__calls') if c[0] == 'diag_log']; assert sent and any('ERROR [sync] mirror me' in l for c in sent for l in c[1]['lines']), pg.evaluate('window.__calls')
    assert all(not l.startswith('20') for c in sent for l in c[1]['lines']), 'the time stamp is dropped: logcat has its own'
    pg.evaluate("lgSetCfg({ logcat: false }); window.__calls.length = 0; logE('sync', 'not mirrored'); lgFlush()"); pg.wait_for_timeout(400); assert not [c for c in pg.evaluate('window.__calls') if c[0] == 'diag_log']
    pg.evaluate("window.__saved = []; saveBlob = async (n, bl) => { window.__saved.push([n, await bl.text()]); return true; }; 0"); pg.click('[data-m="lg-logcat"]'); pg.wait_for_timeout(500)
    name, body = pg.evaluate('window.__saved')[0]; assert name.startswith('opentick-logcat-') and 'I OpenTick: line 2' in body and 'zed@example.com' not in body and 'TOKEN-abcdef0123456789abcdef01' not in body, body
    assert not pg.errs, pg.errs; b.close()
    print('diagnostics ok')
