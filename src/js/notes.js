/* OpenTick notes: the Notes page, the Markdown editor pieces shared with task notes, and the wide ("expanded") editor
   that opens a task's notes in a big window with a live preview. */
U.noteSel = null; U.nq = '';
MD_NOTE = name => { const n = noteByTitle(name); return n ? { id: n.id, title: noteTitle(n), body: n.body || '', self: U.page === 'notes' && U.noteSel === n.id } : null; };
MD_WIKI = name => { const n = noteByTitle(name); return n ? { id: n.id, title: noteTitle(n) } : null; };

// formatting toolbar: [id, label, tooltip]
const NOTE_FMT = [
  ['bold', 'bold', 'Bold (Ctrl+B)'], ['italic', 'italic', 'Italic (Ctrl+I)'], ['strike', 'strike', 'Strikethrough'],
  ['code', 'code', 'Code'], ['link', 'link', 'Link (Ctrl+K)'], ['h', 'heading', 'Heading'], ['ul', 'list', 'Bulleted list'], ['ol', 'list-ol', 'Numbered list'],
  ['task', 'check-square', 'Checklist'], ['quote', 'quote', 'Quote'], ['table', 'table', 'Insert a table'], ['img', 'image', 'Insert an image'], ['embed', 'embed', 'Embed a video, audio, PDF or music player (paste its link)'], ['nembed', 'sticky', 'Embed another note'], ['mention', 'at', 'Mention a person from Contacts'], ['tref', 'check-circle', 'Show a task: a live card, or one of its properties'], ['tgref', 'hash', 'Show everything with a tag: a live list or a count'], ['hr', 'minus', 'Divider'],
];
const mdToolbar = target => NOTE_FMT.map(([k, l, tt]) => `<button class="fmt" data-act="nfmt" data-k="${k}" data-for="${target}" title="${tt}" aria-label="${esc(tt)}">${ic(l, 17)}</button>`).join('');
const edModeSeg = (mode, pre) => `<div class="seg" role="tablist">${[['blocks', 'Edit', 'pencil'], ['write', 'Source', 'code'], ['split', 'Split', 'columns'], ['preview', 'Preview', 'eye']].map(([m, n, i]) => `<button class="${mode === m ? 'on' : ''}${m === 'split' ? ' hide-m' : ''}" data-ed="${pre}" data-mode="${m}" role="tab" aria-label="${n}" title="${{ blocks: 'Edit with blocks: type / for a menu', write: 'Edit the Markdown text', split: 'Markdown beside a live preview', preview: 'Read it' }[m]}"><span class="sg-i">${ic(i, 17)}</span><span class="sg-t">${n}</span></button>`).join('')}</div>`;
// the editing surface itself: a textarea and a rendered preview side by side (or one of them)
const edBody = (pre, text, mode, field, ph) => `<div class="ed ed-${mode}" id="${pre}-ed"><div class="bed" id="${pre}-bed" data-ph="${esc(ph)}"></div><textarea id="${pre}-ta" data-md data-f="${field}" spellcheck="true" placeholder="${esc(ph)}">${esc(text)}</textarea><div class="md edprev" id="${pre}-pv">${previewHtml(text)}</div></div>`;
const previewHtml = text => (String(text || '').trim() ? md(text) : '<p class="hint">Nothing to preview yet.</p>');
// the word count first, then the rest (a phone shows only the first part)
const edStatsParts = text => { const s = mdStats(text), w = wordCount(text); return [`${w} word${w === 1 ? '' : 's'}`, ` · ${String(text || '').length} characters${w > 150 ? ` · ${Math.max(1, Math.round(w / 220))} min read` : ''}${s.total ? ` · ${s.done}/${s.total} done` : ''}`]; };
const edStats = text => edStatsParts(text).join('');
const noteFoot = n => { const [a, b] = edStatsParts(n.body); return `<span class="ne-st"><span class="ne-w">${a}</span><span class="ne-x">${b}</span></span><span class="ne-sv"><span class="sv" data-sv></span> <span id="n-when">${editedText(n, true)}</span></span>`; };
// "split" needs room: on a narrow screen it quietly becomes "write"
const edMode = pref => (pref === 'auto' || !pref ? 'blocks' : pref === 'split' && narrow(900) ? 'write' : pref);

/* ---------- the Notes page ---------- */
const noteWhen = ts => { const d = new Date(ts), k = ymd(d); return k === todayStr() ? fmtMin(d.getHours() * 60 + d.getMinutes()) : fmtDate(k); };
const noteSnippet = n => {
  const lines = String(n.body || '').split('\n').map(l => mdPlain(l.trim().replace(NOTE_MARK, '').replace(/^(?:[-*_]\s*){3,}$/, '').replace(/^(?:```|~~~).*$/, '')).trim()).filter(Boolean);
  const t = (n.title && n.title.trim() ? lines : lines.slice(1)).join(' ').slice(0, 110), dr = typeof drRefs === 'function' ? drRefs(n.body).length : 0;
  return t || (dr ? (dr === 1 ? 'A drawing' : dr + ' drawings') : '');
};
function noteList() {
  const q = U.nq.trim().toLowerCase(), sc = noteScope();
  return S.notes.filter(n => noteInScope(n, sc) && (!q || (n.title + ' ' + n.body + ' ' + n.tags.join(' ') + ' ' + (n.files || []).map(f => f.name).join(' ')).toLowerCase().includes(q)))
    .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.updated || 0) - (a.updated || 0));
}
// a small chip saying where a note is filed
function noteHomeChip(n) {
  const h = noteHomeOf(n); if (!h.kind) return '';
  const o = h.kind === 'project' ? projectOf(h.id) : listOf(h.id);
  return `<span class="nh" style="--c:${o.color}" title="${h.kind === 'project' ? 'Project' : 'List'}: ${esc(h.kind === 'project' ? o.name : listLabel(o.id))}">${h.kind === 'project' ? ic('layers', 11) : listIcon(o, 11)}<span>${esc(o.name)}</span></span>`;
}
function noteScopeLabel(sc = noteScope()) {
  if (!sc) return 'All notes'; if (sc === 'none') return 'Not in a list or project';
  return sc.startsWith('project:') ? projectOf(sc.slice(8)).name : listOf(sc.slice(5)).name;
}
const noteScopeCount = sc => S.notes.filter(n => noteInScope(n, sc)).length;
function noteRowHtml(n, showHome) {
  return `<div class="nti${U.noteSel === n.id ? ' on' : ''}${editedCls(n.id)}" data-act="noteopen" data-id="${n.id}"><div class="nt-t">${n.pinned ? ic('star', 12) + ' ' : ''}${n.icon ? `<span class="nt-ic">${iconAny(n.icon, 14)}</span>` : ''}<span class="nt-tx">${noteTitleHtml(n)}</span></div><div class="nt-s">${esc(noteSnippet(n)) || '<i>No text</i>'}</div><div class="nt-m"><span>${esc(noteWhen(n.updated))}</span>${showHome ? noteHomeChip(n) : ''}${linkedTasks(n).length ? `<span title="Linked tasks">${ic('check-square', 12)} ${linkedTasks(n).length}</span>` : ''}${(n.files || []).length ? `<span title="Attachments">${ic('paperclip', 12)} ${n.files.length}</span>` : ''}${n.tags.map(tagChip).join('')}</div></div>`;
}
function noteListHtml() {
  const ns = noteList(), sc = noteScope(); if (!ns.length) return `<p class="hint pad">${U.nq ? 'No notes match.' : sc ? 'No notes here yet.' : 'No notes yet.'}${sc && U.nq ? ' <button class="btn sm" data-act="notescope" data-sc="">Search all notes</button>' : ''}</p>`;
  const showHome = !(sc && sc !== 'none' && !sc.startsWith('project:') && ns.every(n => noteHomeOf(n).id === sc.slice(5))) && sc !== 'none';
  // grouped by where the notes are filed (pinned notes stay on top inside each group)
  if (S.settings.notes.group && (!sc || sc.startsWith('project:') || (sc.startsWith('list:') && listDescendants(sc.slice(5)).length))) {
    const groups = new Map(), key = n => { const h = noteHomeOf(n); return h.kind ? h.kind + ':' + h.id : ''; };
    for (const n of ns) { const k = key(n); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(n); }
    const rank = k => (k.startsWith('project:') ? 0 : k.startsWith('list:') ? 1 : 2), name = k => (k.startsWith('project:') ? projectOf(k.slice(8)).name : k.startsWith('list:') ? listLabel(k.slice(5)) : 'Not in a list or project');
    return [...groups.entries()].sort((a, b) => rank(a[0]) - rank(b[0]) || name(a[0]).localeCompare(name(b[0])))
      .map(([k, list]) => `<div class="grp">${k ? (k.startsWith('project:') ? ic('layers', 12) : ic('list', 12)) + ' ' : ''}${esc(name(k))}<span>${list.length}</span></div>` + list.map(n => noteRowHtml(n, false)).join('')).join('');
  }
  let pinned = null, out = '';
  for (const n of ns) {
    if (!!n.pinned !== pinned) { pinned = !!n.pinned; if (pinned && ns.some(x => !x.pinned)) out += '<div class="grp">Pinned</div>'; else if (!pinned && ns.some(x => x.pinned)) out += '<div class="grp">Notes</div>'; }
    out += noteRowHtml(n, showHome);
  }
  return out;
}
// the list / project picker for a note, and the filter dialog for the Notes page
const noteHomeOptions = cur => `<option value="">No list or project</option>${S.projects.length ? `<optgroup label="Projects">${S.projects.map(p => `<option value="p:${esc(p.id)}"${cur === 'p:' + p.id ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</optgroup>` : ''}<optgroup label="Lists">${listTree().map(({ l, depth }) => `<option value="l:${esc(l.id)}"${cur === 'l:' + l.id ? ' selected' : ''}>${'\u2003'.repeat(depth)}${depth ? '↳ ' : ''}${esc(l.name)}</option>`).join('')}</optgroup>`;
function openNoteScope() {
  const row = (sc, icon, label, color, depth = 0) => `<button type="button" class="scr${noteScope() === sc ? ' on' : ''}" data-sc="${esc(sc)}" style="--d:${depth}"><span class="ni"${color ? ` style="color:${color}"` : ''}>${icon}</span><span class="scl">${esc(label)}</span><em>${noteScopeCount(sc)}</em></button>`;
  openModal(`<h3>Show notes from</h3><div class="scp">${row('', ic('notes', 16), 'All notes', '')}${row('none', ic('file-text', 16), 'Not in a list or project', '')}
${S.projects.length ? '<div class="scg">Projects</div>' + S.projects.map(p => row('project:' + p.id, listIcon(p, 16), p.name, p.color)).join('') : ''}
<div class="scg">Lists</div>${listTree().map(({ l, depth }) => row('list:' + l.id, listIcon(l, 16), l.name, l.color, depth)).join('') || '<p class="hint">Create a list to file notes in it.</p>'}</div>
<label class="chkl"><input type="checkbox" data-g="1"${S.settings.notes.group ? ' checked' : ''}> Group notes by list / project</label>
<div class="mact"><button class="pri" data-m="ok">Done</button></div>`, m => {
    m.onchange = e => { if (e.target.dataset.g) { S.settings.notes.group = e.target.checked; save(); renderNoteList(); } };
    m.onclick = e => {
      const r = e.target.closest('[data-sc]'); if (r) { S.settings.notes.scope = r.dataset.sc; save(); closeModal(); U.noteSel = null; renderMain(); return; }
      if (e.target.closest('[data-m=ok]') || e.target.classList.contains('mback')) { closeModal(); renderMain(); }
    };
  }, 'wide');
}
// does the note have anything in its details (tags, a list or project, linked tasks, attachments)? a dot on the phone's details button says so
const noteDetailCount = n => ((n.tags || []).length ? 1 : 0) + (n.listId ? 1 : 0) + (n.projectId ? 1 : 0) + ((n.files || []).length ? 1 : 0) + ((typeof linkedTasks === 'function' && linkedTasks(n).length) ? 1 : 0) + ((n.contactIds || []).length ? 1 : 0);
function noteEditorHtml(n) {
  const mode = edMode(S.settings.notes.view);
  return `<div class="ne-head"><button class="ib mob2" data-act="noteback" aria-label="Back to the list">${ic('left', 20)}</button><button class="ib ne-ico" data-act="noteicon" title="Note icon" aria-label="Choose an icon for this note">${iconAny(n.icon, 20, 'file-text')}</button><input class="ne-title" data-f="ntitle" value="${esc(n.title)}" placeholder="Untitled note" autocomplete="off">`
    + `<button class="ib ne-dt${U.nDet ? ' on' : ''}" data-act="notedet" title="Note details (tags, list, links, files)${noteDetailCount(n) ? ' · ' + noteDetailCount(n) + ' set' : ''}" aria-label="Note details: tags, list, links and attachments${noteDetailCount(n) ? ', ' + noteDetailCount(n) + ' set' : ''}" aria-expanded="${!!U.nDet}">${ic('sliders', 18)}${noteDetailCount(n) ? `<i class="ne-dot" aria-hidden="true">${noteDetailCount(n)}</i>` : ''}</button>`
    + `<button class="ib${n.pinned ? ' on' : ''}" data-act="notepin" title="${n.pinned ? 'Unpin' : 'Pin to the top'}">${ic('star', 18)}</button>${edModeSeg(mode, 'n')}${undoBtns('#n-ta', 'h')}<button class="ib hide-m ne-lt" data-act="notelist" title="${noteListOn() ? 'Hide the note list' : 'Show the note list'}" aria-label="Toggle the note list" aria-pressed="${!noteListOn()}">${ic(noteListOn() ? 'sidebar-close' : 'sidebar-open', 18)}</button><button class="ib ne-fs" data-act="notefull" title="${U.nFull ? 'Leave full screen (Esc)' : 'Full screen'}" aria-label="Full screen" aria-pressed="${!!U.nFull}">${ic(U.nFull ? 'minimize-2' : 'maximize-2', 18)}</button><button class="ib" data-act="notemenu" title="More">${ic('more', 18)}</button></div>`
    + `<div class="ne-det" id="n-det"><div class="ne-props"><div class="ne-tags"><span>${ic('tag', 14)}</span><input data-f="ntags" value="${esc(n.tags.map(g => '#' + g).join(' '))}" placeholder="#tags" autocomplete="off"></div><label class="ne-home" title="Where this note is filed"><span>${ic('folder', 14)}</span><select data-f="nhome" aria-label="List or project">${noteHomeOptions(noteHomeValue(n))}</select></label></div>`
    + `<div class="ne-links" id="n-links">${noteLinksHtml(n)}</div>`
    + (typeof pkxDetail === 'function' ? pkxDetail('notes', n) : '')
    + `<div id="n-tl">${n.tags.length ? tlBlock('note', n) : ''}</div>`
    + `<details class="ne-att"${(n.files || []).length ? ' open' : ''}><summary>${ic('paperclip', 14)} Attachments${(n.files || []).length ? ` <span class="fcnt">${n.files.length}</span>` : ''}</summary>${filesHtml('note', n.id)}</details></div>`
    + `<div class="ne-tool${mode === 'blocks' ? ' bm' : ''}" id="n-tool"${mode === 'preview' ? ' hidden' : ''}>${undoBtns('#n-ta', 't')}${mdToolbar('#n-ta')}</div>`
    + edBody('n', n.body, mode, 'nbody', 'Start writing… Markdown is supported: # headings, **bold**, - lists, [[links to other notes]], tables and more.')
    + `<div class="ne-foot" id="n-stat">${noteFoot(n)}</div>`;
}
function renderNotes() {
  nsCapture(); // (the page is about to be rebuilt: keep where the person was in the note and in the list)
  let n = U.noteSel && noteById(U.noteSel); if (!n) U.noteSel = null;
  if (!n && !narrow(820) && !U.nq) { const list = noteList(), first = list.find(x => x.id === nsLoad().last) || list[0]; if (first) { n = first; U.noteSel = first.id; } } // (the note they were reading, else the first)
  if (U._nDetFor !== (n ? n.id : null)) { U._nDetFor = n ? n.id : null; U.nDet = false; } // the details fold away again when another note is opened
  const tools = `<button class="btn pri" data-act="noteadd">${ic('plus', 16)}<span class="hide-m"> New note</span></button><button class="ib" data-act="notedraw" title="New drawing" aria-label="New drawing">${ic('dw-pen')}</button><button class="ib" data-act="notetpl" title="New note from a template" aria-label="New note from a template">${ic('copy')}</button><button class="ib" data-act="noteimport" title="Import a Markdown file">${ic('upload')}</button>`;
  $('#main').innerHTML = topHtml('Notes', tools)
    + `<div class="nt${n ? ' open' : ''}${noteListOn() ? '' : ' nolist'}"><aside class="nt-list"><button type="button" class="nt-scope${noteScope() ? ' on' : ''}" data-act="notescope" title="Show the notes of a list or project">${ic('folder', 14)}<span>${esc(noteScopeLabel())}</span><em>${noteScopeCount(noteScope())}</em>${ic('down', 12)}</button><div class="nt-search">${ic('search', 15)}<input id="nq" placeholder="Search notes" value="${esc(U.nq)}" autocomplete="off"></div><div class="nt-items" id="nt-items" data-sc="${esc(noteScope() || '')}">${noteListHtml()}</div></aside>`
    + `<section class="nt-ed${U.nFull && n ? ' full' : ''}${U.nDet && n ? ' det' : ''}" id="nt-ed"${n ? ` data-nid="${esc(n.id)}"` : ''}>${n ? noteEditorHtml(n) : `<div class="empty">${ic('file-text', 44)}<p>${S.notes.length ? 'Pick a note to read or edit it' : 'Write your first note'}</p><div class="empty-a"><button class="btn pri" data-act="noteadd">${ic('plus', 16)} New note</button><button class="btn" data-act="notetpl">${ic('copy', 16)} From a template</button></div></div>`}</section></div>`;
  noteBedStart(); noteVV(); nsAfterRender(n);
}
// start the block editor on the Notes page (when that is the chosen mode)
function noteBedStart() {
  const n = noteById(U.noteSel), host = $('#n-bed'); if (!n || !host) return;
  if (edMode(S.settings.notes.view) !== 'blocks') { if (BE.cur && BE.cur.o.pre === 'n') BE.cur = null; return; }
  const id = n.id;
  bedMount({ pre: 'n', host, ph: host.dataset.ph, get: () => (noteById(id) || {}).body || '', set: t => { if (U.noteSel !== id) return; noteInput('body', t); const ta = $('#n-ta'); if (ta) ta.value = t; } });
}
const renderNoteList = () => { const el = $('#nt-items'); if (el) el.innerHTML = noteListHtml(); };
// refresh the preview / stats / list after typing (debounced by the caller)
function notePaint() {
  const n = noteById(U.noteSel); if (!n) return;
  const pv = $('#n-pv'), blocks = BE.cur && BE.cur.o.pre === 'n' && $('#n-ed') && $('#n-ed').classList.contains('ed-blocks');
  if (blocks) { if (BE.cur.cur !== n.body) bedReload(BE.cur); } else if (pv) pv.innerHTML = previewHtml(n.body);
  const st = $('#n-stat'); if (st) st.innerHTML = noteFoot(n);
  const tl = $('#n-tl'); if (tl) tl.innerHTML = n.tags.length ? tlBlock('note', n) : '';
  renderNoteList();
}
function noteInput(field, v) {
  const n = noteById(U.noteSel); if (!n) return;
  if (field === 'tags') n.tags = [...new Set(v.split(/[\s,]+/).map(x => x.replace(/^#/, '').toLowerCase()).filter(Boolean))];
  else n[field] = v;
  n.updated = Date.now(); save();
  clearTimeout(U._np); U._np = setTimeout(notePaint, 120);
}
function noteMarkdown(n) { return (n.title && n.title.trim() && !/^\s*#\s/.test(n.body) ? `# ${n.title.trim()}\n\n` : '') + n.body; }
const noteFile = n => (noteTitle(n).replace(/[\\/:*?"<>|]+/g, '').trim().slice(0, 60) || 'note') + '.md';
function openNoteById(id) { if ($('#modal.on')) closeModal(); U.page = 'notes'; U.noteSel = id; U.sel = null; U.nq = ''; render(); }

const noteListOn = () => (S.settings.notes || {}).list !== false;
// full screen writing: the editor takes the whole window; Esc (or the same button) brings the rest back
function noteFull(on) {
  U.nFull = !!on; document.body.classList.toggle('nfull', U.nFull);
  const ed = $('#nt-ed'); if (ed) ed.classList.toggle('full', U.nFull && !!U.noteSel);
  const b = $('.ne-fs'); if (b) { b.innerHTML = ic(U.nFull ? 'minimize-2' : 'maximize-2', 18); b.title = U.nFull ? 'Leave full screen (Esc)' : 'Full screen'; b.setAttribute('aria-pressed', String(!!U.nFull)); }
  if (BE.cur && BE.cur.o.pre === 'n') { const h = $('#n-bed'); if (h) h.scrollTop = h.scrollTop; }
}
const NOTE_ACT = {
  notefull: () => noteFull(!U.nFull),
  notelist: () => { S.settings.notes.list = !noteListOn(); save(); const nt = $('.nt'); if (nt) nt.classList.toggle('nolist', !noteListOn()); const b = $('.ne-lt'); if (b) { b.innerHTML = ic(noteListOn() ? 'sidebar-close' : 'sidebar-open', 18); b.title = noteListOn() ? 'Hide the note list' : 'Show the note list'; b.setAttribute('aria-pressed', String(!noteListOn())); } },
  async noteicon() { const n = noteById(U.noteSel); if (!n) return; const v = await pickIcon(n.icon || '', 'var(--acc)', 'Note icon'); if (v == null) return; if (v) n.icon = v; else delete n.icon; n.updated = Date.now(); save(); renderMain(); },
  notescope: el => { if (el && el.dataset && el.dataset.sc != null) { S.settings.notes.scope = el.dataset.sc; save(); U.noteSel = null; renderMain(); } else openNoteScope(); },
  scopenotes: el => { S.settings.notes.scope = el.dataset.scope; save(); U.page = 'notes'; U.noteSel = null; U.nq = ''; U.sel = null; document.body.classList.remove('drawer'); render(); },
  noteadd: () => { const n = newNote(noteHomePatch(noteScope())); S.notes.push(n); U.noteSel = n.id; U.nq = ''; save(); sfx('add'); renderMain(); const t = $('.ne-title'); if (t) t.focus(); },
  noteopen: el => { U.noteSel = el.dataset.id; renderMain(); },
  noteback: () => { U.noteSel = null; renderMain(); },
  // phones: tags, list or project, linked tasks and attachments are folded away until asked for, so the note itself gets the screen
  notedet: () => { U.nDet = !U.nDet; const ed = $('#nt-ed'); if (ed) ed.classList.toggle('det', U.nDet); const b = $('.ne-dt'); if (b) { b.classList.toggle('on', U.nDet); b.setAttribute('aria-expanded', String(U.nDet)); } },
  notepin: () => { const n = noteById(U.noteSel); if (!n) return; n.pinned = !n.pinned; save(); renderMain(); },
  async notemenu(el) {
    const n = noteById(U.noteSel); if (!n) return;
    const phone = narrow(820); // the header of a phone has room for the title, not for these two buttons
    const items = [...(phone ? [{ k: 'pin', label: n.pinned ? 'Unpin from the top' : 'Pin to the top' }, { k: 'icon', label: 'Change the icon…' }] : []), { k: 'export', label: 'Export as Markdown file…' }, { k: 'copy', label: 'Copy as Markdown' }, { k: 'dup', label: 'Duplicate' }, { k: 'del', label: 'Delete note', danger: true }];
    const i = el && el.dataset && el.dataset.pickk ? items.findIndex(x => x.k === el.dataset.pickk) : await askMenu(noteTitle(n), items); if (i == null || i < 0) return;
    const k = items[i].k;
    if (k === 'pin') NOTE_ACT.notepin();
    else if (k === 'icon') NOTE_ACT.noteicon();
    else if (k === 'export' && typeof drNoteExport === 'function' && await drNoteExport(n)) { /* the note has drawings: they went out as pictures */ }
    else if (k === 'export') { try { if (await saveText(noteFile(n), noteMarkdown(n), 'text/markdown')) toast('Exported'); } catch (e) { toast('Export failed: ' + (e.message || e)); } }
    else if (k === 'copy' && typeof drNoteCopy === 'function' && await drNoteCopy(n)) { /* the note has drawings: copied with them inside */ }
    else if (k === 'copy') { try { await navigator.clipboard.writeText(noteMarkdown(n)); toast('Copied'); } catch (e) { toast('Could not copy: ' + (e.message || e)); } }
    else if (k === 'dup') { const c = newNote({ title: (n.title || noteTitle(n)) + ' (copy)', body: n.body, tags: [...n.tags], ...(n.listId ? { listId: n.listId } : {}), ...(n.projectId ? { projectId: n.projectId } : {}) }); S.notes.push(c); U.noteSel = c.id; save(); renderMain(); }
    else if (k === 'del' && await askConfirm(`Delete “${noteTitle(n)}”? This cannot be undone.`)) {
      const next = noteList().find(x => x.id !== n.id); S.tasks.forEach(t => { if ((t.links || []).includes(n.id)) t.links = t.links.filter(x => x !== n.id); }); S.notes = S.notes.filter(x => x !== n); U.noteSel = narrow(820) ? null : next ? next.id : null; save(); sfx('trash'); renderMain();
    }
  },
  async noteimport() {
    try {
      const files = await pickFiles('.md,.markdown,.txt,.svg,.zip,.pdf,.doc,.docx,.odt,.rtf,.csv,.xlsx,.pptx,image/*,audio/*,video/*'); if (!files.length) return;
      let last = null, n = 0;
      const sv = files.filter(f => /\.(svg|zip)$/i.test(f.name) || (/\.(md|markdown)$/i.test(f.name) && files.some(x => /\.svg$/i.test(x.name)))); // drawings: SVG pictures, a .zip of Markdown and pictures, or Markdown picked together with its pictures (drawio.js)
      if (sv.length) { const ents = await readImportFiles(sv), made = drImportFiles(ents); for (const m of made) { last = m; n++; } files.splice(0, files.length, ...files.filter(f => !sv.includes(f))); }
      for (const f of files) {
        if (/\.(md|markdown|txt)$/i.test(f.name) || /^text\/(plain|markdown)$/.test(f.type)) { // text becomes the note itself
          const txt = await f.text(), m = txt.match(/^\s*#\s+(.+?)\s*\n+([\s\S]*)$/), note = newNote(m ? { title: m[1].trim(), body: m[2] } : { title: f.name.replace(/\.[^.]+$/, ''), body: txt });
          S.notes.push(note); last = note; n++;
        } else { // anything else (a PDF, a picture, a document…) becomes a note that holds the file, with a link to open it
          const note = newNote({ title: f.name.replace(/\.[^.]+$/, '') }); S.notes.push(note);
          const [rec] = await filesAdd('note', note.id, [f]);
          if (rec) { note.body = fileMd(rec) + '\n'; last = note; n++; } else S.notes = S.notes.filter(x => x !== note);
        }
      }
      if (last) { U.noteSel = last.id; save(); renderMain(); toast(n === 1 ? 'Imported' : `Imported ${n} files`); }
    } catch (e) { toast('Import failed: ' + (e.message || e)); }
  },
  nlnkpick: () => openLinkPicker('note', U.noteSel),
  lnkpick: () => openLinkPicker('task', U.sel),
  lnkopen: el => openNoteById(el.dataset.id),
  nlnkopen: el => openTaskById(el.dataset.id),
  lnkrm: el => { const t = getT(U.sel); if (!t) return; setLink(t, el.dataset.id, false); sfx('undo'); refresh(); },
  nlnkrm: el => { const t = getT(el.dataset.id); if (!t) return; setLink(t, U.noteSel, false); sfx('undo'); const e = $('#n-links'); if (e) e.innerHTML = noteLinksHtml(noteById(U.noteSel)); renderNoteList(); },
  nexpand: () => openNoteExpand(U.sel),
};

// switch Write / Split / Preview without redrawing (keeps the cursor): pre = 'n' (Notes page) or 'x' (wide task editor)
function edSetMode(pre, mode) {
  const ed = $(`#${pre}-ed`); if (!ed) return;
  const carry = pre === 'n' ? nsLeave() : null; // where in the note the person is reading, to keep that place in the other view
  ed.className = 'ed ed-' + mode;
  $$(`[data-ed="${pre}"]`).forEach(b => b.classList.toggle('on', b.dataset.mode === mode));
  const tool = $(`#${pre}-tool`); if (tool) tool.hidden = mode === 'preview';
  if (tool) tool.classList.toggle('bm', mode === 'blocks');
  if (pre === 'n') { S.settings.notes.view = mode; save(); }
  if (mode === 'blocks') { if (pre === 'n') noteBedStart(); else if (U._xStart) U._xStart(); if (carry) nsApply(carry); return; }
  if (pre === 'n' && mode !== 'write') notePaint();
  if (mode !== 'preview') { const ta = $(`#${pre}-ta`); if (ta && ta.focus) ta.focus({ preventScroll: true }); }
  if (carry) nsApply(carry);
}

/* ---------- a task's notes in a wide editor ---------- */
function openNoteExpand(tid) {
  const t = getT(tid); if (!t) return;
  let mode = edMode('auto'), timer = 0; U.xTask = tid;
  const T = () => getT(tid) || t; // (looked up each time: a sync replaces the task objects, and typing must land in the live one)
  const paint = () => { const pv = $('#x-pv'); if (pv) pv.innerHTML = previewHtml(T().notes); const st = $('#x-stat'); if (st) st.textContent = edStats(T().notes); };
  U._xStart = () => { const host = $('#x-bed'); if (host) bedMount({ pre: 'x', host, ph: host.dataset.ph, get: () => T().notes || '', set: v => { T().notes = v; const ta = $('#x-ta'); if (ta) ta.value = v; save(); clearTimeout(timer); timer = setTimeout(paint, 100); } }); };
  const finish = () => { clearTimeout(timer); if (BE.cur && BE.cur.o.pre === 'x') BE.cur = null; U._xStart = null; closeModal(); renderMain(); renderDetail(); renderSide(); };
  openModal(`<div class="xhead"><button class="ib" data-x="close" title="Back to the task (Esc)" aria-label="Close">${ic('left', 20)}</button><div class="xt"><b>${titleHtml(t)}</b><small>Notes · ${esc(listOf(t.listId).name)}${t.due ? ' · ' + esc(dueLabel(t)) : ''}</small></div>${edModeSeg(mode, 'x')}${undoBtns('#x-ta', 'h')}<button class="ib" data-fa="add" data-k="task" data-o="${tid}" title="Attach a file (PDF, image, document…)" aria-label="Attach a file">${ic('paperclip', 18)}</button><button class="btn pri" data-x="close">Done</button></div>`
    + `<div class="ne-tool${mode === 'blocks' ? ' bm' : ''}" id="x-tool">${undoBtns('#x-ta', 't')}${mdToolbar('#x-ta')}</div>`
    + edBody('x', t.notes, mode, 'xnotes', 'Write your notes in Markdown…')
    + `<div class="ne-foot"><span id="x-stat">${edStats(t.notes)}</span><span class="hide-m">Esc to close · changes save as you type</span></div>`, m => {
    if (mode === 'blocks') U._xStart(); else { const ta = $('#x-ta', m); if (ta && narrow(900) === false) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); } }
    m.oninput = e => { if (e.target.id !== 'x-ta') return; T().notes = e.target.value; save(); clearTimeout(timer); timer = setTimeout(paint, 100); };
    m.onchange = e => {
      if (!(e.target.classList && e.target.classList.contains('mdchk'))) return;
      const box = $('#x-ta', m); box.value = mdToggleLine(box.value, +e.target.dataset.mdl); T().notes = box.value; save(); sfx('tick'); paint();
    };
    m.onclick = async e => {
      const fa = e.target.closest('[data-fa]'); if (fa) { if (fa.dataset.fa === 'add') { const fs = await pickFiles(); if (fs.length) await filesIntoText($('#x-ta', m), fs); } else fileAction(fa); return; }
      const fl = e.target.closest('.fl[data-file]'); if (fl) { fileView('task', tid, fl.dataset.file); return; }
      if (e.target.closest('[data-x=close]') || e.target.classList.contains('mback')) { finish(); return; }
      const f = e.target.closest('[data-act=nfmt]'); if (f) { if ($('#x-ed', m).classList.contains('ed-blocks') && bedFormat(f.dataset.k)) return; mdFormat(f.dataset.k, $('#x-ta', m)); return; }
      const b = e.target.closest('[data-ed=x]'); if (b) { mode = b.dataset.mode; edSetMode('x', mode); }
    };
  }, 'xl');
}

/* ---------- linking notes and tasks ----------
   Both sides show the link as chips you can open or remove, and both open the same picker: search, tap to link / unlink. */
const linkChipTask = (t, rm) => `<span class="lchip${t.status !== 'open' ? ' fin' : ''}"><button type="button" class="lc-b" data-act="nlnkopen" data-id="${t.id}" title="Open this task">${ic(t.status === 'done' ? 'check-circle' : 'check-square', 13)}<span>${titleHtml(t)}</span>${t.due ? `<small>${esc(dueLabel(t))}</small>` : ''}</button>${rm ? `<button type="button" class="lc-x" data-act="nlnkrm" data-id="${t.id}" title="Unlink" aria-label="Unlink">${ic('x', 12)}</button>` : ''}</span>`;
function noteLinksHtml(n) {
  const ts = linkedTasks(n);
  return `<span class="ne-lh">${ic('link', 14)} Tasks</span>${ts.map(t => linkChipTask(t, true)).join('')}<button type="button" class="btn sm" data-act="nlnkpick">${ic('plus', 13)} ${ts.length ? 'Link' : 'Link a task'}</button>${typeof ctNoteRowHtml === 'function' ? ctNoteRowHtml(n) : ''}`;
}
function linkedNotesHtml(t) {
  const ns = linkedNotes(t);
  return `<div class="lnks"><div class="fh"><b>${ic('notes', 14)} Linked notes</b>${ns.length ? `<span class="fcnt">${ns.length}</span>` : ''}<button type="button" class="btn sm" data-act="lnkpick">${ic('plus', 13)} ${ns.length ? 'Link' : 'Link a note'}</button></div>`
    + (ns.length ? `<div class="lchips">${ns.map(n => `<span class="lchip"><button type="button" class="lc-b" data-act="lnkopen" data-id="${n.id}" title="Open this note">${ic('notes', 13)}<span>${noteTitleHtml(n)}</span></button><button type="button" class="lc-x" data-act="lnkrm" data-id="${n.id}" title="Unlink" aria-label="Unlink">${ic('x', 12)}</button></span>`).join('')}</div>` : '<p class="hint">Link a note to keep longer writing next to this task. It stays with every repeat of the task.</p>')
    + '</div>';
}
function openTaskById(id) {
  const t = getT(id); if (!t) { toast('That task was deleted'); return; }
  if ($('#modal.on')) closeModal();
  setNav(t.deleted ? 'trash' : t.status === 'done' ? 'done' : t.listId === 'inbox' ? 'inbox' : 'list:' + t.listId); U.sel = id; renderMain(); renderDetail();
}
// the picker: kind 'task' links notes to the open task, kind 'note' links tasks to the open note
function openLinkPicker(kind, id) {
  const own = kind === 'task' ? getT(id) : noteById(id); if (!own) return;
  const isOn = x => (kind === 'task' ? (own.links || []).includes(x.id) : (x.links || []).includes(own.id));
  const items = q => {
    q = q.trim().toLowerCase();
    const all = kind === 'task' ? S.notes.slice().sort((a, b) => (b.updated || 0) - (a.updated || 0)) : S.tasks.filter(t => !t.deleted && !t.log && t.status !== 'wontdo').sort((a, b) => (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1) || dueKey(a).localeCompare(dueKey(b)));
    return all.filter(x => !q || (kind === 'task' ? noteTitle(x) + ' ' + x.body : x.title + ' ' + x.notes).toLowerCase().includes(q)).sort((a, b) => (isOn(b) ? 1 : 0) - (isOn(a) ? 1 : 0)).slice(0, 60);
  };
  const row = x => `<button type="button" class="lprow${isOn(x) ? ' on' : ''}" data-lid="${x.id}"><span class="lpc">${isOn(x) ? ic('check', 14) : ''}</span><span class="lpt">${kind === 'task' ? noteTitleHtml(x) : titleHtml(x)}</span><small>${esc(kind === 'task' ? noteWhen(x.updated) : (x.due ? dueLabel(x) : listOf(x.listId).name))}</small></button>`;
  const list = q => items(q).map(row).join('') || `<p class="hint">${kind === 'task' ? 'No notes yet — create one below.' : 'No matching tasks.'}</p>`;
  openModal(`<h3>${kind === 'task' ? 'Link notes to this task' : 'Link tasks to this note'}</h3><input id="lp-q" placeholder="${kind === 'task' ? 'Search notes' : 'Search tasks'}" autocomplete="off"><div class="lplist" id="lp-l">${list('')}</div><div class="mact"><button data-m="new">${ic('plus', 14)} ${kind === 'task' ? 'New note for this task' : 'New task for this note'}</button><span class="sp"></span><button class="pri" data-m="ok">Done</button></div>`, m => {
    const q = $('#lp-q', m), paint = () => { $('#lp-l', m).innerHTML = list(q.value); };
    if (!narrow(820)) q.focus();
    m.oninput = e => { if (e.target.id === 'lp-q') paint(); };
    const finish = () => { closeModal(); if (U.page === 'notes') renderMain(); else refresh(); };
    m.onclick = async e => {
      const r = e.target.closest('[data-lid]');
      if (r) { const x = r.dataset.lid; if (kind === 'task') setLink(own, x, !isOn(noteById(x))); else { const t = getT(x); setLink(t, own.id, !isOn(t)); } sfx('tick'); paint(); return; }
      const b = e.target.closest('[data-m]'); if (!b) { if (e.target.classList.contains('mback')) finish(); return; }
      if (b.dataset.m === 'ok') finish();
      else if (b.dataset.m === 'new') {
        if (kind === 'task') { const n = newNote({ title: own.title.trim(), ...(own.listId && own.listId !== 'inbox' ? { listId: own.listId } : {}) }); S.notes.push(n); setLink(own, n.id, true); sfx('add'); closeModal(); openNoteById(n.id); setTimeout(() => { const ta = $('#n-ta'); if (ta) ta.focus(); }, 30); }
        else { const title = await askText('New task linked to this note', '', 'e.g. Book the venue tomorrow 5pm'); if (title) { const t = quickAdd(title, {}); setLink(t, own.id, true); renderSide(); } openLinkPicker(kind, id); }
      }
    };
  }, 'wide');
}

/* ---------- phones: the open note fills what is visible, above the on-screen keyboard ----------
   When the keyboard opens the visual viewport gets shorter (and may be scrolled); the editor follows it, so the tools and the
   cursor are never hidden behind the keyboard. Nothing is set unless a note is open on a phone. */
function noteVV() {
  const v = typeof window !== 'undefined' ? window.visualViewport : null, de = typeof document !== 'undefined' ? document.documentElement : null, st = de && de.style;
  if (!st || !st.setProperty) return;
  if (!v || !narrow(820) || U.page !== 'notes' || !U.noteSel) { st.removeProperty('--vvh'); st.removeProperty('--vvt'); return; }
  st.setProperty('--vvh', Math.round(v.height) + 'px'); st.setProperty('--vvt', Math.round(v.offsetTop) + 'px');
}
if (typeof window !== 'undefined' && window.visualViewport && window.visualViewport.addEventListener) { window.visualViewport.addEventListener('resize', noteVV); window.visualViewport.addEventListener('scroll', noteVV); }


/* ---------- a newer copy arrived from another device (sync) ----------
   What is on screen is brought up to date where it stands. An open note that stayed on its old text would be worse than stale: the next
   keystroke would write the old text back over the newer one. afterRemote (sync.js) calls these. */
function liveSet(el, v) { // put a value into a field without moving the caret more than the new text forces
  if (!el || el.value === v) return false;
  const f = el === document.activeElement; let a = 0, b = 0, end = false; if (f) { a = el.selectionStart; b = el.selectionEnd; end = a === b && a >= el.value.length; } // (a caret at the end of the text stays at the end)
  el.value = v; if (f) { try { el.setSelectionRange(end ? v.length : Math.min(a, v.length), end ? v.length : Math.min(b, v.length)); } catch (e) { /* not a text field */ } }
  return true;
}
// the note that is open on the Notes page: title, tags, text (every editing mode), the list beside it and the header's small controls
function noteLive() {
  const n = U.page === 'notes' && U.noteSel && noteById(U.noteSel); if (!n) return false;
  const ae = document.activeElement, tg = $('[data-f=ntags]');
  liveSet($('.ne-title'), n.title || ''); liveSet($('#n-ta'), n.body || '');
  if (tg && tg !== ae) liveSet(tg, n.tags.map(g => '#' + g).join(' ')); // (while the tags are being typed the field holds text that is not yet a tag list)
  notePaint(); // preview, word count, the note list, and the block editor
  const lk = $('#n-links'); if (lk && !(ae && lk.contains(ae))) lk.innerHTML = noteLinksHtml(n);
  const hm = $('[data-f=nhome]'); if (hm && hm !== ae) hm.value = noteHomeValue(n);
  const pin = $('[data-act=notepin]'); if (pin) pin.classList.toggle('on', !!n.pinned);
  return true;
}
// the wide editor for a task's notes, when it is open
function taskExpandLive() {
  const x = U.xTask && getT(U.xTask), ta = $('#x-ta'); if (!x || !ta) return;
  liveSet(ta, x.notes || ''); const pv = $('#x-pv'); if (pv) pv.innerHTML = previewHtml(x.notes || '');
  if (BE.cur && BE.cur.o.pre === 'x') bedReload(BE.cur);
}
// Someone is typing, so the screen is not redrawn around them. What they are typing in is updated in place instead.
// Returns true when that was enough (nothing is left to retry).
function liveRefresh(a) {
  if (U.page === 'notes' && a.closest('#main')) {
    if (U.noteSel && !noteById(U.noteSel)) { if (a.blur) a.blur(); return false; } // the note was deleted elsewhere: the normal redraw takes over
    if (noteLive()) { renderSide(); return true; }
    return false;
  }
  if (a.closest('#detail')) {
    const t = U.sel && getT(U.sel); if (!t) { if (a.blur) a.blur(); return false; }
    liveSet($('#detail .dtitle'), t.title || ''); const nt = $('#detail textarea[data-f="notes"]'); if (nt && liveSet(nt, t.notes || '')) fitTa(nt);
    renderSide(); renderMain(); return true; // the list behind the panel follows too
  }
  return false;
}


/* ---------- where you were in a note (0.10.1) ----------
   Opening a note again (after closing the app, after another note, another view or another page) used to put it back at the top, because the page is rebuilt
   each time and nothing remembered the offset. Now, per note AND per view (blocks / write / preview; "split" has both), the scroll offset is remembered, plus the
   note that was open and where the list was.
   • This device only: localStorage "opentick.notescroll.v1" (note ids and numbers, never any text). It is not in the synced data, a backup or an export.
   • Restored right after the page is built (no visible jump), then kept for a moment while the layout settles (images, fonts), and given up the moment the
     person scrolls, clicks or types, so it never fights editing, selecting or the cursor.
   • The offset is stored with the scrollable height it was taken at: if the note has changed length (edited elsewhere, a different window width) the position is
     rescaled; it is never beyond the end. Changing view keeps the reading position (same fraction of the note), as an editor with two panes would. */
const NS_KEY = 'opentick.notescroll.v1', NS_MAX = 150, NS = { st: null, timer: 0, run: 0, settling: false, off: null };
function nsLoad() {
  if (NS.st) return NS.st;
  let o = null; try { o = JSON.parse(localStorage.getItem(NS_KEY) || 'null'); } catch (e) { o = null; }
  const st = { last: '', list: null, notes: {} }; if (!o || typeof o !== 'object') return (NS.st = st);
  if (typeof o.last === 'string') st.last = o.last.slice(0, 80);
  const pair = a => Array.isArray(a) && a.length === 2 && a.every(x => typeof x === 'number' && isFinite(x) && x >= 0) ? [Math.round(a[0]), Math.round(a[1])] : null;
  if (o.list && typeof o.list === 'object') { const p = pair(o.list.p); if (p && typeof o.list.sc === 'string') st.list = { sc: o.list.sc.slice(0, 80), p }; }
  if (o.notes && typeof o.notes === 'object') for (const id of Object.keys(o.notes).slice(0, NS_MAX * 2)) {
    const r = o.notes[id]; if (!r || typeof r !== 'object' || !r.m || typeof r.m !== 'object') continue;
    const m = {}; for (const k of ['blocks', 'write', 'preview']) { const p = pair(r.m[k]); if (p) m[k] = p; }
    if (Object.keys(m).length) st.notes[id.slice(0, 80)] = { m, t: typeof r.t === 'number' ? r.t : 0 };
  }
  return (NS.st = st);
}
function nsFlush() {
  const st = nsLoad(), ids = Object.keys(st.notes);
  if (typeof Vault !== 'undefined' && !Vault.locked && S.notes.length) for (const id of ids) if (!S.notes.some(n => n.id === id)) delete st.notes[id]; // deleted notes are forgotten
  const keep = Object.keys(st.notes).sort((a, b) => st.notes[b].t - st.notes[a].t).slice(0, NS_MAX), notes = {}; for (const id of keep) notes[id] = st.notes[id];
  st.notes = notes; try { localStorage.setItem(NS_KEY, JSON.stringify(st)); } catch (e) { /* storage off: nothing is remembered */ }
}
function nsClear() { NS.st = null; try { localStorage.removeItem(NS_KEY); } catch (e) { /* nothing to clear */ } }
// where to scroll to: the stored offset when the note is as long as it was, else the same fraction of it; never past the end
function nsTarget(saved, max) {
  if (!saved || !(max > 0)) return 0;
  const [y, was] = saved, d = Math.abs(max - was);
  return Math.max(0, Math.min(max, d <= Math.max(32, was * 0.02) ? y : Math.round((was > 0 ? y / was : 0) * max)));
}
const nsMode = () => { const e = $('#n-ed'); const m = e && /\bed-(blocks|write|preview|split)\b/.exec(e.className || ''); return m ? m[1] : ''; };
// the scrolling elements of the shown view: [view key, element]; hidden ones (display:none) have no height and are skipped
function nsScrollers(mode) {
  const bed = $('#n-bed'), ta = $('#n-ta'), pv = $('#n-pv');
  const all = mode === 'blocks' ? [['blocks', bed]] : mode === 'write' ? [['write', ta]] : mode === 'preview' ? [['preview', pv]] : mode === 'split' ? [['write', ta], ['preview', pv]] : [];
  return all.filter(x => x[1] && x[1].clientHeight > 0);
}
const nsMax = el => Math.max(0, el.scrollHeight - el.clientHeight);
// remember the offsets of what is on screen now (the note whose editor is built: data-nid), under the view it is in
function nsCapture() {
  clearTimeout(NS.timer); if (NS.settling || typeof $ !== 'function') return;
  const st = nsLoad(), ed = $('#nt-ed'), id = ed && ed.dataset && ed.dataset.nid;
  if (id) for (const [k, el] of nsScrollers(nsMode())) {
    const y = Math.round(el.scrollTop), r = st.notes[id] || (st.notes[id] = { m: {}, t: 0 });
    if (y < 4) delete r.m[k]; else r.m[k] = [y, nsMax(el)];
    r.t = Date.now(); if (!Object.keys(r.m).length) delete st.notes[id];
  }
  const li = $('#nt-items'); if (li && li.clientHeight > 0) { const y = Math.round(li.scrollTop); st.list = y < 4 ? null : { sc: (li.dataset && li.dataset.sc) || '', p: [y, nsMax(li)] }; }
  nsFlush();
}
// leaving a view: the fraction of the note that was being read (null when it was at the top or nothing is shown)
function nsLeave() {
  nsCapture(); const first = nsScrollers(nsMode())[0]; if (!first) return null;
  const el = first[1], max = nsMax(el); return { f: max > 0 ? el.scrollTop / max : 0 };
}
// put the scroll offsets back, then hold them while the layout settles; give up the moment the person scrolls, clicks or types
function nsApply(want) { // want: { f } carries a fraction over to every shown scroller; { saved } is a function (view key) → [y, max] | null
  const els = nsScrollers(nsMode()).map(([k, el]) => ({ el, tgt: () => want.f != null ? Math.round(want.f * nsMax(el)) : nsTarget(want.saved ? want.saved(k) : null, nsMax(el)) }));
  if (typeof $ === 'function') { const li = $('#nt-items'); if (li && want.list) els.push({ el: li, tgt: () => nsTarget(want.list, nsMax(li)) }); }
  const run = ++NS.run; if (NS.off) { NS.off(); NS.off = null; }
  const step = () => { if (run !== NS.run) return; for (const x of els) { const t = x.tgt(); if (t > 0 && Math.abs(x.el.scrollTop - t) > 1) x.el.scrollTop = t; } };
  step(); if (!els.length) return;
  NS.settling = true; let ro = null, done = false;
  const end = () => { if (done) return; done = true; NS.settling = false; clearTimeout(tm); if (ro) ro.disconnect(); for (const ev of ['wheel', 'touchstart', 'keydown', 'pointerdown']) document.removeEventListener(ev, end, true); if (NS.off === end) NS.off = null; };
  const tm = setTimeout(end, 900); NS.off = end;
  for (const ev of ['wheel', 'touchstart', 'keydown', 'pointerdown']) document.addEventListener(ev, end, { capture: true, passive: true });
  if (typeof ResizeObserver === 'function') { ro = new ResizeObserver(() => { if (!done) step(); }); for (const x of els) { ro.observe(x.el); if (x.el.firstElementChild) ro.observe(x.el.firstElementChild); } }
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(() => { if (!done) step(); }));
}
// after the Notes page was built: restore this note's position in the view it opens in, and the list's
function nsAfterRender(n) {
  const st = nsLoad(); if (n) { st.last = n.id; nsFlush(); }
  const rec = n && st.notes[n.id], sc = ($('#nt-items') && $('#nt-items').dataset && $('#nt-items').dataset.sc) || '';
  const list = st.list && st.list.sc === sc && !U.nq ? st.list.p : null;
  if (rec || list) nsApply({ saved: k => (rec && rec.m[k]) || null, list });
}
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  document.addEventListener('scroll', e => { const t = e && e.target, id = t && t.id; if (id === 'n-bed' || id === 'n-ta' || id === 'n-pv' || id === 'nt-items') { if (NS.settling) return; clearTimeout(NS.timer); NS.timer = setTimeout(nsCapture, 250); } }, true);
  const leave = () => { nsCapture(); }; window.addEventListener('pagehide', leave); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') leave(); });
}
