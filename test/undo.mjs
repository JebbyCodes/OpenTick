// OpenTick 0.10 undo and redo (src/js/undo.js): the history of every text box, kept in the page because the browser's own is lost whenever code sets the text.
import assert from 'node:assert/strict';
import { makeApp, clock } from './harness.mjs';
const J = x => JSON.parse(JSON.stringify(x));
const tick = ms => { clock.t += ms; };
const fresh = () => { const A = makeApp(); A.__run("$('#modal'); $('#toast')"); A.els['#modal.on'] = false; return A; };

// a text box as the page sees it: its text, its caret, and the events a person causes
const box = (A, over = {}) => {
  const ta = { tagName: 'TEXTAREA', type: 'textarea', value: '', selectionStart: 0, selectionEnd: 0, readOnly: false, disabled: false, dataset: {}, closest: () => null, focus() {}, setSelectionRange(a, b) { this.selectionStart = a; this.selectionEnd = b; }, ...over };
  ta.dispatchEvent = ev => { A.fire(ev.type, {}, { target: ta, inputType: undefined }); return true; };
  return ta;
};
const type = (A, ta, text, inputType = 'insertText') => { for (const ch of text) { A.fire('beforeinput', {}, { target: ta, inputType }); const at = ta.selectionStart; ta.value = ta.value.slice(0, at) + ch + ta.value.slice(ta.selectionEnd); ta.selectionStart = ta.selectionEnd = at + 1; A.fire('input', {}, { target: ta, inputType }); } };
const back = (A, ta, n = 1) => { for (let i = 0; i < n; i++) { A.fire('beforeinput', {}, { target: ta, inputType: 'deleteContentBackward' }); const at = ta.selectionStart; if (!at) return; ta.value = ta.value.slice(0, at - 1) + ta.value.slice(at); ta.selectionStart = ta.selectionEnd = at - 1; A.fire('input', {}, { target: ta, inputType: 'deleteContentBackward' }); } };
const key = (A, ta, k, o = {}) => { let prevented = false; A.fire('keydown', {}, { key: k, ctrlKey: o.ctrl !== false, metaKey: false, altKey: false, shiftKey: !!o.shift, isComposing: false, defaultPrevented: false, preventDefault: () => { prevented = true; }, target: ta }); return prevented; };
const undo = (A, ta) => key(A, ta, 'z'), redo = (A, ta) => key(A, ta, 'z', { shift: true });
const put = (ta, v) => { ta.value = v; ta.selectionStart = ta.selectionEnd = v.length; }; // (what a browser does when code sets the text: the caret goes to the end)
const hist = (A, ta) => A.undoHist(ta);

/* ---------- 1. typing: a step is a stretch of typing without a pause ---------- */
{
  const A = fresh(), ta = box(A);
  type(A, ta, 'hello'); assert.equal(hist(A, ta).u.length, 1, 'five letters typed together are one step'); assert.equal(ta.value, 'hello');
  assert.ok(undo(A, ta), 'Ctrl+Z is taken (the browser’s own undo would lose track)'); assert.equal(ta.value, ''); assert.equal(hist(A, ta).r.length, 1);
  assert.ok(redo(A, ta)); assert.equal(ta.value, 'hello'); assert.equal(ta.selectionStart, 5, 'the caret is where it was after typing');
  undo(A, ta); assert.ok(key(A, ta, 'y'), 'Ctrl+Y redoes too'); assert.equal(ta.value, 'hello');
  tick(1500); type(A, ta, ' world'); assert.equal(hist(A, ta).u.length, 2, 'a pause starts a new step'); undo(A, ta); assert.equal(ta.value, 'hello'); undo(A, ta); assert.equal(ta.value, ''); undo(A, ta); assert.equal(ta.value, '', 'nothing more to undo'); redo(A, ta); redo(A, ta); assert.equal(ta.value, 'hello world'); redo(A, ta); assert.equal(ta.value, 'hello world');
  // deleting is its own kind of step, and a new edit forgets what could have been redone
  tick(1500); back(A, ta, 3); assert.equal(ta.value, 'hello wo'); assert.equal(hist(A, ta).u.length, 3, 'deleting after typing is a new step'); undo(A, ta); assert.equal(ta.value, 'hello world'); assert.equal(ta.selectionStart, 11, 'and the caret comes back with the text');
  tick(1500); type(A, ta, '!'); assert.equal(hist(A, ta).r.length, 0, 'typing after an undo ends the redo'); redo(A, ta); assert.equal(ta.value, 'hello world!');
  // a paste or a cut is one step on its own, never merged with the typing before it
  tick(1500); type(A, ta, 'AB', 'insertFromPaste'); assert.equal(hist(A, ta).u.length, 4 + 1, 'each paste is a step'); undo(A, ta); assert.equal(ta.value, 'hello world!A'); undo(A, ta); assert.equal(ta.value, 'hello world!');
  // selected text that is replaced comes back selected
  ta.value = 'one two three'; A.fire('beforeinput', {}, { target: ta, inputType: 'insertText' }); // (the program put this text in: the history starts again)
  ta.selectionStart = 4; ta.selectionEnd = 7; type(A, ta, 'X'); assert.equal(ta.value, 'one X three'); undo(A, ta); assert.equal(ta.value, 'one two three'); assert.deepEqual([ta.selectionStart, ta.selectionEnd], [4, 7], 'the replaced word is selected again');
}

/* ---------- 2. what code does to the text is a step too (the point of all this) ---------- */
{
  const A = fresh(), ta = box(A, { value: 'make this bold', selectionStart: 5, selectionEnd: 9 });
  type(A, ta, ''); A.mdFormat('bold', ta); assert.equal(ta.value, 'make **this** bold', 'the Bold button wrapped the word'); assert.ok(hist(A, ta).u.length >= 1);
  assert.ok(undo(A, ta)); assert.equal(ta.value, 'make this bold', 'Ctrl+Z takes the bold back (the browser alone would not)'); assert.deepEqual([ta.selectionStart, ta.selectionEnd], [5, 9], 'with the word still selected');
  redo(A, ta); assert.equal(ta.value, 'make **this** bold');
  // two format buttons in a row are two steps
  A.mdFormat('italic', ta); assert.match(ta.value, /\*\*\*this\*\*\*|\*\*\*\*this\*\*\*\*|\*\*\*this\*\*\*/); undo(A, ta); assert.equal(ta.value, 'make **this** bold'); undo(A, ta); assert.equal(ta.value, 'make this bold');
}

/* ---------- 3. a text that the program replaced is never undone into ---------- */
{
  const A = fresh(), ta = box(A);
  type(A, ta, 'note A text'); tick(1500); type(A, ta, ' more'); assert.equal(hist(A, ta).u.length, 2);
  put(ta, 'Note B, opened into the same box'); // another note is shown in the same text box
  undo(A, ta); assert.equal(ta.value, 'Note B, opened into the same box', 'Ctrl+Z does not put note A’s text into note B'); assert.equal(hist(A, ta).u.length, 0, 'the old steps are gone');
  tick(1500); type(A, ta, '!'); undo(A, ta); assert.equal(ta.value, 'Note B, opened into the same box', 'undo goes back to B’s own text'); redo(A, ta); assert.equal(ta.value, 'Note B, opened into the same box!');
  // the same when a sync wrote a newer text while the person was not typing
  tick(1500); put(ta, 'newer from sync'); A.fire('focusin', {}, { target: ta }); assert.equal(hist(A, ta).u.length, 0, 'focusing the box notices it too'); undo(A, ta); assert.equal(ta.value, 'newer from sync');
}

/* ---------- 4. the phone's undo, and the boxes it leaves alone ---------- */
{
  const A = fresh(), ta = box(A); type(A, ta, 'abc');
  let stopped = false; A.fire('beforeinput', {}, { target: ta, inputType: 'historyUndo', preventDefault: () => { stopped = true; } }); assert.ok(stopped, 'the system’s undo is replaced by ours'); assert.equal(ta.value, '');
  stopped = false; A.fire('beforeinput', {}, { target: ta, inputType: 'historyRedo', preventDefault: () => { stopped = true; } }); assert.ok(stopped); assert.equal(ta.value, 'abc');
  for (const [name, o] of [['the block editor’s own box', { closest: s => (s === '.bed' ? {} : null) }], ['a password', { type: 'password' }], ['a read-only box', { readOnly: true }], ['a disabled box', { disabled: true }], ['a box marked data-noundo', { dataset: { noundo: '' } }]]) {
    const x = box(A, o); type(A, x, 'zz'); assert.ok(!undo(A, x), name + ' keeps the browser’s behaviour'); assert.equal(x.value, 'zz');
  }
  // not a text box at all
  assert.ok(!key(A, { tagName: 'INPUT', value: 'x', dataset: {} }, 'z')); assert.ok(!key(A, { tagName: 'DIV', dataset: {} }, 'z')); assert.ok(!key(A, ta, 'z', { ctrl: false }), 'a plain z is just a letter');
  // Alt + Z, or while composing, is not ours
  let p = false; A.fire('keydown', {}, { key: 'z', ctrlKey: true, altKey: true, preventDefault: () => { p = true; }, target: ta }); assert.ok(!p); A.fire('keydown', {}, { key: 'z', ctrlKey: true, isComposing: true, preventDefault: () => { p = true; }, target: ta }); assert.ok(!p);
}

/* ---------- 5. memory: depth, size, nothing kept past the page ---------- */
{
  const A = fresh(), ta = box(A);
  for (let i = 0; i < 80; i++) type(A, ta, 'x', 'insertFromPaste'); assert.equal(hist(A, ta).u.length, 80); A.S.settings.notes.undoDepth = 50; type(A, ta, 'y', 'insertFromPaste'); assert.equal(hist(A, ta).u.length, 50, 'the depth setting caps the steps');
  const B = fresh(), big = box(B, { value: 'a'.repeat(1000000) }); B.fire('beforeinput', {}, { target: big, inputType: 'insertFromPaste' });
  for (let i = 0; i < 4; i++) { big.value = big.value + 'b'; big.selectionStart = big.selectionEnd = big.value.length; B.fire('input', {}, { target: big, inputType: 'insertFromPaste' }); }
  const total = hist(B, big).u.reduce((n, s) => n + s.v.length, 0); assert.ok(total <= 1500000, 'about 1.5 million characters at most, per box: ' + total); assert.ok(hist(B, big).u.length >= 1);
  assert.equal(A.__run('undoDepth()'), 50); A.S.settings.notes.undoDepth = 7; assert.equal(A.__run('undoDepth()'), 200, 'a value outside what is offered falls back');
  // it is in memory only
  const src = A.__run('undoRecord.toString() + undoRun.toString() + undoHist.toString()'); assert.ok(!/localStorage|fetch|S\.\w+\s*=/.test(src), 'nothing is stored or sent');
}

/* ---------- 6. the buttons ---------- */
{
  const A = fresh(), ta = box(A); A.els['#n-ta'] = ta; A.els['#n-ed'] = { classList: { contains: c => c === 'ed-write' } };
  const shown = []; A.__run("document.querySelectorAll = s => (/nundo|nredo/.test(s) ? globalThis.__btns : [])"); const mk = (act, f) => ({ dataset: { act, for: f }, hidden: false, disabled: true }); const bU = mk('nundo', '#n-ta'), bR = mk('nredo', '#n-ta'); const setBtns = list => { A.win.__b = list; A.__run('globalThis.__btns = window.__b'); }; setBtns([bU, bR]);
  const html = A.__run("undoBtns('#n-ta', 'h')"); assert.match(html, /data-act="nundo"/); assert.match(html, /data-act="nredo"/); assert.match(html, /aria-label="Undo"/); assert.match(html, /Ctrl\+Z/); assert.match(html, /Ctrl\+Shift\+Z/); assert.match(html, /disabled/, 'both start disabled: there is nothing to undo yet'); assert.match(html, /ud-h/); assert.match(A.__run("undoBtns('', 'n')"), /data-for=""/);
  A.__run('undoPaint()'); assert.equal(bU.disabled, true); assert.equal(bR.disabled, true);
  type(A, ta, 'hi'); A.__run('undoPaint()'); assert.equal(bU.disabled, false, 'something to undo'); assert.equal(bR.disabled, true);
  A.ACT.nundo(bU); assert.equal(ta.value, ''); A.__run('undoPaint()'); assert.equal(bU.disabled, true); assert.equal(bR.disabled, false, 'and now something to redo'); A.ACT.nredo(bR); assert.equal(ta.value, 'hi');
  // hidden when switched off in the settings, and in preview mode
  A.S.settings.notes.undoBtns = false; A.__run('undoPaint()'); assert.equal(bU.hidden, true); A.S.settings.notes.undoBtns = true; A.__run('undoPaint()'); assert.equal(bU.hidden, false);
  A.els['#n-ed'] = { classList: { contains: c => c === 'ed-preview' } }; A.__run('undoPaint()'); assert.equal(bU.hidden, true, 'nothing to undo while only the preview shows'); A.els['#n-ed'] = { classList: { contains: c => c === 'ed-write' } };
  // a button with no box (the note was closed) is hidden, not broken
  const bX = mk('nundo', '#gone'); setBtns([bX]); A.__run('undoPaint()'); assert.equal(bX.hidden, true); A.ACT.nundo(bX);
  // the block editor: the buttons drive its own history
  A.els['#n-ed'] = { classList: { contains: c => c === 'ed-blocks' } }; A.BE.cur = { o: { pre: 'n' }, undo: [1, 2, 3], redo: [] }; setBtns([bU, bR]); A.__run('undoPaint()'); assert.equal(bU.disabled, false); assert.equal(bR.disabled, true);
  A.__run('globalThis.__bu = null; bedUndo = function (i, r) { globalThis.__bu = [i.undo.length, r]; }'); A.ACT.nundo(bU); assert.deepEqual(J(A.__run('globalThis.__bu')), [3, false]); A.ACT.nredo(bR); assert.deepEqual(J(A.__run('globalThis.__bu')), [3, true]);
  A.BE.cur = null;
  // the editors have them where a mouse and a finger look
  const nh = A.__run('noteEditorHtml ? 1 : 0'); assert.ok(nh);
}

/* ---------- 7. the setting, the keys, the editors ---------- */
{
  const A = fresh();
  assert.deepEqual([A.S.settings.notes.undoBtns, A.S.settings.notes.undoDepth], [true, 200]); const m = A.migrate({ v: 1, tasks: [], notes: [], settings: { notes: { undoDepth: 7, undoBtns: 'x', group: true } } }).settings.notes; assert.deepEqual([m.undoBtns, m.undoDepth, m.group], [true, 200, true]);
  assert.deepEqual(J(A.migrate({ v: 1, tasks: [], notes: [], settings: { notes: { undoDepth: 500, undoBtns: false } } }).settings.notes).undoDepth, 500); assert.equal(A.migrate({ v: 1, tasks: [], notes: [], settings: { notes: { undoBtns: false } } }).settings.notes.undoBtns, false);
  assert.deepEqual(J(A.__run('PREF_SYNC.notes.only')), ['group'], 'undo options belong to the device: they are not synced');
  const h = A.__run('undoSettingsHtml()'); assert.match(h, /data-pf="notes\.undoBtns" checked/); assert.match(h, /data-pf="notes\.undoDepth"/); assert.match(h, /The last 200 steps/); assert.match(A.__run('tasksSettingsHtml ? 1 : 0') + '', /1/);
  // the shortcut list names them (they are the editor's own, so shown and fixed)
  const sk = J(A.__run("skAll().filter(s => s.id === 'undo' || s.id === 'redo').map(s => [s.id, s.keys, !!s.legacy, skCat(s)])")); assert.deepEqual(sk, [['undo', ['Mod+Z'], true, 'Editing'], ['redo', ['Mod+Shift+Z', 'Mod+Y'], true, 'Editing']]);
  assert.match(A.__run('skRowsHtml("")'), /Undo \(in a text box\)/);
  // Ctrl+Z in a box does not also trigger a window-wide shortcut
  assert.ok(A.__run("SK_EDITOR_OWN").includes('Mod+Z'));
  // the icons exist, and the editors draw the buttons
  assert.ok(A.__run("!!IC.undo && !!IC.redo")); const nt = J(A.__run("S.notes[0]")); assert.ok(nt);
  const ed = A.__run('noteEditorHtml(S.notes[0])'); assert.match(ed, /data-act="nundo" data-for="#n-ta"/); assert.equal((ed.match(/data-act="nundo"/g) || []).length, 2, 'one in the header, one in the tool row'); assert.match(ed, /ud-h/); assert.match(ed, /ud-t/);
  const tk = A.__run("notesHtml(Object.assign(S.tasks[0], { notes: '' }))"); A.U.nMode = 'write'; assert.match(A.__run("notesHtml(S.tasks[0])"), /ud-n/, 'a task’s notes have them next to the toolbar'); A.U.nMode = 'preview'; assert.ok(!/data-act="nundo"/.test(A.__run("notesHtml(S.tasks[0])")), 'but not in preview');
}
console.log('undo: ok');
process.exit(0);
