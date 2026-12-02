/* Undo / redo for writing (0.10).
   Where there is a text box there is undo and redo: Ctrl/Cmd + Z, Ctrl/Cmd + Shift + Z (and Ctrl + Y), and buttons beside the notes editors.
   Two kinds of history live here:
     - the block editor of the notes ("Edit" mode) has had its own history since 0.8 (bed.js: bedSnap / bedUndo); the buttons only drive that one
     - every other textarea (the Markdown source of a note, a task's notes, the long text of an entry, anything typed in a window) gets a history of its own here.
       The browser's built-in undo cannot be relied on: the toolbar's Bold button, a list continued on Enter, a picked @mention and the like all set the text from
       code, which makes the browser forget everything before. So the history is kept here instead, one stack per text box, and the browser's undo is taken over (with a
       Ctrl + Z, a phone's "undo" gesture, the context menu).
   Rules that keep it safe:
     - a step is a stretch of typing (or of deleting) without a pause of a second, or one thing done from code (a format button, a paste, a cut, a drop)
     - when the text of a box has been replaced by the program (another note was opened into the same box, a sync brought a newer text), what is remembered no longer fits
       it: the history starts again rather than put an old text back into a new note (undoSync). Undo never touches a text box that is not the one in your hands.
     - at most S.settings.notes.undoDepth steps (200 unless changed) and about 1.5 million characters per box; nothing is stored anywhere: closing the window ends it
     - the block editor's own box (.bed) is left alone; a password box, a read-only box or one marked data-noundo is too
   Nothing here sends or stores anything; it is memory in this page only. */
const UN = { m: new WeakMap(), t: 0 };
const undoDepth = () => { const d = Math.round(+((S.settings && S.settings.notes) || {}).undoDepth); return d >= 20 && d <= 1000 ? d : 200; };
const undoBtnsOn = () => ((S.settings && S.settings.notes) || {}).undoBtns !== false;
const undoManaged = ta => !!ta && ta.tagName === 'TEXTAREA' && !ta.readOnly && !ta.disabled && ta.type !== 'password' && !(ta.dataset && ta.dataset.noundo !== undefined) && !(ta.closest && ta.closest('.bed'));
function undoHist(ta) {
  let h = UN.m.get(ta);
  if (!h) { h = { u: [], r: [], cur: { v: ta.value, a: ta.selectionStart || 0, b: ta.selectionEnd || 0 }, sel: null, t: 0, k: '', applying: false }; UN.m.set(ta, h); }
  return h;
}
// the history only fits the text it saw last: if the box holds something else now, the program replaced it, and the old steps would be wrong for it
function undoSync(ta, h) {
  if (h.cur.v === ta.value) return;
  h.u = []; h.r = []; h.cur = { v: ta.value, a: ta.selectionStart || 0, b: ta.selectionEnd || 0 }; h.sel = null; h.t = 0; h.k = '';
}
// code that is about to change a box (the Bold button...) says so first, so the step remembers where the caret was
function undoMark(ta) { if (!undoManaged(ta)) return; const h = undoHist(ta); undoSync(ta, h); h.cur.a = ta.selectionStart || 0; h.cur.b = ta.selectionEnd || 0; h.sel = null; h.k = ''; }
function undoTrim(h) {
  const max = undoDepth(); while (h.u.length > max) h.u.shift();
  let size = 0; for (const s of h.u) size += s.v.length; while (size > 1500000 && h.u.length > 1) size -= h.u.shift().v.length;
}
function undoRecord(ta, e) {
  const h = undoHist(ta); if (h.applying) return; const v = ta.value; if (v === h.cur.v) return;
  const type = (e && e.inputType) || '', kind = /^(?:insertText|insertCompositionText)$/.test(type) ? 'ins' : /^deleteContent(?:Backward|Forward)$/.test(type) ? 'del' : '', now = Date.now();
  const merge = kind && kind === h.k && now - h.t < 1000 && h.u.length;
  if (!merge) { const s = h.sel || [h.cur.a, h.cur.b]; h.u.push({ v: h.cur.v, a: s[0], b: s[1] }); undoTrim(h); }
  h.r = []; h.k = kind; h.t = now; h.sel = null; h.cur = { v, a: ta.selectionStart || 0, b: ta.selectionEnd || 0 };
}
function undoRun(ta, redo) {
  if (!undoManaged(ta)) return false;
  const h = undoHist(ta); undoSync(ta, h); const from = redo ? h.r : h.u, to = redo ? h.u : h.r, s = from.pop(); if (!s) return false;
  to.push({ v: h.cur.v, a: ta.selectionStart || 0, b: ta.selectionEnd || 0 });
  h.applying = true;
  try { ta.value = s.v; if (ta.setSelectionRange) ta.setSelectionRange(Math.min(s.a, s.v.length), Math.min(s.b, s.v.length)); h.cur = { v: ta.value, a: ta.selectionStart || 0, b: ta.selectionEnd || 0 }; h.k = ''; h.t = 0; h.sel = null; ta.dispatchEvent(new Event('input', { bubbles: true })); } // (the editor's own input handler stores the text, as it does for typing)
  finally { h.applying = false; }
  undoSoon(); return true;
}

/* ---------- the buttons ---------- */
// where a button's history lives: the block editor of a note, or a text box. f is the button's data-for ('#n-ta', '#x-ta', or '' for the task's notes)
function undoTarget(f) {
  const m = /^#([nx])-ta$/.exec(f || ''), ed = m ? $(`#${m[1]}-ed`) : null;
  if (m && ed && ed.classList.contains('ed-blocks') && BE.cur && BE.cur.o.pre === m[1]) return { be: BE.cur };
  const ta = f ? $(f) : $('textarea[data-f="notes"]'); return ta && ta.tagName === 'TEXTAREA' ? { ta, preview: !!(ed && ed.classList.contains('ed-preview')) } : null;
}
// where: 'h' the header of a note editor (a mouse and keyboard), 't' that editor's tool row (a finger: the header is crowded), 'n' a task's notes
const undoBtns = (target, where) => `<span class="ud ud-${where}" role="group" aria-label="Undo and redo"><button type="button" class="fmt" data-act="nundo" data-for="${esc(target)}" title="Undo (${SK_MAC ? '⌘' : 'Ctrl+'}Z)" aria-label="Undo" disabled>${ic('undo', 17)}</button><button type="button" class="fmt" data-act="nredo" data-for="${esc(target)}" title="Redo (${SK_MAC ? '⌘⇧Z' : 'Ctrl+Shift+Z'})" aria-label="Redo" disabled>${ic('redo', 17)}</button></span>`;
function undoPress(el, redo) {
  const t = undoTarget(el.dataset.for); if (!t) return;
  if (t.be) bedUndo(t.be, redo); else if (undoRun(t.ta, redo) && t.ta.focus) t.ta.focus();
  undoSoon();
}
// (the buttons' actions, ACT.nundo and ACT.nredo, are in main.js with the other editor buttons)
function undoPaint() {
  UN.t = 0; const bs = $$('[data-act=nundo],[data-act=nredo]'); if (!bs.length) return; const on = undoBtnsOn();
  for (const b of bs) {
    const t = undoTarget(b.dataset.for), redo = b.dataset.act === 'nredo'; let can = 0;
    if (t && t.be) can = (redo ? t.be.redo : t.be.undo).length; else if (t) { const h = undoHist(t.ta); undoSync(t.ta, h); can = (redo ? h.r : h.u).length; }
    b.hidden = !on || !t || !!t.preview; b.disabled = !can;
  }
}
const undoSoon = () => { if (!UN.t) UN.t = setTimeout(undoPaint, 30); };
// after the settings change: shorter histories are cut at once, and the buttons show or hide
function undoApply() { undoSoon(); }

/* ---------- Settings → General ---------- */
function undoSettingsHtml() {
  const n = S.settings.notes || {};
  return `<h4 class="mh">Writing</h4><div class="mrow tight"><label class="chkl"><input type="checkbox" data-pf="notes.undoBtns"${n.undoBtns !== false ? ' checked' : ''}> Show undo and redo buttons in the notes editors</label></div>`
    + `<div class="mrow tight"><label class="chkl"><input type="checkbox" data-pf="notes.autoList"${n.autoList !== false ? ' checked' : ''}> Continue a list when pressing Enter in the Markdown editors</label></div>`
    + `<div class="mrow tight"><label class="chkl"><input type="checkbox" data-pf="notes.spell"${n.spell !== false ? ' checked' : ''}> Check spelling in text boxes</label></div>`
    + `<div class="form"><label>Undo remembers<select data-pf="notes.undoDepth" data-pfn="1">${opts([[50, 'The last 50 steps'], [200, 'The last 200 steps'], [500, 'The last 500 steps'], [1000, 'The last 1000 steps']], undoDepth())}</select></label></div>`
    + `<p class="hint">Ctrl + Z undoes and Ctrl + Shift + Z (or Ctrl + Y) redoes in every text box, including after a formatting button. Nothing is saved: closing OpenTick forgets the steps.</p>`;
}

/* ---------- listening ---------- */
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  document.addEventListener('beforeinput', e => {
    const ta = e.target; if (!undoManaged(ta)) return; const h = undoHist(ta); undoSync(ta, h);
    if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') { e.preventDefault(); undoRun(ta, e.inputType === 'historyRedo'); return; }
    h.sel = [ta.selectionStart || 0, ta.selectionEnd || 0]; // the part of the text this edit replaces
  }, true);
  document.addEventListener('input', e => { if (undoManaged(e.target)) undoRecord(e.target, e); undoSoon(); });
  document.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.isComposing || e.altKey || !undoManaged(e.target)) return;
    const mod = SK_MAC ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey, k = String(e.key || '').toLowerCase(); if (!mod) return;
    if (k === 'z') { e.preventDefault(); undoRun(e.target, e.shiftKey); } else if (k === 'y' && !SK_MAC) { e.preventDefault(); undoRun(e.target, true); }
  }, true);
  document.addEventListener('focusin', e => {
    const t = e.target; if (undoManaged(t)) undoSync(t, undoHist(t)); undoSoon();
    if (t && t.tagName === 'TEXTAREA' && t.dataset) { const off = ((S.settings && S.settings.notes) || {}).spell === false; if (off) { t.spellcheck = false; t.dataset.nsp = '1'; } else if (t.dataset.nsp) { t.spellcheck = true; delete t.dataset.nsp; } } // (Settings → General → Writing: the browser decides when a text box is focused)
  });
  document.addEventListener('selectionchange', () => { // keeps "where the caret was" for steps made from code
    const ta = document.activeElement; if (!undoManaged(ta)) return; const h = UN.m.get(ta); if (h && h.cur.v === ta.value) { h.cur.a = ta.selectionStart || 0; h.cur.b = ta.selectionEnd || 0; }
  });
  document.addEventListener('click', undoSoon);
}
