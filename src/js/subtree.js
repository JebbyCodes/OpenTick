/* OpenTick subtree (0.11): the sub-tasks of a task shown as a small tree under it, in every list of tasks (the lists, Today, a project, search, the Matrix).
   A task that has sub-tasks gets a "▸ 1/3" button; it opens the sub-tasks right below the task, joined to it with parent-and-child lines, each with its own tick box
   (the task panel still has the full editor). Settings → Tasks & input → Sub-tasks chooses whether they start open, closed, or are not shown under the task at all.
   What is open is a view choice, kept on this device: S.settings.ui.subOpen = { <task id>: true | false } over the default ui.subDefault ('open' | 'closed' | 'never').
   Function declarations: views.js draws rows through them. */
function subDefault() { const u = (typeof S !== 'undefined' && S.settings && S.settings.ui) || {}; return u.subDefault === 'open' ? 'open' : u.subDefault === 'never' ? 'never' : 'closed'; }
function subIsOpen(t) {
  if (!t || !t.subtasks || !t.subtasks.length) return false; const d = subDefault(); if (d === 'never') return false;
  const o = S.settings.ui.subOpen; if (o && typeof o === 'object' && typeof o[t.id] === 'boolean') return o[t.id]; return d === 'open';
}
// the badge on the task's line: the count, and (when sub-tasks can be shown) the button that opens them
function subBadge(t, done) {
  const n = t.subtasks.length, label = `${done} of ${n} sub-tasks done`;
  if (subDefault() === 'never') return `<span title="${esc(label)}">${ic('list', 12)} ${done}/${n}</span>`;
  const open = subIsOpen(t);
  return `<button type="button" class="subb${open ? ' on' : ''}" data-act="subx" data-id="${esc(t.id)}" aria-expanded="${open}" aria-controls="sub-${esc(t.id)}" title="${open ? 'Hide' : 'Show'} the sub-tasks (${esc(label)})" aria-label="${open ? 'Hide' : 'Show'} sub-tasks, ${esc(label)}"><span class="subc">${ic('chevron-right', 12)}</span>${ic('list', 12)} ${done}/${n}</button>`;
}
// the tree itself: a block after the task's row
function subTreeHtml(t) {
  if (!subIsOpen(t)) return '';
  return `<div class="subtree" id="sub-${esc(t.id)}" role="group" aria-label="Sub-tasks of ${esc(t.title)}">${t.subtasks.map(s => `<div class="subnode${s.done ? ' fin' : ''}"><button type="button" class="chk sm${s.done ? ' on' : ''}" data-act="subtick" data-id="${esc(t.id)}" data-sid="${esc(s.id)}" role="checkbox" aria-checked="${!!s.done}" aria-label="${esc(s.title || 'Sub-task')}">${s.done ? ic('check', 11) : ''}</button><span class="subt" data-act="open" data-id="${esc(t.id)}">${esc(s.title || 'Untitled sub-task')}</span>${s.start || s.due ? `<small class="sd">${esc(s.start && s.due ? fmtDate(s.start) + ' – ' + fmtDate(s.due) : fmtDate(s.start || s.due))}</small>` : ''}</div>`).join('')}</div>`;
}
function subSetOpen(t, on) {
  const u = S.settings.ui, o = u.subOpen && typeof u.subOpen === 'object' ? u.subOpen : (u.subOpen = {}), d = subDefault() === 'open';
  if (on === d) delete o[t.id]; else o[t.id] = on; // (only what differs from the default is remembered)
  const ids = Object.keys(o); if (ids.length > 400) for (const k of ids.slice(0, ids.length - 400)) delete o[k]; save();
}
const SUB_ACT = {
  subx: el => { const t = getT(el.dataset.id); if (!t) return; subSetOpen(t, !subIsOpen(t)); renderMain(); const b = $(`[data-act="subx"][data-id="${CSS.escape(t.id)}"]`); if (b) b.focus(); },
  subtick: el => {
    const t = getT(el.dataset.id), s = t && t.subtasks.find(x => x.id === el.dataset.sid); if (!s) return; s.done = !s.done; sfx(s.done ? 'tick' : 'undo'); save(); refresh();
    const b = $(`[data-act="subtick"][data-sid="${CSS.escape(s.id)}"]`); if (b) b.focus();
  },
};
// open or close every sub-task list that is on screen (Settings and the context menu use it)
function subAll(on) { const u = S.settings.ui; u.subOpen = {}; u.subDefault = on ? 'open' : 'closed'; save(); renderMain(); }

SET_REG.push(() => setPanel({
  tab: 'input', id: 'sub', order: 30, title: 'Sub-tasks',
  html: () => `<div class="form"><label>Under their task in lists<select data-subdef>${[['closed', 'Closed (open one with its arrow)'], ['open', 'Open'], ['never', 'Not shown (only the count)']].map(([v, n]) => `<option value="${v}"${subDefault() === v ? ' selected' : ''}>${n}</option>`).join('')}</select></label></div><p class="hint">A task with sub-tasks has an arrow beside its count. Open it to see the sub-tasks joined to the task with lines, and tick them there. The choices you make per task are kept on this device.</p>`,
  onChange(e) { if (e.target.dataset && 'subdef' in e.target.dataset) { const u = S.settings.ui; u.subDefault = e.target.value; u.subOpen = {}; save(); renderMain(); return true; } return false; },
}));
