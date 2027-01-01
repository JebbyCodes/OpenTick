"""Pasting rich text into a note turns its HTML into Markdown. The HTML comes from whatever page it was copied from, so reading it must run nothing and
load nothing. Two locks: clipScrub() rebuilds the markup from an allow list first, and DOMParser then makes a document that has no window."""
from playwright.sync_api import sync_playwright
from lib import launch

HOSTILE = ('<h1>Title</h1><p><b>bold</b> and <a href="javascript:window.__ran=1">a link</a></p>'
           '<script>window.__ran=2</script><script src="http://paste.invalid/s.js"></script>'
           '<img src="http://paste.invalid/p.png" onerror="window.__ran=3"><img src="data:," onerror="window.__ran=4">'
           '<svg onload="window.__ran=5"><script>window.__ran=6</script></svg><iframe src="http://paste.invalid/f.html"></iframe>'
           '<video><source src="http://paste.invalid/v.mp4" onerror="window.__ran=7"></video><link rel="stylesheet" href="http://paste.invalid/a.css">'
           '<style>@import "http://paste.invalid/b.css";</style><meta http-equiv="refresh" content="0;url=http://paste.invalid/r">'
           '<body onload="window.__ran=8">')

with sync_playwright() as p:
    b, ctx, pg = launch(p)
    asked = []; pg.on('request', lambda r: asked.append(r.url) if 'paste.invalid' in r.url else None)
    pg.route('**/paste.invalid/**', lambda route: route.abort())
    url = pg.url
    value = pg.evaluate("""html => {
        const ta = document.createElement('textarea'); ta.setAttribute('data-md', ''); document.body.appendChild(ta); ta.focus();
        const dt = new DataTransfer(); dt.setData('text/html', html); dt.setData('text/plain', 'Title bold and a link');
        ta.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
        return ta.value;
    }""", HOSTILE)
    assert '# Title' in value and '**bold**' in value, 'the paste was converted to Markdown: ' + repr(value)
    # anything that was going to run or load on its own has had its turn once a picture queued afterwards has failed to load
    pg.evaluate("new Promise(done => { const i = new Image(); i.onerror = () => setTimeout(done, 50); i.src = 'data:,'; })")
    assert pg.evaluate('window.__ran === undefined'), ('pasted HTML ran code', pg.evaluate('window.__ran'))
    assert not asked, ('pasted HTML asked the network for something', asked)
    assert pg.url == url, 'the page did not navigate'
    # and what the browser gets to parse holds nothing that could run or load, even if it were put into a live page
    left = pg.evaluate("""html => [...new DOMParser().parseFromString(clipScrub(html), 'text/html').querySelectorAll('*')].flatMap(e =>
        [/^(script|iframe|svg|video|source|link|style|meta|object|embed)$/.test(e.localName) ? e.localName : '', ...[...e.attributes].map(a => a.name).filter(n => n.startsWith('on'))]).filter(Boolean)""", HOSTILE)
    assert left == [], ('the clean-up left something behind', left)
    assert not pg.errs, pg.errs
    b.close()
print('paste safety browser test passed')
