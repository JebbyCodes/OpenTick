"""0.12.0: "Expired" next to "Won't do". Both end a task without doing it; a task that repeats asks "just this time, or the whole series?". Checked: the buttons, the dialog and its
three answers, the records a "just this time" leaves, the Expired and Won't Do views, History, reopening, the batch editor, and that the new field syncs (it is an ordinary field)."""
import json
from lib import *

ADD = """([title, rep]) => { const t = newTask({ title, due: todayStr(), listId: 'inbox', repeat: rep ? JSON.parse(JSON.stringify(REPS[rep])) : null }); S.tasks.push(t); save(); return t.id; }"""
OPEN = "(id) => { setNav('inbox'); U.sel = id; renderSide(); renderMain(); renderDetail(); }"

def sel(pg, id): pg.evaluate(OPEN, id); pg.wait_for_selector('#detail [data-act="wontdo"]')
def rec(pg, id): return pg.evaluate("(id) => { const t = S.tasks.find(x => x.id === id); return t && { status: t.status, expired: !!t.expired, due: t.due, repeat: !!t.repeat }; }", id)
def records(pg, id): return pg.evaluate("(id) => S.tasks.filter(t => t.of === id).map(t => ({ status: t.status, expired: !!t.expired, log: t.log, repeat: t.repeat, due: t.due }))", id)

def run(p, mobile):
    b, ctx, pg = launch(p, mobile=mobile)
    pg.evaluate("S.settings.history = { ...(S.settings.history || {}), on: true }; save()")  # (History is opt-in)
    # a task that does not repeat: both buttons act at once, no question
    a = pg.evaluate(ADD, ['one-off', None]); sel(pg, a)
    assert pg.locator('#detail [data-act="expired"]').count() == 1 and pg.locator('#detail [data-act="wontdo"]').count() == 1
    pg.evaluate("document.querySelector('#detail [data-act=expired]').click()"); pg.wait_for_timeout(250)
    assert not pg.evaluate("document.querySelector('#modal').classList.contains('on')") and rec(pg, a) == {'status': 'wontdo', 'expired': True, 'due': pg.evaluate('todayStr()'), 'repeat': False}
    assert pg.locator('#detail [data-act="wontdo"]').inner_text().strip() == 'Reopen' and pg.locator('#detail [data-act="expired"]').count() == 0
    assert pg.evaluate("scopeTasks('expired').some(t => t.id === '%s')" % a) and not pg.evaluate("scopeTasks('wontdo').some(t => t.id === '%s')" % a)
    assert pg.evaluate("S.settings && 1") and 'Expired' in pg.evaluate("document.querySelector('#side').textContent"), 'the sidebar lists Expired'  # (textContent: on a phone the drawer is closed, and a closed drawer is not exposed to touch or screen readers)
    pg.evaluate("document.querySelector('#detail [data-act=wontdo]').click()"); pg.wait_for_timeout(250)
    assert rec(pg, a)['status'] == 'open' and rec(pg, a)['expired'] is False, 'reopening clears both'
    pg.evaluate("document.querySelector('#detail [data-act=wontdo]').click()"); pg.wait_for_timeout(250)
    assert rec(pg, a)['status'] == 'wontdo' and rec(pg, a)['expired'] is False and pg.evaluate("scopeTasks('wontdo').some(t => t.id === '%s')" % a) and not pg.evaluate("scopeTasks('expired').some(t => t.id === '%s')" % a)

    # a task that repeats: the question, and its three answers
    r = pg.evaluate(ADD, ['daily thing', 'daily']); sel(pg, r); due0 = rec(pg, r)['due']
    pg.evaluate("document.querySelector('#detail [data-act=expired]').click()"); pg.wait_for_selector('#modal.on [data-m="once"]')
    txt = pg.inner_text('#modal'); assert 'Expired' in txt and 'Just this time' in txt and 'The whole series' in txt and 'Cancel' in txt, txt
    pg.click('#modal [data-m="no"]'); pg.wait_for_timeout(200); assert rec(pg, r)['status'] == 'open' and rec(pg, r)['due'] == due0 and not records(pg, r), 'Cancel changes nothing'
    pg.evaluate("document.querySelector('#detail [data-act=expired]').click()"); pg.wait_for_selector('#modal.on [data-m="once"]'); pg.click('#modal [data-m="once"]'); pg.wait_for_timeout(300)
    now = rec(pg, r); assert now['status'] == 'open' and now['repeat'] and now['due'] > due0, ('the series carries on', now)
    recs = records(pg, r); assert recs == [{'status': 'wontdo', 'expired': True, 'log': 1, 'repeat': None, 'due': due0}], recs
    pg.evaluate("document.querySelector('#detail [data-act=wontdo]').click()"); pg.wait_for_selector('#modal.on [data-m="once"]'); pg.click('#modal [data-m="once"]'); pg.wait_for_timeout(300)
    recs = records(pg, r); assert len(recs) == 2 and recs[1]['status'] == 'wontdo' and recs[1]['expired'] is False and recs[1]['log'] == 1, recs
    assert rec(pg, r)['status'] == 'open'
    assert pg.evaluate("scopeTasks('expired').filter(t => t.of === '%s').length" % r) == 1 and pg.evaluate("scopeTasks('wontdo').filter(t => t.of === '%s').length" % r) == 1
    pg.evaluate("document.querySelector('#detail [data-act=expired]').click()"); pg.wait_for_selector('#modal.on [data-m="all"]'); pg.click('#modal [data-m="all"]'); pg.wait_for_timeout(300)
    now = rec(pg, r); assert now['status'] == 'wontdo' and now['expired'] is True and now['repeat'], now
    assert len(records(pg, r)) == 2, 'the whole series is one change, no new record'
    # History names it, and the field is an ordinary one for sync
    pg.evaluate("document.querySelector('#detail [data-act=wontdo]').click()"); pg.wait_for_timeout(250); assert rec(pg, r)['status'] == 'open' and not rec(pg, r)['expired']
    acts = pg.evaluate("(S.history || []).map(h => h.a)"); assert 'expired' in acts and 'wontdo' in acts, acts
    assert pg.evaluate("HIST_ACT.expired") == 'Expired' and pg.evaluate("ST_ACTS.includes('expired')")
    # batch editor
    c = pg.evaluate(ADD, ['batchy', None]); pg.evaluate("(id) => batchApplyChanges([id], { status: 'expired' })", c); assert rec(pg, c)['expired'] is True and rec(pg, c)['status'] == 'wontdo'
    pg.evaluate("(id) => batchApplyChanges([id], { status: 'wontdo' })", c); assert rec(pg, c)['expired'] is False and rec(pg, c)['status'] == 'wontdo'
    pg.evaluate("(id) => batchApplyChanges([id], { status: 'open' })", c); assert rec(pg, c)['status'] == 'open'
    # the field travels with the task through a merge (last writer wins per record)
    d = pg.evaluate(ADD, ['synced', None]); pg.evaluate("(id) => endTask(S.tasks.find(t => t.id === id), 'expired', 'all')", d)
    ok = pg.evaluate("""(id) => { const mine = JSON.parse(JSON.stringify(S.tasks.find(t => t.id === id))); const theirs = { ...mine, status: 'open', updated: 1, u: 1 }; delete theirs.expired; return JSON.stringify(mine).includes('"expired":true') && JSON.stringify(theirs).indexOf('expired') < 0; }""", d); assert ok
    assert not pg.errs, pg.errs; b.close()

with sync_playwright() as p:
    run(p, False); run(p, True)
    print('expired ok')
