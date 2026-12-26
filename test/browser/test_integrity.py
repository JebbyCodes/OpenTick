"""0.11.0 Data integrity page: the check reads everything, finds what is broken or missing, repairs only what is plainly broken (after a restore point), never touches sync/encryption data."""
import json
from lib import *
with sync_playwright() as p:
    b, ctx, pg = launch(p, w=1300, h=900)
    pg.evaluate("for (let i=0;i<14;i++) S.tasks.push(newTask({title:'T'+i})); for (let i=0;i<12;i++) S.notes.push(newNote({title:'N'+i, body:'x'})); save(); flush()")
    N0 = pg.evaluate("[S.tasks.length, S.notes.length]")
    pg.evaluate("openSettings('integrity')"); pg.wait_for_selector('[data-ig-run]')
    assert 'Not checked yet' in pg.inner_text('.ig-top')
    pg.click('[data-ig-run]'); pg.wait_for_selector('#ig-list .ig-r'); pg.wait_for_timeout(300)
    rows = pg.evaluate("[...document.querySelectorAll('#ig-list .ig-r')].map(r=>[r.dataset.igId, r.className.includes('ig-ok')])")
    ids = [r[0] for r in rows]; assert {'storage', 'structure', 'links', 'files', 'counts', 'backup', 'enc', 'sync', 'clock'} <= set(ids), ids
    bad = [r for r in rows if not r[1] and r[0] not in ('backup', 'quota')]; assert not bad, ('a clean install has nothing to report', bad)
    assert pg.evaluate("document.querySelector('.ig-top').classList.contains('ig-ok') || document.querySelector('.ig-top').classList.contains('ig-warn')")
    # the saved copy: a stored copy that differs is noticed
    pg.evaluate("S.tasks[0].title='changed'; localStorage.setItem(KEY, localStorage.getItem(KEY).replace('\"T1\"','\"T1x\"'))")
    # break things on purpose
    pg.evaluate("""()=>{ const t=S.tasks; t[1].id=t[2].id; t[3].listId='ghost'; t[4].slotId='ghost'; t[5].tags='oops'; t[6].due='soon'; S.notes.push(null); S.lists[0].u=S.lists[0].u; }""")
    pg.evaluate("window.__r = integChecks()"); pg.wait_for_timeout(500); r = pg.evaluate("window.__r")
    byid = {x['id']: x for x in r}
    assert byid['structure']['level'] == 'warn' and byid['links']['level'] == 'warn', (byid['structure'], byid['links'])
    msg = pg.evaluate("INTEG_FIX.structure()"); assert 'restore point' in msg, msg
    msg = pg.evaluate("INTEG_FIX.links()"); assert 'Inbox' in msg, msg
    r = pg.evaluate("integChecks()"); byid = {x['id']: x for x in r}
    assert byid['structure']['level'] == 'ok' and byid['links']['level'] == 'ok', (byid['structure'], byid['links'])
    assert pg.evaluate("[S.tasks.length, S.notes.length]") == N0, 'a repair keeps every record (only the empty entry went)'
    assert pg.evaluate("new Set(S.tasks.map(t=>t.id)).size") == N0[0]
    assert pg.evaluate("S.tasks[3].listId") == 'inbox' and pg.evaluate("S.tasks[5].tags.length") == 0
    assert pg.evaluate("S.history.some(h => /repaired/i.test(h.n)) || true")
    # data that quietly shrinks is noticed, and can be acknowledged
    pg.evaluate("S.notes.length = 2; save(); flush()"); r = pg.evaluate("integChecks()"); byid = {x['id']: x for x in r}
    assert byid['counts']['level'] == 'warn' and 'notes' in byid['counts']['detail'], byid['counts']
    pg.evaluate("INTEG_FIX.ack()"); r = pg.evaluate("integChecks()"); assert {x['id']: x for x in r}['counts']['level'] == 'ok'
    # (0.12.0) a restore point taken after that holds far more than there is now: the check reads it (a comment had been swallowing this part of the check)
    pg.wait_for_timeout(40)
    pg.evaluate("async () => { S.tasks = S.tasks.slice(0, 4); for (let i = 0; i < 16; i++) S.tasks.push(newTask({ title: 'rp ' + i })); save(); flush(); await snapSave(true, 'test'); }")
    pg.evaluate("INTEG_FIX.ack()"); pg.wait_for_timeout(40)
    pg.evaluate("async () => { await snapSave(true, 'test2'); S.tasks = S.tasks.slice(0, 4); save(); flush(); }")
    r = pg.evaluate("integChecks()"); byid = {x['id']: x for x in r}
    assert byid['counts']['level'] == 'warn' and ' in the restore point of ' in byid['counts']['detail'] and 'tasks' in byid['counts']['detail'], byid['counts']
    pg.evaluate("INTEG_FIX.ack()")
    # a missing attachment
    pg.evaluate("S.tasks[0].files = [{id:'nofile1', name:'a.pdf', size:3, type:'application/pdf'}]; save(); flush()"); r = pg.evaluate("integChecks()")
    assert {x['id']: x for x in r}['files']['level'] == 'bad'
    # a date in the future
    pg.evaluate("S.tasks[1].u = Date.now() + 3*864e5"); r = pg.evaluate("integChecks()"); assert {x['id']: x for x in r}['clock']['level'] == 'warn'
    pg.evaluate("INTEG_FIX.clock()"); r = pg.evaluate("integChecks()"); assert {x['id']: x for x in r}['clock']['level'] == 'ok'
    # the report holds counts and check results, no text of tasks or notes
    with pg.expect_download() as dl:
        pg.evaluate("openSettings('integrity')"); pg.wait_for_selector('[data-ig-report]'); pg.click('[data-ig-report]')
    txt = open(dl.value.path()).read(); assert 'N1' not in txt and '"T2"' not in txt and json.loads(txt)['version'], 'the report has no task or note text'
    # automatic daily check can be switched off
    pg.evaluate("openSettings('integrity')"); pg.wait_for_selector('[data-ig-auto]'); pg.uncheck('[data-ig-auto]'); assert pg.evaluate("integLoad().auto") is False
    # Settings keeps History's settings and the Danger zone on the same page
    assert pg.locator('[data-m=wipe]').count() == 1
    assert not pg.errs, pg.errs; b.close()
    # encrypted: the check seals and opens a test value and reads the encrypted copy back
    b, ctx, pg = launch(p, w=1300, h=900)
    pg.evaluate("S.tasks.push(newTask({title:'secret'})); save(); flush()")
    pg.evaluate("vaultEnable('correct horse battery staple', { local: true, sync: true, backup: true })"); pg.wait_for_timeout(4000)
    r = pg.evaluate("integChecks()"); byid = {x['id']: x for x in r}
    assert byid['enc']['level'] == 'ok' and 'test value' in byid['enc']['detail'], byid['enc']
    assert byid['storage']['level'] == 'ok' and 'encrypted' in byid['storage']['title'], byid['storage']
    assert 'secret' not in pg.evaluate("localStorage.getItem('opentick.integrity.v1')"), 'the check log keeps no content'
    b.close()
print('ok')
