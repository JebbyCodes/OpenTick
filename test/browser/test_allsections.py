"""0.10.2: packs and every section, in a real browser, on a desktop and a phone-sized screen.
A pack's button that changes or deletes something asks first (and says what it will do), Cancel changes nothing, Change does and offers Undo, Undo puts it back, and a wide permission
is flagged, never pre-ticked and asks again when allowed. The permission list lets the person narrow "any of my records" to "only the ones it made". Every dialog fits the screen."""
import json
from lib import *

PACK = {'opentick': 'pack', 'format': 5, 'id': 'planner', 'name': 'Planner', 'version': '1.0.0',
  'permissions': {'sections': [
    {'id': 'classes', 'reason': 'Show, add, move and remove your classes', 'capabilities': [{'id': 'search_records', 'scope': {'fields': ['title']}}, {'id': 'view_record_summary', 'scope': {'fields': ['title', 'room']}}, {'id': 'list_records'}, {'id': 'create_record'},
       {'id': 'update_specific_fields', 'scope': {'records': 'all', 'fields': ['room']}}, {'id': 'delete_records', 'scope': {'records': 'all'}}]},
    {'id': 'lessons', 'capabilities': [{'id': 'list_records'}, {'id': 'view_record_summary', 'scope': {'fields': ['title', 'day', 'start', 'end', 'room']}}]}]},
  'sections': [{'key': 'notes', 'name': 'Class notes', 'fields': [{'key': 'topic', 'name': 'Topic', 'type': 'text'}], 'entries': [{'key': 'n1', 'title': 'Week 1', 'vals': {'topic': 'Room 7'}}],
    'actions': [{'id': 'mk', 'name': 'Add class', 'op': 'create_record', 'target': 'classes', 'map': {'title': '{title}', 'room': 'A1'}},
                {'id': 'room', 'name': 'Move class', 'op': 'edit_record', 'target': 'classes', 'map': {'room': '{topic}'}},
                {'id': 'rm', 'name': 'Remove class', 'op': 'delete_record', 'target': 'classes'}],
    'related': [{'target': 'lessons', 'show': 'all', 'limit': 5, 'fields': ['title', 'day', 'start', 'end', 'room'], 'title': 'Your timetable'}]}]}

def fits(pg, sel='#modal .mbox'):
    r = pg.evaluate("(s)=>{const b=document.querySelector(s); if(!b) return null; const w=document.documentElement.clientWidth; return {sw:b.scrollWidth, cw:b.clientWidth, pw:w, r:b.getBoundingClientRect().right}}", sel)
    assert r and r['sw'] <= r['cw'] + 1 and r['r'] <= r['pw'] + 1, ('the dialog fits the screen', r)

def run(mobile):
    with sync_playwright() as p:
        b, ctx, pg = launch(p, mobile=mobile, w=390 if mobile else 1280, h=780 if mobile else 850)
        tap = (lambda s: pg.tap(s)) if mobile else (lambda s: pg.click(s))
        pg.evaluate("window.__x = []; openExternal = u => { window.__x.push(u); }")
        pg.evaluate("""(pk) => {
          S.school.push({ id: 'per1', k: 'period', start: '08:00', end: '08:45', brk: false, label: 'P1' }, { id: 'sub1', k: 'subject', name: 'Maths', short: '', room: 'B2', teacherId: '', color: '#4772fa', icon: '' }, { id: 'sub2', k: 'subject', name: 'Physics', short: '', room: 'P1', teacherId: '', color: '#12a9c7', icon: '' },
            { id: 'les1', k: 'lesson', day: 3, periodId: 'per1', subjectId: 'sub1', room: 'B2', teacherId: '', week: 0 });
          const r = packParse(JSON.stringify(pk)); packInstall(r.pack, { kind: 'file' }); flush(); }""", PACK)
        room = lambda i: pg.evaluate(f"S.school.find(r => r.id === '{i}') && S.school.find(r => r.id === '{i}').room")
        has = lambda i: pg.evaluate(f"S.school.some(r => r.id === '{i}')")
        # ---- nothing is allowed yet: the permission list shows the wide ones as wide, un-ticked ----
        pg.evaluate("pkpManager('planner', () => {})"); pg.wait_for_selector('#modal .pkp-r'); txt = pg.inner_text('#modal'); fits(pg)
        assert 'Not allowed' in txt or 'Off' in txt or 'Allow' in txt, txt
        pg.evaluate("closeModal()")
        # ---- a button is refused while its permission is off, and says so (no change) ----
        ent = lambda: pg.evaluate("(() => { const s = S.csections.find(s => s.packId === 'planner'); xsEditEntry(s, S.centries.find(e => e.sid === s.id)); return 1; })()")
        ent(); pg.wait_for_selector('[data-pkpa=room]'); tap('[data-pkpa=room]'); pg.wait_for_timeout(300)
        assert room('sub1') == 'B2', 'refused: nothing changed'; pg.keyboard.press('Escape'); pg.wait_for_timeout(150); pg.evaluate("closeModal()")
        # ---- the person allows it, the wide one through its own confirmation ----
        pg.evaluate("""['classes.search_records','classes.view_record_summary','classes.list_records','classes.create_record','lessons.list_records','lessons.view_record_summary'].forEach(k => pkpGrant('planner', k, k === 'classes.search_records' ? { fields: ['title'] } : k === 'classes.view_record_summary' ? { fields: ['title', 'room'] } : k === 'lessons.view_record_summary' ? { fields: ['title', 'day', 'start', 'end', 'room'] } : {}, '1.0.0')); flush()""")
        pg.evaluate("pkpManager('planner', () => {})"); pg.wait_for_selector('#modal .pkp-r');
        assert pg.locator('#modal [data-m=pkpallow]').count() >= 2, 'the two wide permissions are still waiting to be allowed'
        wide = pg.locator('#modal .pkp-r', has_text='Wide'); assert wide.count() >= 1, ('flagged as wide', txt)
        wide.first.locator('[data-m=pkpallow]').click() if not mobile else wide.first.locator('[data-m=pkpallow]').tap(); pg.wait_for_selector('#modal [data-m=ok]'); ctext = pg.inner_text('#modal'); fits(pg)
        assert 'wide permission' in ctext and 'only act when you press' in ctext, ctext
        pg.click('#modal [data-m=no]') if not mobile else pg.tap('#modal [data-m=no]'); pg.wait_for_timeout(200)
        assert not pg.evaluate("pkCan('planner', 'classes', 'update_specific_fields', { recordId: 'sub1', fields: ['room'] }).ok") and not pg.evaluate("pkCan('planner', 'classes', 'delete_records', { recordId: 'sub1' }).ok"), 'declining the confirmation granted nothing'
        pg.evaluate("closeModal()")
        pg.evaluate("pkpGrant('planner', 'classes.update_specific_fields', { records: 'all', fields: ['room'] }, '1.0.0'); pkpGrant('planner', 'classes.delete_records', { records: 'all' }, '1.0.0'); flush()")
        # ---- the panel shows the whole timetable, cut to what was allowed ----
        ent(); pg.wait_for_selector('#pkp-rel'); rel = pg.inner_text('#pkp-rel'); assert 'Your timetable' in rel and 'Maths' in rel and 'start: 08:00' in rel, rel; fits(pg)
        # ---- edit: pick, see what will happen, say no -> nothing; pick again, say yes -> changed, with Undo ----
        tap('[data-pkpa=room]'); pg.wait_for_selector('#pkp-q'); fits(pg); pg.fill('#pkp-q', 'phy'); pg.wait_for_selector('.pkp-pick'); tap('.pkp-pick'); pg.wait_for_selector('#modal [data-m=ok]')
        msg = pg.inner_text('#modal'); assert 'Change “Physics” in Classes?' in msg and 'usual room: Room 7' in msg, msg; fits(pg)
        tap('#modal [data-m=no]'); pg.wait_for_timeout(400); assert room('sub2') == 'P1', 'said no: not changed'
        pg.wait_for_selector('[data-pkpa=room]'); tap('[data-pkpa=room]'); pg.wait_for_selector('#pkp-q'); pg.fill('#pkp-q', 'phy'); pg.wait_for_selector('.pkp-pick'); tap('.pkp-pick'); pg.wait_for_selector('#modal [data-m=ok]'); tap('#modal [data-m=ok]'); pg.wait_for_timeout(500)
        assert room('sub2') == 'Room 7', 'said yes: changed'
        toast = pg.inner_text('.toast, #toast') if pg.locator('.toast, #toast').count() else ''; assert 'Changed' in toast and 'Undo' in toast, toast
        pg.click('.toast button, #toast button') if not mobile else pg.tap('.toast button, #toast button'); pg.wait_for_timeout(400); assert room('sub2') == 'P1', 'Undo put it back'
        # Undo does not overwrite newer work: change, then edit it yourself, then Undo
        pg.wait_for_selector('[data-pkpa=room]') if pg.locator('[data-pkpa=room]').count() else (pg.evaluate("closeModal()"), ent(), pg.wait_for_selector('[data-pkpa=room]'))
        tap('[data-pkpa=room]'); pg.wait_for_selector('#pkp-q'); pg.fill('#pkp-q', 'phy'); pg.wait_for_selector('.pkp-pick'); tap('.pkp-pick'); pg.wait_for_selector('#modal [data-m=ok]'); tap('#modal [data-m=ok]'); pg.wait_for_timeout(500)
        pg.evaluate("S.school.find(r => r.id === 'sub2').room = 'Lab 3'"); (pg.click('.toast button, #toast button') if not mobile else pg.tap('.toast button, #toast button')); pg.wait_for_timeout(400)
        assert room('sub2') == 'Lab 3', 'what you changed afterwards is left alone'
        # ---- delete: shows which one, asks, can be undone ----
        pg.evaluate("closeModal()"); ent(); pg.wait_for_selector('[data-pkpa=rm]'); tap('[data-pkpa=rm]'); pg.wait_for_selector('#pkp-q'); pg.fill('#pkp-q', 'phy'); pg.wait_for_selector('.pkp-pick'); tap('.pkp-pick'); pg.wait_for_selector('#modal [data-m=ok]')
        msg = pg.inner_text('#modal'); assert 'Delete “Physics” from Classes?' in msg and 'undo it straight afterwards' in msg, msg; fits(pg); assert has('sub2'), 'not deleted until you say so'
        tap('#modal [data-m=ok]'); pg.wait_for_timeout(500); assert not has('sub2'), 'deleted'
        toast = pg.inner_text('.toast, #toast'); assert 'Deleted' in toast and 'Undo' in toast, toast; (pg.click('.toast button, #toast button') if not mobile else pg.tap('.toast button, #toast button')); pg.wait_for_timeout(400); assert has('sub2') and room('sub2') == 'Lab 3', 'Undo brought it back as it was'
        # ---- create needs no confirmation (it only adds) ----
        pg.evaluate("closeModal()"); ent(); pg.wait_for_selector('[data-pkpa=mk]'); tap('[data-pkpa=mk]'); pg.wait_for_timeout(500)
        assert pg.evaluate("S.school.some(r => r.k === 'subject' && r.name === 'Week 1' && r.room === 'A1')"), 'created'
        # ---- narrowing in the permission list: "any" -> "only the ones it made" takes effect at once ----
        pg.evaluate("closeModal()"); pg.evaluate("pkpManager('planner', () => {})"); pg.wait_for_selector('#modal select[data-pkr]'); fits(pg)
        assert 'ANY of my records' in pg.inner_html('#modal'), 'the wide option is there for a pack that asked for it'
        assert pg.evaluate("pkCan('planner', 'classes', 'update_specific_fields', { recordId: 'sub1', fields: ['room'] }).ok"), 'allowed for any record before narrowing'
        pg.select_option('#modal select[data-pkr]', 'pack-created'); pg.wait_for_timeout(300)
        assert not pg.evaluate("pkCan('planner', 'classes', 'update_specific_fields', { recordId: 'sub1', fields: ['room'] }).ok"), 'narrowed to the ones it made: your own class is refused at once'
        assert pg.evaluate("pkCan('planner', 'classes', 'update_specific_fields', { recordId: 'sub1', fields: ['room'] }).why").startswith('This permission only covers records this pack made')
        pg.select_option('#modal select[data-pkr]', 'all'); pg.wait_for_selector('#modal [data-m=ok]'); assert 'wider' in pg.inner_text('#modal'); fits(pg)
        tap('#modal [data-m=no]'); pg.wait_for_timeout(300); assert not pg.evaluate("pkCan('planner', 'classes', 'update_specific_fields', { recordId: 'sub1', fields: ['room'] }).ok"), 'widening needs a yes: said no, stays narrow'
        pg.evaluate("closeModal()")
        b.close()

run(False); print('all-sections browser test passed on desktop'); run(True); print('all-sections browser test passed on a phone-sized screen')
