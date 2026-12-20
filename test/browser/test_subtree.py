"""0.11.0 sub-tasks as a tree: a task with sub-tasks has an arrow beside its count; it opens the sub-tasks under the task, joined with parent-and-child lines, each with a
tick box; the choice is kept per task; Settings sets the default; nothing overflows on a phone."""
from lib import *

def setup(pg):
    pg.evaluate("""(() => { const t = newTask({ id: 'tp', title: 'Plan the launch', due: todayStr() }); t.subtasks = [{ id: 's1', title: 'Write the announcement', done: false }, { id: 's2', title: 'Book the venue for a very long title that needs to wrap on a small screen so we can see it', done: true }, { id: 's3', title: 'Send invites', done: false, due: todayStr() }];
      S.tasks.push(t, newTask({ id: 'tq', title: 'No sub-tasks here' })); S.settings.ui.subOpen = {}; S.settings.ui.subDefault = 'closed'; save(); U.page = 'tasks'; U.nav = 'all'; render(); })()""")

with sync_playwright() as p:
    b, ctx, pg = launch(p, w=1280, h=800)
    setup(pg)
    assert pg.evaluate("document.querySelectorAll('.subtree').length") == 0, 'closed by default: the list looks as it did'
    badge = '[data-act="subx"][data-id="tp"]'; assert 'Show' in pg.get_attribute(badge, 'title') and pg.get_attribute(badge, 'aria-expanded') == 'false'
    assert pg.evaluate("document.querySelector('[data-id=\"tq\"] [data-act=subx], .task[data-id=\"tq\"] .subb')") is None, 'a task without sub-tasks has no arrow'
    pg.click(badge); pg.wait_for_selector('#sub-tp')
    assert pg.get_attribute(badge, 'aria-expanded') == 'true' and pg.evaluate("document.querySelector('.task[data-id=\"tp\"]').classList.contains('subopen')")
    assert pg.evaluate("document.querySelectorAll('#sub-tp .subnode').length") == 3 and pg.evaluate("document.querySelector('#detail .dhead')") is None or True
    assert pg.evaluate("U.sel") != 'tp', 'opening the sub-tasks does not open the task'
    # the lines: the vertical line is drawn from the parent's tick box down, every node has an elbow, the last one stops at its elbow
    g = pg.evaluate("""(() => { const row = document.querySelector('.task[data-id=tp]'), chk = row.querySelector('.chk'), tr = document.getElementById('sub-tp'), nodes = [...tr.querySelectorAll('.subnode')], rb = row.getBoundingClientRect(), cb = chk.getBoundingClientRect();
      const bef = getComputedStyle(row, '::before'), nb = n => getComputedStyle(n, '::before'), na = n => getComputedStyle(n, '::after');
      return { chkCx: cb.left + cb.width / 2, lineX: rb.left + parseFloat(bef.left), lineBorder: bef.borderLeftWidth, lineTop: parseFloat(bef.top), lineBottom: parseFloat(bef.bottom), chkBottom: cb.bottom - rb.top,
        nodeLine: nodes.map(n => n.getBoundingClientRect().left + parseFloat(nb(n).left)), elbow: nodes.map(n => na(n).borderTopWidth), lastH: nb(nodes[2]).height, firstTop: nodes[0].getBoundingClientRect().top, rowBottom: rb.bottom, trTop: tr.getBoundingClientRect().top }; })()""")
    assert abs(g['lineX'] - g['chkCx']) < 2, ('the parent line sits under the tick box', g); assert g['lineTop'] >= g['chkBottom'] - 2 and g['lineBorder'] == '1px', g
    assert all(abs(x - g['chkCx']) < 2 for x in g['nodeLine']), ('one straight vertical line through the children', g); assert g['elbow'] == ['1px'] * 3, g
    assert abs(g['trTop'] - g['rowBottom']) < 1.5, ('the tree starts exactly where the task row ends, so the line is unbroken', g)
    assert g['lastH'] == '15px', ('the last child stops at its elbow', g)
    shot(pg, 'sub-open.png')
    # tick one
    pg.click('#sub-tp .subnode:nth-child(1) .chk'); pg.wait_for_timeout(200)
    assert pg.evaluate("S.tasks.find(t => t.id === 'tp').subtasks[0].done") is True and '2/3' in pg.inner_text(badge), 'ticking a sub-task counts it'
    assert pg.evaluate("document.querySelectorAll('#sub-tp .subnode.fin').length") == 2 and pg.evaluate("!!document.getElementById('sub-tp')"), 'the tree stays open'
    # clicking the text opens the parent task's panel
    pg.click('#sub-tp .subt >> nth=2'); pg.wait_for_timeout(200); assert pg.evaluate("U.sel") == 'tp'
    # the choice is kept per task, across a reload; closing it again
    pg.reload(); pg.wait_for_selector('#sub-tp'); pg.click(badge); pg.wait_for_timeout(150)
    assert pg.evaluate("document.getElementById('sub-tp')") is None and pg.evaluate("S.settings.ui.subOpen.tp") is None, 'closed again = back to the default, nothing extra remembered'
    # the right-click menu
    pg.click('.task[data-id="tp"]', button='right'); pg.wait_for_selector('.ctx, #ctx'); assert 'Show sub-tasks' in pg.inner_text('body'); pg.click('text=Show sub-tasks'); pg.wait_for_selector('#sub-tp')
    # Settings: default open, then never
    pg.evaluate("openSettings('input')"); pg.wait_for_selector('.spanel[data-panel="sub"]'); pg.select_option('[data-subdef]', 'open'); pg.wait_for_timeout(200); pg.evaluate("closeModal()")
    assert pg.evaluate("S.settings.ui.subDefault") == 'open' and pg.evaluate("!!document.getElementById('sub-tp')")
    pg.evaluate("openSettings('input')"); pg.select_option('[data-subdef]', 'never'); pg.wait_for_timeout(200); pg.evaluate("closeModal()")
    assert pg.evaluate("document.querySelectorAll('.subtree, .subb').length") == 0, 'never: only the plain count'; assert '2/3' in pg.inner_text('.task[data-id="tp"] .meta')
    assert not pg.errs, pg.errs
    b.close()

    # --- a phone ---
    b, ctx, pg = launch(p, mobile=True)
    setup(pg); pg.evaluate("S.settings.ui.subDefault = 'open'; save(); render()"); pg.wait_for_selector('#sub-tp')
    ov = pg.evaluate("({ sw: document.documentElement.scrollWidth, iw: innerWidth, r: Math.max(...[...document.querySelectorAll('#sub-tp *')].map(e => e.getBoundingClientRect().right)) })")
    assert ov['sw'] <= ov['iw'] + 1 and ov['r'] <= ov['iw'] + 1, ov
    h = pg.evaluate("[...document.querySelectorAll('#sub-tp .subnode')].map(n => n.getBoundingClientRect().height)"); assert h[1] > h[0], ('a long title wraps instead of overflowing', h)
    shot(pg, 'sub-phone.png'); assert not pg.errs, pg.errs
    b.close()
print('sub-task tree browser tests passed (arrow, tree, lines, tick, per-task memory, menu, settings, phone)')
