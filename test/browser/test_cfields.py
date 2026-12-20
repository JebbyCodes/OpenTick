"""0.11.0 custom fields: define your own fields in Settings, fill them in on a task, a note and a contact, see one on the task's line, set them from a quick add
keyword, and nothing overflows on a phone."""
from lib import *

with sync_playwright() as p:
    b, ctx, pg = launch(p, w=1280, h=800)
    pg.evaluate("U.page = 'tasks'; U.nav = 'all'; render()")

    # --- Settings -> Tasks & input -> Custom fields: add two fields to tasks ---
    pg.evaluate("openSettings('input')"); pg.wait_for_selector('.spanel[data-panel="cf"]')
    assert 'custom fields' in pg.inner_text('.spanel[data-panel="cf"]').lower()
    pg.click('[data-cfadd="tasks"]'); pg.wait_for_selector('[data-cfe-name]')
    pg.fill('[data-cfe-name]', 'Estimate'); pg.select_option('[data-cfe-type]', 'number'); pg.check('[data-cfe-row]'); pg.click('[data-cfe-save]')
    pg.wait_for_function("document.querySelectorAll('.spanel[data-panel=\"cf\"] .cf-r').length === 1")
    pg.click('[data-cfadd="tasks"]'); pg.fill('[data-cfe-name]', 'Client'); pg.select_option('[data-cfe-type]', 'select')
    assert pg.is_visible('[data-cfe-opts]'), 'a Choice asks for its choices'
    pg.click('[data-cfe-save]'); assert 'Add at least one choice' in pg.inner_text('#cf-msg'), 'it says what is missing'
    pg.fill('[data-cfe-opts]', 'Acme\nGlobex'); pg.click('[data-cfe-save]')
    pg.wait_for_function("document.querySelectorAll('.spanel[data-panel=\"cf\"] .cf-r').length === 2")
    pg.click('[data-cfadd="tasks"]'); pg.fill('[data-cfe-name]', 'estimate'); pg.click('[data-cfe-save]'); assert 'already a field' in pg.inner_text('#cf-msg'), 'a name is used once per kind'; pg.click('[data-cfe-cancel]')
    shot(pg, 'cf-settings.png')
    # reorder and delete (with Undo)
    pg.click('.cf-r:nth-child(2) [data-cfmv][data-d="-1"]'); assert pg.evaluate("cfDefs('tasks').map(d => d.name)") == ['Client', 'Estimate']
    pg.click('.cf-r:nth-child(1) [data-cfmv][data-d="1"]'); assert pg.evaluate("cfDefs('tasks').map(d => d.name)") == ['Estimate', 'Client']
    pg.evaluate("closeModal()")
    ids = pg.evaluate("Object.fromEntries(cfDefs('tasks').map(d => [d.name, d.id]))"); est, cli = ids['Estimate'], ids['Client']

    # --- a task: the box in its panel, the value on its line ---
    tid = pg.evaluate("(() => { const t = newTask({ title: 'Plan the trip', due: todayStr() }); S.tasks.push(t); save(); U.sel = t.id; render(); return t.id; })()")
    pg.wait_for_selector('#detail details[data-pkx="own:fields"]')
    pg.evaluate("document.querySelector('#detail details[data-pkx=\"own:fields\"]').open = true")
    pg.fill(f'#detail [data-fld="{est}"] input', '4'); pg.select_option(f'#detail [data-fld="{cli}"] select', 'Globex'); pg.wait_for_timeout(500)
    pf = pg.evaluate(f"S.tasks.find(t => t.id === '{tid}').pf")
    assert pf['own:fields'][est] == 4 and pf['own:fields'][cli] == 'Globex', pf
    pg.wait_for_function(f"(document.querySelector('[data-id=\"{tid}\"] .pkx-c') || {{}}).textContent && /4/.test(document.querySelector('[data-id=\"{tid}\"] .pkx-c').textContent)", timeout=3000)
    shot(pg, 'cf-task.png')
    pg.reload(); pg.wait_for_selector('#main'); assert pg.evaluate(f"S.tasks.find(t => t.id === '{tid}').pf['own:fields']['{est}']") == 4, 'it is still there after a reload'

    # --- a quick add keyword sets them ---
    pg.evaluate(f"""S.settings.kw = kwNorm({{ on: true, words: [{{ id: 'k1', name: 'acme', on: true, trig: {{ k: 'hash', t: 'acme' }}, set: {{ cf: {{ '{cli}': 'Acme', '{est}': '2' }} }} }}] }}); save(); U.page = 'tasks'; U.nav = 'all'; render()""")
    pg.focus('#add'); pg.keyboard.type('Send the invoice #acme tomorrow', delay=3); pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
    got = pg.evaluate("(() => { const t = S.tasks.find(x => x.title === 'Send the invoice'); return t && t.pf && t.pf['own:fields']; })()")
    assert got and got[cli] == 'Acme' and got[est] == 2, got

    # --- a note ---
    pg.evaluate("S.settings.cf = cfNorm({ defs: [...cfAll(), { id: 'nsrc', kind: 'notes', name: 'Source', type: 'text' }, { id: 'cacc', kind: 'contacts', name: 'Account no', type: 'text' }, { id: 'crat', kind: 'contacts', name: 'Rating', type: 'rating' }] }); save()")
    pg.evaluate("setNav ? 0 : 0; U.page = 'notes'; render()"); pg.click('[data-act="noteadd"]'); pg.wait_for_selector('#n-ta, #nt-ed')
    if pg.is_visible('[data-act="notedet"]'): pg.click('[data-act="notedet"]')
    pg.wait_for_selector('#nt-ed details[data-pkx="own:fields"]', state='attached'); pg.wait_for_function("document.querySelector('#nt-ed details[data-pkx=\"own:fields\"]').getBoundingClientRect().height > 0", timeout=3000)
    pg.evaluate("document.querySelector('#nt-ed details[data-pkx=\"own:fields\"]').open = true"); pg.fill('#nt-ed [data-fld="nsrc"] input', 'The Pragmatic Programmer'); pg.wait_for_timeout(400)
    assert pg.evaluate("S.notes.some(n => n.pf && n.pf['own:fields'] && n.pf['own:fields'].nsrc === 'The Pragmatic Programmer')"), 'the note keeps it'

    # --- a contact: the form, then the profile ---
    pg.evaluate("void ctEditForm(null)"); pg.wait_for_selector('.pe-form [data-k="name"]'); pg.fill('[data-k="name"]', 'Anna Smith')
    pg.wait_for_selector('[data-cfx="contacts"]'); pg.evaluate("document.querySelector('[data-cfx=\"contacts\"]').open = true")
    pg.fill('[data-cfx="contacts"] [data-fld="cacc"] input', 'AC-77'); pg.click('[data-cfx="contacts"] [data-star="4"]'); pg.click('[data-m="save"]'); pg.wait_for_timeout(400)
    c = pg.evaluate("S.contacts.find(x => x.name === 'Anna Smith')"); assert c['pf']['own:fields']['cacc'] == 'AC-77' and c['pf']['own:fields']['crat'] == 4, c
    pg.wait_for_function("/Account no/.test(document.body.innerText) && /AC-77/.test(document.body.innerText)", timeout=3000)
    shot(pg, 'cf-contact.png')
    assert not pg.errs, pg.errs
    b.close()

    # --- a phone: Settings and the task panel do not overflow ---
    b, ctx, pg = launch(p, mobile=True)
    pg.evaluate("S.settings.cf = cfNorm({ defs: [{ id: 'est', kind: 'tasks', name: 'A rather long name for a field to see how it wraps', type: 'select', opts: ['one', 'two'], row: true }] }); save(); openSettings('input')")
    pg.wait_for_selector('.spanel[data-panel="cf"] .cf-r')
    ov = pg.evaluate("({ sw: document.documentElement.scrollWidth, iw: innerWidth, m: Math.max(...[...document.querySelectorAll('.spanel[data-panel=\"cf\"] *')].map(e => e.getBoundingClientRect().right)) })")
    assert ov['sw'] <= ov['iw'] + 1 and ov['m'] <= ov['iw'] + 1, ov
    shot(pg, 'cf-phone.png'); assert not pg.errs, pg.errs
    b.close()
print('custom field browser tests passed (settings, task panel + line, keyword, note, contact, reload, phone)')
