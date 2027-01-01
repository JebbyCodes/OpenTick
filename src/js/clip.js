/* OpenTick clip: copying out of a note and pasting into one keep its spacing.
   Out: a browser copies rendered text with its own idea of line breaks (a list runs into the heading below it, blank lines vanish, bullets
   are dropped). So a copy made from rendered notes is written as the note's Markdown instead: the exact source for whole blocks of the
   block editor, otherwise the rendered text turned back into Markdown. The same selection also goes out as HTML so Docs, Word or an e-mail
   get proper paragraphs and lists. Pasting between OpenTick notes therefore round-trips exactly.
   In: text pasted from a web page or a word processor arrives as HTML. Its paragraphs, lists, headings, bold, italic and links are turned
   into Markdown (blank line between paragraphs, one line break for a line), but only when that keeps more than the plain text would;
   code, terminals and editors (white-space: pre) always paste as plain text. Plain-text paste is never touched. */
const CLIP_SKIP = /^(script|style|button|svg|noscript|template|head|title|meta|link|select|option|textarea)$/;
const CLIP_HAS = /<(p|div|br|li|h[1-6]|strong|b|em|i|a|blockquote|table|del|s|code|u)[\s>/]/i;
const clipCollapse = t => t.replace(/[ \t\r\n\f]+/g, ' ');

function clipWrap(t, mark) { // keep the spaces outside the marks, and do not mark an empty run
  if (!t || !t.trim()) return t;
  const m = t.match(/^(\s*)([\s\S]*?)(\s*)$/); return m[1] + mark + m[2] + mark + m[3];
}
function clipInline(n, st) {
  if (n.nodeType === 3) { const t = n.nodeValue.replace(/ /g, ' '); return st.pre ? t : clipCollapse(t); }
  if (n.nodeType !== 1) return '';
  const tag = n.tagName.toLowerCase();
  if (CLIP_SKIP.test(tag) || (n.hasAttribute && (n.hasAttribute('data-bk') || n.hasAttribute('hidden')))) return '';
  if (tag === 'br') return '\n';
  if (tag === 'input') return n.type === 'checkbox' ? (n.checked || n.hasAttribute('checked') ? '[x] ' : '[ ] ') : '';
  const sty = n.getAttribute('style') || '', kids = (c = st) => Array.from(n.childNodes).map(k => clipInline(k, c)).join('');
  if (tag === 'img') { const src = n.getAttribute('src') || '', alt = n.getAttribute('alt') || ''; return /^https?:/i.test(src) ? `![${alt}](${src})` : alt; }
  if (tag === 'code' && !st.pre) { const t = kids({ pre: true }).replace(/\s+/g, ' ').trim(); return t ? '`' + t + '`' : ''; }
  let t = kids();
  if (tag === 'a') {
    const href = (n.getAttribute('href') || '').trim(), label = t.replace(/\s+/g, ' ').trim();
    if (/^(https?:|mailto:)/i.test(href) && label && label !== href) t = `[${label}](${href})`;
    return t;
  }
  if (st.pre) return t;
  const bold = /^(strong|b)$/.test(tag) ? !/font-weight:\s*(normal|400)/i.test(sty) : /font-weight:\s*(bold|[6-9]00)/i.test(sty);
  const ital = /^(em|i|cite)$/.test(tag) || /font-style:\s*italic/i.test(sty), strike = /^(del|s|strike)$/.test(tag) || /line-through/i.test(sty);
  if (bold) t = clipWrap(t, '**'); if (ital) t = clipWrap(t, '*'); if (strike) t = clipWrap(t, '~~');
  return t;
}
const CLIP_BLK = /^(p|div|section|article|header|footer|main|aside|nav|figure|figcaption|details|summary|h[1-6]|ul|ol|li|pre|blockquote|table|hr|dl|dt|dd|address|tr)$/;
const CLIP_BLK_SEL = 'p,div,ul,ol,li,h1,h2,h3,h4,h5,h6,pre,blockquote,table,hr';
const clipIsBlk = n => n.nodeType === 1 && CLIP_BLK.test(n.tagName.toLowerCase());
const clipOne = t => t.replace(/\s*\n\s*/g, ' ').replace(/ {2,}/g, ' ').trim();
// a run of inline nodes -> text (leading and trailing spaces dropped, a line break kept)
const clipRun = (nodes, st) => nodes.map(k => clipInline(k, st)).join('').replace(/[ \t]*\n[ \t]*/g, '\n').replace(/^[ \t\n]+|[ \t\n]+$/g, '');

function clipList(n, st, depth) {
  const ordered = n.tagName.toLowerCase() === 'ol'; let k = parseInt(n.getAttribute('start'), 10); if (!(k >= 0)) k = 1;
  const ind = '  '.repeat(depth), out = [];
  for (const li of Array.from(n.children)) {
    if (!li.tagName || li.tagName.toLowerCase() !== 'li') continue;
    const mark = ordered ? (k++) + '. ' : '- ', pad = ind + ' '.repeat(mark.length); let head = [], first = true;
    const flush = () => { const t = clipRun(head, st); head = []; if (!t && !first) return; out.push(...t.split('\n').map((l, i) => (first && i === 0 ? ind + mark : pad) + l)); first = false; };
    for (const c of Array.from(li.childNodes)) {
      const tg = c.nodeType === 1 ? c.tagName.toLowerCase() : '';
      if (tg === 'ul' || tg === 'ol') { if (head.length || first) flush(); out.push(clipList(c, st, depth + 1)); }
      else if (tg === 'p' || tg === 'div') { head.push(...Array.from(c.childNodes)); head.push(document.createTextNode(' ')); }
      else head.push(c);
    }
    if (head.length || first) flush();
  }
  return out.join('\n');
}
function clipTable(n, st) {
  const rows = Array.from(n.querySelectorAll('tr')).map(tr => Array.from(tr.children).filter(c => /^t[dh]$/i.test(c.tagName)).map(c => clipOne(clipRun(Array.from(c.childNodes), st)).replace(/(\\*)\|/g, (m, slashes) => slashes + slashes + '\\|')));
  if (!rows.length) return ''; const w = Math.max(...rows.map(r => r.length)), pad = r => '| ' + Array.from({ length: w }, (_, i) => r[i] || '').join(' | ') + ' |';
  return [pad(rows[0]), '|' + Array(w).fill('---').join('|') + '|', ...rows.slice(1).map(pad)].join('\n');
}
// the children of n as blocks: [{ t: text, line: true when it is only a line of its own (a div) }]
function clipBlocks(n, st, out = []) {
  let run = [];
  const flush = () => { if (!run.length) return; const t = clipRun(run, st); run = []; if (t) out.push({ t, line: false }); };
  for (const c of Array.from(n.childNodes)) {
    if (!clipIsBlk(c)) {
      if (c.nodeType === 1 && !CLIP_SKIP.test(c.tagName.toLowerCase()) && c.querySelector && c.querySelector(CLIP_BLK_SEL)) { flush(); clipBlocks(c, st, out); continue; } // <b> or <span> wrapped around paragraphs (Google Docs does) is just a container
      run.push(c); continue;
    }
    flush(); const tg = c.tagName.toLowerCase();
    if (/^h[1-6]$/.test(tg)) { const t = clipOne(clipRun(Array.from(c.childNodes), st)); if (t) out.push({ t: '#'.repeat(+tg[1]) + ' ' + t, line: false }); }
    else if (tg === 'ul' || tg === 'ol') { const t = clipList(c, st, 0); if (t) out.push({ t, line: false }); }
    else if (tg === 'li') { const t = clipList({ tagName: n.closest && n.closest('ol') ? 'ol' : 'ul', getAttribute: () => null, children: [c] }, st, 0); if (t) out.push({ t, line: true }); }
    else if (tg === 'pre') { const code = c.querySelector('code'), lang = ((code && code.className) || c.getAttribute('data-lang') || '').match(/(?:language-|lang-)?([\w+#-]+)/); const body = (c.textContent || '').replace(/\n+$/, ''); out.push({ t: '```' + (code && /language-/.test(code.className) && lang ? lang[1] : '') + '\n' + body + '\n```', line: false }); }
    else if (tg === 'blockquote') { const inner = clipJoin(clipBlocks(c, st)); if (inner) out.push({ t: inner.split('\n').map(l => (l ? '> ' + l : '>')).join('\n'), line: false }); }
    else if (tg === 'hr') out.push({ t: '---', line: false });
    else if (tg === 'table') { const t = clipTable(c, st); if (t) out.push({ t, line: false }); }
    else if (tg === 'tr') { const t = clipTable({ querySelectorAll: () => [c] }, st); if (t) out.push({ t, line: false }); }
    else { // p, div and the like
      const before = out.length; clipBlocks(c, st, out);
      if (out.length === before + 1 && !out[before].line) { const o = out[before]; if (tg === 'div' && !/\n\n/.test(o.t) && !/^(#{1,6} |[-*+] |\d+\. |> |```|\|)/.test(o.t)) o.line = true; } // a div holding only text is a line, a p is a paragraph
      else if (out.length === before && /^(div|p)$/.test(tg) && !c.textContent.trim()) out.push({ t: '', line: tg === 'div' }); // an empty div / <br> div is a blank line
    }
  }
  flush(); return out;
}
function clipJoin(bs) {
  let s = ''; bs.forEach((b, i) => { if (i) s += bs[i - 1].line && b.line ? '\n' : '\n\n'; s += b.t; });
  return s.replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, '');
}
// rendered nodes (a fragment, an element or a parsed page) -> Markdown
function clipMd(root) { return clipJoin(clipBlocks(root, { pre: false })); }

/* ---------- copy ---------- */
function clipBed(inst, r) { // whole blocks give their exact source, a partly selected block gives what was selected
  const els = Array.from(inst.host.querySelectorAll('.bk[data-b]')).filter(el => r.intersectsNode(el)); if (!els.length) return null;
  const parts = [];
  els.forEach(el => {
    const b = inst.doc.blocks[bedIdx(inst, el.dataset.b)]; if (!b) return;
    const full = el.querySelector('.bk-r'); let src = blkSrc(b), gap = Math.max(1, b.gap || 2);
    if (full) {
      const rb = document.createRange(); rb.selectNodeContents(full);
      if (r.compareBoundaryPoints(Range.START_TO_START, rb) > 0) rb.setStart(r.startContainer, r.startOffset);
      if (r.compareBoundaryPoints(Range.END_TO_END, rb) < 0) rb.setEnd(r.endContainer, r.endOffset);
      const norm = t => t.replace(/\s+/g, ' ').trim();
      if (norm(rb.toString()) !== norm(full.textContent)) { // only a part of the block: the words, not the block's marker
        const d = document.createElement('div'); d.appendChild(rb.cloneContents()); src = clipRun(Array.from(d.childNodes), { pre: false }); gap = 1;
      }
    }
    parts.push({ src, gap });
  });
  if (!parts.length) return null;
  return parts.map((p, i) => p.src + (i < parts.length - 1 ? '\n'.repeat(p.gap) : '')).join('');
}
function clipOnCopy(e) {
  try {
    const cd = e.clipboardData, ae = document.activeElement; if (!cd) return;
    if (ae && /^(TEXTAREA|INPUT)$/.test(ae.tagName || '')) return; // a text box copies its own text exactly
    const sel = window.getSelection && window.getSelection(); if (!sel || sel.isCollapsed || !sel.rangeCount) return;
    const r = sel.getRangeAt(0), a = r.commonAncestorContainer, root = a.nodeType === 1 ? a : a.parentElement; if (!root || !root.closest) return;
    if (!root.closest('.md, .bed, .nt-ed')) return; // only rendered notes: the rest of the app copies as the browser does
    const inst = typeof BE !== 'undefined' && BE.cur && BE.cur.host && BE.cur.host.contains(r.startContainer) && BE.cur.host.contains(r.endContainer) ? BE.cur : null;
    let text = inst ? clipBed(inst, r) : null;
    if (text == null) { const d = document.createElement('div'); d.appendChild(r.cloneContents()); text = clipMd(d); }
    if (!text) return;
    cd.setData('text/plain', text);
    try { cd.setData('text/html', '<div data-ot-md="1">' + md(text) + '</div>'); } catch (err) { /* plain text only */ }
    e.preventDefault();
  } catch (err) { /* the browser's own copy */ }
}

/* ---------- paste ---------- */
/* Pasted HTML is someone else's markup. Before the browser parses it, it is rebuilt from an allow list: known tags under their own names (any other tag becomes a
   meaningless placeholder, so its words stay; names the parser treats specially keep their own), only the few attributes the Markdown needs, addresses only of the web or e-mail, and nothing that runs, styles or embeds. */
const CLIP_TAGS = new Map(('p div br li h1 h2 h3 h4 h5 h6 strong b em i cite a blockquote table thead tbody tfoot tr td th caption colgroup col del s strike code u pre ul ol dl dt dd '
  + 'section article header footer main aside nav figure figcaption details summary hr address span sup sub mark small big input img abbr kbd samp var q ins button noscript template select option label center html body font nobr tt form fieldset legend listing menu dir dialog hgroup search marquee ruby rb rt rp optgroup datalist').split(' ').map(t => [t, t]));
CLIP_TAGS.set('image', 'img'); // (the parser reads <image> as <img>)
const CLIP_GONE = '<!---->'; // stands where something was taken out, so that the words on both sides of it stay two pieces as before
const CLIP_RAW = new Map(['script', 'style', 'textarea', 'title', 'xmp', 'iframe', 'noembed', 'noframes', 'svg', 'math'].map(t => [t, t])); // gone together with what is inside
const clipEsc = v => String(v).replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); // (not "&": what was written as an entity stays one, for the parser to read)
function clipAttrs(tag, a) {
  let out = '';
  const has = n => a.has(n), val = n => a.get(n) || '', put = (n, v) => { out += ' ' + n + '="' + clipEsc(v) + '"'; };
  if (has('data-bk')) out += ' data-bk';
  if (has('hidden')) out += ' hidden';
  const sty = val('style'), css = (/font-weight:\s*(normal|400)/i.test(sty) ? 'font-weight:normal;' : /font-weight:\s*(bold|[6-9]00)/i.test(sty) ? 'font-weight:bold;' : '')
    + (/font-style:\s*italic/i.test(sty) ? 'font-style:italic;' : '') + (/line-through/i.test(sty) ? 'text-decoration:line-through;' : '');
  if (css) out += ' style="' + css + '"';
  if (tag === 'a') { const href = val('href').trim(); if (/^(https?:|mailto:)/i.test(href)) put('href', href); }
  if (tag === 'img') { const src = val('src'); if (/^https?:/i.test(src)) put('src', src); if (has('alt')) put('alt', val('alt')); }
  if (tag === 'ol' && /^\s*\d{1,9}\s*$/.test(val('start'))) put('start', val('start'));
  if (tag === 'input') { if (val('type').toLowerCase() === 'checkbox') out += ' type="checkbox"'; if (has('checked')) out += ' checked'; }
  if (tag === 'code' && has('class')) put('class', val('class')); // (the language of a code block)
  if (tag === 'pre' && has('data-lang')) put('data-lang', val('data-lang'));
  return out;
}
// one pass, no backtracking over the whole input: hostile markup cannot make it slow
function clipScrub(html) {
  const src = String(html), out = [];
  const open = /<(\/?)([a-zA-Z][^\s/>]*)/y, gap = /[\s/]*/y, name = /[^\s/>][^\s/>=]*/y, eq = /\s*=\s*/y, value = /"([^"]*)"|'([^']*)'|([^\s"'>][^\s>]*)/y;
  const at = (re, i) => { re.lastIndex = i; return re.exec(src); };
  let i = 0;
  while (i < src.length) {
    const lt = src.indexOf('<', i);
    out.push(clipEsc(src.slice(i, lt < 0 ? src.length : lt)));
    if (lt < 0) break;
    if (src.startsWith('<!--', lt)) { const end = /--!?>/g; end.lastIndex = lt + 2; const m = end.exec(src); i = m ? end.lastIndex : src.length; out.push(CLIP_GONE); continue; } // (from lt + 2: "<!-->" is a whole comment)
    if (src[lt + 1] === '!' || src[lt + 1] === '?') { const gt = src.indexOf('>', lt); i = gt < 0 ? src.length : gt + 1; out.push(CLIP_GONE); continue; }
    const m = at(open, lt);
    if (!m) { if (src[lt + 1] === '/') { const gt = src.indexOf('>', lt); i = gt < 0 ? src.length : gt + 1; } else { out.push('&lt;'); i = lt + 1; } continue; }
    const closing = m[1] === '/', tag = m[2].toLowerCase(), attrs = new Map();
    let j = open.lastIndex, ended = false;
    for (;;) {
      at(gap, j); j = gap.lastIndex;
      if (j >= src.length) break;
      if (src[j] === '>') { j++; ended = true; break; }
      const n = at(name, j); if (!n) break; j = name.lastIndex;
      let v = '';
      if (at(eq, j)) { j = eq.lastIndex; const q = at(value, j); if (q) { v = q[1] ?? q[2] ?? q[3]; j = value.lastIndex; } else if (src[j] !== '>') break; } // (an unclosed quote runs to the end: the browser drops the tag)
      const key = n[0].toLowerCase(); if (!attrs.has(key)) attrs.set(key, v);
    }
    if (!ended) break;
    i = j;
    const raw = CLIP_RAW.get(tag);
    if (raw) {
      out.push(CLIP_GONE);
      if (closing || (/^(svg|math)$/.test(raw) && src[j - 2] === '/')) continue;
      const end = new RegExp('</' + raw + '(?=[\\s/>])', 'gi'); end.lastIndex = j; const e = end.exec(src), gt = e ? src.indexOf('>', e.index) : -1;
      i = gt < 0 ? src.length : gt + 1; continue;
    }
    if (/^(head|meta|link|base|embed|source|track|param|keygen|area|wbr)$/.test(tag)) { out.push(CLIP_GONE); continue; } // the tag goes (these hold nothing); what is inside a head is handled by itself
    const safe = CLIP_TAGS.get(tag) || 'ot-x'; // (a name of no meaning: its end tag cannot close a real span by mistake)
    out.push(closing ? '</' + safe + '>' : '<' + safe + clipAttrs(safe, attrs) + '>');
  }
  return out.join('');
}
function clipFromHtml(html, plain) { // Markdown for pasted HTML, or null when the plain text is the better paste
  if (!html || /data-ot-md/.test(html) || /white-space:\s*pre/i.test(html) || !CLIP_HAS.test(html) || typeof DOMParser === 'undefined') return null;
  const body = new DOMParser().parseFromString(clipScrub(html), 'text/html').body; if (!body) return null;
  const mdText = clipMd(body); if (!mdText) return null;
  const marks = s => (s.match(/\*\*|\[[^\]]*\]\([^)]*\)|^#{1,6} |^[-*+] |^\d+\. |^> |~~|`/gm) || []).length, gaps = s => (s.match(/\n[ \t]*\n/g) || []).length;
  const pl = String(plain || '').replace(/\r\n?/g, '\n');
  return marks(mdText) > marks(pl) || gaps(mdText) > gaps(pl) ? mdText : null;
}
function clipInsert(ta, text) {
  ta.focus();
  let ok = false; try { ok = document.execCommand && document.execCommand('insertText', false, text); } catch (err) { ok = false; }
  if (ok) return;
  const s = ta.selectionStart, en = ta.selectionEnd; ta.setRangeText(text, s, en, 'end');
  ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste', data: text }));
}
function clipOnPaste(e) {
  try {
    const cd = e.clipboardData, ta = e.target; if (!cd || !ta || !ta.matches) return;
    if (cd.files && cd.files.length) return; // pictures and files: their own handlers
    if (!ta.matches('textarea[data-md], textarea[data-f="notes"], textarea.bk-t')) return;
    const bk = ta.closest('.bk'); if (bk && /\bbk-(code|raw|table)\b/.test(bk.className)) return; // code, raw Markdown and tables paste as typed
    const md2 = clipFromHtml(cd.getData('text/html'), cd.getData('text/plain')); if (md2 == null) return;
    e.preventDefault(); clipInsert(ta, md2);
  } catch (err) { /* the browser's own paste */ }
}
if (typeof document !== 'undefined' && document.addEventListener) { document.addEventListener('copy', clipOnCopy, true); document.addEventListener('paste', clipOnPaste, true); }
