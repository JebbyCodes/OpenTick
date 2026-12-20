/* OpenTick more sections for packs (0.11.0, pack format 6): the sections of the app that secnative.js did not offer, in the same table and by the same rules.
     focus      the Focus timer (running or not, mode, time left, the task it is for) and the sessions that were logged: read; start, pause, reset, skip, change the
                lengths, log a session
     calendar   what is on the calendar for the next month, merged from tasks, weekly slots, lessons and countdowns: read only (a calendar event IS one of those, so
                to change it a pack changes the task, slot, lesson or countdown itself)
     stats      numbers for today, the last 7 days, the last 30 days and all time (tasks done, focus minutes, habit check-ins): read only, numbers and nothing else
     history    what happened on this device (the kind of record, what was done, its title and when), newest first: read only; never the contents of a record
     boards     kanban boards: the name, the columns and how many cards each holds; rename a board and move a card to another column
     daysoff    the days off and the cancelled lessons of Classes: read, add, change, remove
     drawings   the drawings made in notes: their name, size and paper; with "read in full" also the picture (SVG) and the strokes; a pack can make and change them
     files      the names, kinds and sizes of attached files and what they are attached to: read only, never the bytes
     tags       the tags in use and their colours: read, add a coloured tag, rename, recolour
     settings   a SHORT allow-list of preferences (theme, time format, week start, date style, spacing, effects, sound, volume): read, change. Never keys, passwords, tokens,
                sync, backup, encryption, library account or diagnostics: those have no adapter, so nothing can name them
   Every field of every section below is a getter (and, where OpenTick really implements it, a setter), exactly like secnative.js: the capabilities a pack can ask
   for are made from that table, so what can be asked for and what really happens cannot drift apart. A section whose records are the app's own state (the timer, the
   settings) has no "records a pack made", so what it lets a pack change is always "any of your records" and is shown as wide.
   Nothing here is a permission: pkApi asks pkCan first, whatever called it. */
const smDay = d => ymd(d);
const smAddDays = (iso, n) => ymd(addDays(new Date(iso + 'T12:00:00'), n));
const smMins = v => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : 0);

/* ---------- Focus ---------- */
const FOCUS_TIMER = { id: 'timer' };
const fcSessions = () => (Array.isArray(S.pomo) ? S.pomo : []).slice(-200).reverse().map(p => ({ id: 's-' + p.ts, p }));
const fcToday = () => { const td = todayStr(), mine = (Array.isArray(S.pomo) ? S.pomo : []).filter(p => ymd(new Date(p.ts)) === td); return { n: mine.length, min: mine.reduce((a, p) => a + smMins(p.min), 0) }; };
const fcIsTimer = r => r === FOCUS_TIMER;
const fcRefreshPage = () => { if (typeof paintClock === 'function') paintClock(); if (typeof U !== 'undefined' && U.page === 'focus' && typeof renderMain === 'function') renderMain(); };
const fcDur = key => snF(key + '-minutes', key === 'focus' ? 'focus length (minutes)' : key === 'short' ? 'short break (minutes)' : 'long break (minutes)', 'number', r => (fcIsTimer(r) ? S.settings.pomo[key] : undefined),
  { set: (r, v) => { const n = snInt(v, 1, 180); if (!fcIsTimer(r) || n == null) return false; S.settings.pomo[key] = n; if (!P.run && P.mode === key) pSet(key); else fcRefreshPage(); return true; } });
snDef({ id: 'focus', name: 'Focus timer', noun: 'focus timer or session', plural: 'focus records', icon: 'timer', page: 'focus', allOnly: true, noDelete: true,
  list: () => [FOCUS_TIMER, ...fcSessions()], label: r => (fcIsTimer(r) ? 'Focus timer' : (r.p.min || 0) + ' min on ' + ymd(new Date(r.p.ts))),
  fields: [
    snF('title', 'name', 'text', r => (fcIsTimer(r) ? 'Focus timer' : 'Focus session'), { ro: true }),
    snF('state', 'timer state (ready, running, paused or waiting)', 'choice', r => (fcIsTimer(r) ? (P.run ? (pActive() ? 'running' : 'waiting') : P.left < P.total ? 'paused' : 'ready') : undefined), { ro: true }),
    snF('mode', 'timer mode (focus, short or long)', 'choice', r => (fcIsTimer(r) ? P.mode : undefined), { set: (r, v) => { if (!fcIsTimer(r) || !['focus', 'short', 'long'].includes(v)) return false; pSet(v); return true; } }),
    snF('seconds-left', 'seconds left', 'number', r => (fcIsTimer(r) ? Math.max(0, Math.round(P.left)) : undefined), { ro: true }),
    snF('total-seconds', 'length of this period (seconds)', 'number', r => (fcIsTimer(r) ? Math.round(P.total) : undefined), { ro: true }),
    snF('running', 'running (yes starts the timer, no pauses it)', 'yes/no', r => (fcIsTimer(r) ? !!P.run : undefined), { set: (r, v) => { if (!fcIsTimer(r) || typeof v !== 'boolean') return false; if (v !== !!P.run) pToggle(); return true; } }),
    snF('command', 'command (reset or skip)', 'choice', r => (fcIsTimer(r) ? '' : undefined), { set: (r, v) => { if (!fcIsTimer(r)) return false; if (v === 'reset') { pSet(P.mode); return true; } if (v === 'skip') { pSet(P.mode === 'focus' ? 'short' : 'focus'); return true; } return false; } }),
    snF('task', 'the task it is for', 'reference', r => { const id = fcIsTimer(r) ? P.task : r.p.task; return id ? 'tasks/' + id : null; }, { set: (r, v) => { if (!fcIsTimer(r)) return false; if (v == null || v === '') { P.task = ''; fcRefreshPage(); return true; } const id = snRefId(v, 'tasks'); if (!id || !getT(id)) return false; P.task = id; fcRefreshPage(); return true; } }),
    fcDur('focus'), fcDur('short'), fcDur('long'),
    snF('sessions-today', 'focus sessions today', 'number', r => (fcIsTimer(r) ? fcToday().n : undefined), { ro: true }),
    snF('minutes-today', 'focus minutes today', 'number', r => (fcIsTimer(r) ? fcToday().min : undefined), { ro: true }),
    snF('minutes', 'minutes (when logging a session)', 'number', r => (fcIsTimer(r) ? undefined : smMins(r.p.min)), { set: () => false }), // (given when a session is logged, never changed afterwards: set refuses)
    snF('date', 'date (when logging a session)', 'date', r => (fcIsTimer(r) ? undefined : ymd(new Date(r.p.ts))), { set: () => false }),
  ],
  make: d => {
    const min = snInt(d.minutes, 1, 600); if (min == null) snFail('A focus session needs its length in minutes (1 to 600).');
    const date = d.date == null || d.date === '' ? todayStr() : snDate(d.date); if (!date) snFail('The date must look like 2027-06-30.');
    const task = d.task ? snRefId(d.task, 'tasks') : ''; if (d.task && !(task && getT(task))) snFail('That task does not exist.');
    const ts = date === todayStr() ? Date.now() : new Date(date + 'T12:00:00').getTime(); S.pomo.push({ ts, min, task: task || null, src: 'pack' }); actFocus(min, task || null, ts); fcRefreshPage();
    return { id: 's-' + ts, p: S.pomo[S.pomo.length - 1] };
  },
  remove: r => { if (fcIsTimer(r)) snFail('The timer itself cannot be removed.'); S.pomo = S.pomo.filter(p => p !== r.p); }, // (used only to take back a session a pack logged)
});

/* ---------- Calendar (read only) ---------- */
// what is on the calendar between two dates (inclusive): tasks that are due, weekly slots, lessons (not the cancelled ones) and countdowns
function cmEvents(from, to) {
  const out = [], cap = 62; let n = 0; const add = (date, code, rec, kind, title, start, end, ref) => out.push({ id: date + '_' + code + '_' + rec.id, date, kind, title: String(title || '').slice(0, 200), start: start || '', end: end || '', ref });
  for (let d = from; d <= to && n < cap; d = smAddDays(d, 1), n++) {
    const dow = new Date(d + 'T12:00:00').getDay();
    for (const t of S.tasks) if (!t.deleted && !t.log && t.status === 'open' && t.due === d) add(d, 't', t, 'task', t.title, validHM(t.time || '') ? t.time : '', '', 'tasks/' + t.id);
    for (const s of S.slots) if ((s.days || []).includes(dow)) add(d, 's', s, 'slot', s.title, s.start, s.end, 'slots/' + s.id);
    if (typeof scDayLessons === 'function') for (const x of scDayLessons(new Date(d + 'T12:00:00'))) { const sub = S.school.find(r => r.k === 'subject' && r.id === x.l.subjectId); add(d, 'l', x.l, 'lesson', sub ? sub.name : 'Lesson', x.p.start, x.p.end, 'lessons/' + x.l.id); }
    for (const c of S.countdowns) if (!c.archived && c.date === d) add(d, 'c', c, 'countdown', c.name, c.time || '', '', 'countdowns/' + c.id);
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || String(a.start).localeCompare(String(b.start)) || a.title.localeCompare(b.title)).slice(0, 400);
}
snDef({ id: 'calendar', name: 'Calendar', noun: 'calendar event', plural: 'calendar events', icon: 'calendar', page: 'calendar',
  list: () => { const t = todayStr(); return cmEvents(t, smAddDays(t, 30)); },
  find: id => { const m = /^(\d{4}-\d\d-\d\d)_[tslc]_[\w-]{1,40}$/.exec(String(id || '')); return m ? cmEvents(m[1], m[1]).find(e => e.id === id) || null : null; },
  label: e => e.title + ' · ' + e.date,
  fields: [
    snF('title', 'title', 'text', e => e.title, { ro: true }), snF('date', 'date', 'date', e => e.date, { ro: true }),
    snF('start', 'starts', 'time', e => e.start, { ro: true }), snF('end', 'ends', 'time', e => e.end, { ro: true }),
    snF('kind', 'what it is (task, slot, lesson or countdown)', 'choice', e => e.kind, { ro: true }),
    snF('source', 'where it comes from', 'reference', e => e.ref, { ro: true }),
  ],
});

/* ---------- Statistics (read only) ---------- */
const stRange = days => { const t = todayStr(), from = days == null ? '' : smAddDays(t, -days); return d => (!from || d >= from) && d <= t; };
function stRec(id) {
  const spans = { today: [0, 'Today'], week: [6, 'Last 7 days'], month: [29, 'Last 30 days'], all: [null, 'All time'] }, sp = spans[id]; if (!sp) return null;
  const inR = stRange(sp[0]), at = ts => ymd(new Date(ts));
  const live = S.tasks.filter(t => !t.deleted && !t.log), done = live.filter(t => t.status === 'done' && t.doneAt && inR(at(t.doneAt))), td = todayStr();
  const pomo = (Array.isArray(S.pomo) ? S.pomo : []).filter(p => inR(at(p.ts)));
  let checks = 0; for (const h of S.habits) for (const k of Object.keys(h.log || {})) if (inR(k)) checks++;
  return { id, label: sp[1], done: done.length, focusMin: pomo.reduce((a, p) => a + smMins(p.min), 0), focusN: pomo.length, checks, open: live.filter(t => t.status === 'open').length, overdue: live.filter(t => t.status === 'open' && t.due && t.due < td).length };
}
snDef({ id: 'stats', name: 'Statistics', noun: 'statistics summary', plural: 'statistics summaries', icon: 'chart', page: 'stats', allOnly: true, noDelete: true,
  list: () => ['today', 'week', 'month', 'all'].map(stRec), find: id => stRec(String(id)), label: r => r.label,
  fields: [
    snF('title', 'period', 'text', r => r.label, { ro: true }), snF('tasks-done', 'tasks finished', 'number', r => r.done, { ro: true }),
    snF('tasks-open', 'tasks still open', 'number', r => r.open, { ro: true }), snF('tasks-overdue', 'tasks overdue', 'number', r => r.overdue, { ro: true }),
    snF('focus-minutes', 'focus minutes', 'number', r => r.focusMin, { ro: true }), snF('focus-sessions', 'focus sessions', 'number', r => r.focusN, { ro: true }),
    snF('habit-check-ins', 'habit check-ins', 'number', r => r.checks, { ro: true }),
  ],
});

/* ---------- History (read only) ---------- */
const hxRecs = () => (Array.isArray(S.history) ? S.history : []).slice(-300).reverse().map((e, i) => ({ id: 'h-' + e.t + '-' + i, e }));
snDef({ id: 'history', name: 'History', noun: 'history entry', plural: 'history entries', icon: 'history', page: 'history', allOnly: true, noDelete: true,
  list: hxRecs, label: r => String(r.e.n || r.e.a || 'Entry'),
  fields: [
    snF('title', 'what it was about', 'text', r => String(r.e.n || '').slice(0, 160), { ro: true }), snF('action', 'what was done', 'choice', r => String(r.e.a || ''), { ro: true }),
    snF('kind', 'kind of record', 'choice', r => String(r.e.k || ''), { ro: true }), snF('date', 'date', 'date', r => ymd(new Date(r.e.t)), { ro: true }),
    snF('time', 'time', 'time', r => { const d = new Date(r.e.t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }, { ro: true }),
  ],
});

/* ---------- Boards ---------- */
const bdCards = b => S.tasks.filter(t => !t.deleted && !t.log && t.kb && t.kb[b.id] !== undefined).length;
// "<task id>|<column name or id>": the card to move and where
function bdMove(b, v) {
  const m = /^([\w-]{1,40})\|(.{1,60})$/.exec(String(v == null ? '' : v)); if (!m) return false; const t = S.tasks.find(x => x.id === m[1] && !x.deleted && !x.log), col = b.cols.find(c => c.id === m[2] || c.name.toLowerCase() === m[2].trim().toLowerCase());
  if (!t || !col || !t.kb || t.kb[b.id] === undefined) return false; return kbMove(b, t, col.id) !== false;
}
snDef({ id: 'boards', name: 'Boards', noun: 'board', plural: 'boards', icon: 'kanban', page: 'tasks', allOnly: true, noDelete: true,
  list: () => S.boards.slice(), label: b => b.name || 'Board',
  fields: [
    snF('title', 'name', 'text', b => b.name || '', { set: (b, v) => { const t = snTxt(v, 80); if (!t) return false; b.name = t; return true; } }),
    snF('columns', 'columns', 'list', b => b.cols.map(c => c.name), { ro: true }), snF('cards', 'cards on the board', 'number', b => bdCards(b), { ro: true }),
    snF('move-card', 'move a card to another column (task id | column name; a card moved to a finished column is ticked off)', 'text', () => '', { set: (b, v) => bdMove(b, v) }),
  ],
});

/* ---------- Days off and cancelled lessons ---------- */
const doRecs = () => S.school.filter(r => r.k === 'off' || r.k === 'skip');
const doTitle = r => (r.k === 'off' ? r.label || 'Day off' : (() => { const l = S.school.find(x => x.k === 'lesson' && x.id === r.lessonId), s = l && S.school.find(x => x.k === 'subject' && x.id === l.subjectId); return (s ? s.name : 'Lesson') + ' cancelled'; })());
snDef({ id: 'daysoff', name: 'Days off and cancelled lessons', noun: 'day off or cancelled lesson', plural: 'days off and cancelled lessons', icon: 'calendar', page: 'calendar',
  list: doRecs, label: doTitle,
  fields: [
    snF('title', 'label', 'text', r => (r.k === 'off' ? r.label || '' : doTitle(r)), { set: (r, v) => { if (r.k !== 'off') return false; r.label = snTxt(v, 60); return true; } }),
    snF('kind', 'what it is (day-off or cancelled-lesson)', 'choice', r => (r.k === 'off' ? 'day-off' : 'cancelled-lesson'), { ro: true }),
    snF('from', 'first day', 'date', r => (r.k === 'off' ? r.from : undefined), { set: (r, v) => { const d = snDate(v); if (r.k !== 'off' || !d || (r.to && d > r.to)) return false; r.from = d; return true; } }),
    snF('to', 'last day (empty for one day)', 'date', r => (r.k === 'off' ? r.to || '' : undefined), { set: (r, v) => { if (r.k !== 'off') return false; if (v == null || v === '') { r.to = ''; return true; } const d = snDate(v); if (!d || d < r.from) return false; r.to = d === r.from ? '' : d; return true; } }),
    snF('lesson', 'the lesson (when cancelling one)', 'reference', r => (r.k === 'skip' ? 'lessons/' + r.lessonId : undefined), { set: () => false }), snF('date', 'the date of the cancelled lesson', 'date', r => (r.k === 'skip' ? r.date : undefined), { set: () => false }),
    snF('color', 'colour', 'color', r => (r.k === 'off' ? r.color || '' : undefined), { set: (r, v) => { if (r.k !== 'off') return false; const c = snColor(v); if (!c) return false; r.color = c; return true; } }),
  ],
  make: d => {
    if (d.lesson) { const id = snRefId(d.lesson, 'lessons'), date = snDate(d.date); if (!id || !S.school.some(x => x.k === 'lesson' && x.id === id)) snFail('That lesson does not exist.'); if (!date) snFail('A cancelled lesson needs its date, like 2027-06-30.'); const old = S.school.find(x => x.k === 'skip' && x.lessonId === id && x.date === date); if (old) return old; const r = { id: uid(), k: 'skip', lessonId: id, date }; S.school.push(r); return r; }
    const from = snDate(d.from), to = d.to ? snDate(d.to) : ''; if (!from) snFail('A day off needs its first day, like 2027-06-30.'); if (d.to && (!to || to < from)) snFail('The last day cannot be before the first.');
    const r = { id: uid(), k: 'off', from, to: to && to !== from ? to : '', label: snTxt(d.title, 60), color: snColor(d.color) || '' }; S.school.push(r); return r;
  },
  remove: r => { S.school = S.school.filter(x => x !== r); },
});

/* ---------- Files (read only, metadata) ---------- */
const flAll = () => { const out = []; for (const [t, list] of [['tasks', S.tasks.filter(x => !x.deleted)], ['notes', S.notes], ['slots', S.slots]]) for (const o of list) for (const f of (o.files || [])) if (f && /^[\w-]{1,40}$/.test(f.id || '')) out.push({ id: f.id, f, ref: t + '/' + o.id }); return out; };
snDef({ id: 'files', name: 'Attached files', noun: 'file', plural: 'files', icon: 'paperclip', page: 'tasks', allOnly: true, noDelete: true,
  list: flAll, label: r => r.f.name || 'File',
  fields: [
    snF('title', 'file name', 'text', r => String(r.f.name || '').slice(0, 200), { ro: true }), snF('type', 'kind (PDF, image, document …)', 'choice', r => (typeof fileKind === 'function' ? (FILE_KINDS[fileKind(r.f)] || FILE_KINDS.other)[0] : ''), { ro: true }),
    snF('size', 'size in bytes', 'number', r => smMins(r.f.size), { ro: true }), snF('added', 'added on', 'date', r => (r.f.added ? ymd(new Date(r.f.added)) : null), { ro: true }),
    snF('attached-to', 'what it is attached to', 'reference', r => r.ref, { ro: true }),
  ],
});

/* ---------- Tags ---------- */
const tgName = v => String(v == null ? '' : v).trim().toLowerCase().replace(/^#+/, '').replace(/[\s,#]+/g, '-');
const tgOk = n => /^[\w-]{1,40}$/.test(n);
function tgAll() {
  const uses = new Map(), bump = n => { if (tgOk(n)) uses.set(n, (uses.get(n) || 0) + 1); };
  for (const o of [...S.tasks.filter(t => !t.deleted && !t.log), ...S.notes, ...S.contacts, ...S.templates]) for (const g of (o.tags || [])) bump(String(g));
  for (const r of S.tags) if (tgOk(r.name) && !uses.has(r.name)) uses.set(r.name, 0);
  return [...uses.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([name, n]) => ({ id: 'tag-' + name, name, n }));
}
snDef({ id: 'tags', name: 'Tags', noun: 'tag', plural: 'tags', icon: 'tag', page: 'tasks', allOnly: true,
  list: tgAll, find: id => tgAll().find(r => r.id === id) || null, label: r => '#' + r.name,
  fields: [
    snF('title', 'name', 'text', r => r.name, { set: (r, v) => { const to = tgName(v); if (!tgOk(to) || (to !== r.name && tgAll().some(x => x.name === to))) return false; if (to !== r.name) { renameTag(r.name, to); r.name = to; r.id = 'tag-' + to; } return true; } }),
    snF('color', 'colour', 'color', r => tagColor(r.name) || '', { set: (r, v) => { if (v == null || v === '') { setTagColor(r.name, ''); return true; } const c = snColor(v); if (!c) return false; setTagColor(r.name, c); return true; } }),
    snF('uses', 'how many things use it', 'number', r => r.n, { ro: true }),
  ],
  make: d => { const n = tgName(d.title), c = snColor(d.color); if (!tgOk(n)) snFail('A tag needs a name of letters, numbers, - or _ (up to 40).'); if (!c) snFail('A new tag needs a colour like #4772fa (a tag with no colour only exists when something uses it).'); if (tgAll().some(x => x.name === n)) snFail('That tag already exists.'); setTagColor(n, c); return { id: 'tag-' + n, name: n, n: 0 }; },
  remove: r => { setTagColor(r.name, ''); }, // (only the colour: the tag stays on whatever carries it; used to take back a tag a pack added)
});

/* ---------- Drawings ---------- */
// What a pack sees of a drawing: its name, size and paper (the summary), and, only with "read in full", the picture itself (SVG) and the strokes. It can make drawings from strokes or an SVG, and a note can show one by
// holding the line ![name](ot-drawing:<id>) (the "markdown" field has it ready). A drawing a pack makes is marked as the pack's, so it is not offered for clean-up as "unused".
const drNoteOf = d => { const n = S.notes.find(x => drRefs(x.body).includes(d.id)); return n ? 'notes/' + n.id : ''; };
const drLimit = () => drC();
snDef({ id: 'drawings', name: 'Drawings', noun: 'drawing', plural: 'drawings', icon: 'dw-pen', page: 'notes',
  list: () => S.drawings.slice(), label: d => d.name || 'Drawing',
  fields: [
    snF('title', 'name', 'text', d => d.name || '', { set: (d, v) => { d.name = snTxt(v, 80); d.updated = Date.now(); return true; } }),
    snF('width', 'width of the page (16 to 8000)', 'number', d => d.w, { set: (d, v) => { const n = snInt(v, 16, 8000); if (n == null) return false; d.w = n; d.updated = Date.now(); return true; } }),
    snF('height', 'height of the page (16 to 8000)', 'number', d => d.h, { set: (d, v) => { const n = snInt(v, 16, 8000); if (n == null) return false; d.h = n; d.updated = Date.now(); return true; } }),
    snF('paper', 'paper colour (empty for none)', 'color', d => d.paper || '', { set: (d, v) => { if (v == null || v === '') { d.paper = ''; d.updated = Date.now(); return true; } const c = snColor(v); if (!c) return false; d.paper = c; d.updated = Date.now(); return true; } }),
    snF('background', 'lines on the paper (plain, grid, lines or dots)', 'choice', d => d.bg, { set: (d, v) => { if (!drC().BGS.includes(v)) return false; d.bg = v; d.updated = Date.now(); return true; } }),
    snF('strokes', 'how many strokes it has', 'number', d => d.strokes.length, { ro: true }),
    snF('updated', 'last changed on', 'date', d => (d.updated ? ymd(new Date(d.updated)) : null), { ro: true }),
    snF('shown-in', 'the note that shows it', 'reference', d => drNoteOf(d) || undefined, { ro: true }),
    snF('markdown', 'the line that shows it in a note', 'text', d => '![' + (d.name || 'Drawing').replace(/[\[\]\n]/g, ' ') + '](ot-drawing:' + d.id + ')', { ro: true }),
    snF('svg', 'the picture as an SVG file', 'text', d => drToSvg(d), { detail: true, set: (d, v) => { const n = drFromSvg(String(v == null ? '' : v).slice(0, 900000), d.name); if (!n) return false; d.strokes = n.strokes; d.w = n.w; d.h = n.h; d.bg = n.bg; d.paper = n.paper; if (n.img) { d.img = n.img; d.lock = true; } else { delete d.img; delete d.lock; } d.updated = Date.now(); return true; } }),
    snF('strokes-json', 'the strokes, as JSON (pen, shapes and text; up to 400 strokes from a pack)', 'text', d => JSON.stringify(d.strokes), { detail: true, set: (d, v) => { let a; try { a = JSON.parse(String(v == null ? '' : v)); } catch (e) { return false; } if (!Array.isArray(a)) return false; const L = drLimit(), s = drClean(a, { strokes: L.PACK_STROKES, nums: L.PACK_NUMS }); if (!s || (a.length && !s.length)) return false; d.strokes = s; d.updated = Date.now(); return true; } }),
  ],
  make: d => {
    const L = drLimit(), w = d.width == null ? 1200 : snInt(d.width, 16, 8000), h = d.height == null ? 800 : snInt(d.height, 16, 8000); if (w == null || h == null) snFail('A drawing is 16 to 8000 wide and high.');
    const bg = d.background == null ? 'plain' : d.background; if (!L.BGS.includes(bg)) snFail('The lines on the paper are plain, grid, lines or dots.');
    let paper = '#ffffff'; if (d.paper === '') paper = ''; else if (d.paper != null) { paper = snColor(d.paper); if (!paper) snFail('The paper is a colour like #fffbe6 (or empty for none).'); }
    let rec;
    if (d.svg) { rec = drFromSvg(String(d.svg).slice(0, 900000), snTxt(d.title, 80)); if (!rec) snFail('That is not an SVG picture OpenTick can use.'); if (d.width != null) rec.w = w; if (d.height != null) rec.h = h; if (d.paper != null) rec.paper = paper; if (d.background != null) rec.bg = bg; }
    else { let strokes = []; if (d['strokes-json']) { let a; try { a = JSON.parse(String(d['strokes-json'])); } catch (e) { snFail('The strokes are not valid JSON.'); } strokes = Array.isArray(a) ? drClean(a, { strokes: L.PACK_STROKES, nums: L.PACK_NUMS }) : null; if (!strokes) snFail('The strokes have to be a list.'); } rec = drNew({ name: snTxt(d.title, 80), w, h, bg, paper, strokes }); }
    if (d.title) rec.name = snTxt(d.title, 80); rec.from = { t: 'pack', id: '' }; drAdd(rec); return rec;
  },
  remove: d => { drRemove(d.id); },
});

/* ---------- Settings: a short allow-list ---------- */
// key -> { name, type, get, set(v) -> bool }. Nothing else about the app's settings has a name here, so nothing else can be asked for.
const STG = {};
const stgDef = (key, name, type, get, set) => { STG[key] = { key, name, type, get, set }; };
const stgChoice = (path, list) => v => list.includes(v) && (prefSet(path, v), true);
stgDef('theme', 'colour theme (the name of a built-in theme)', 'choice', () => S.settings.theme, v => { if (!THEMES.some(t => t[0] === v)) return false; prefSet('theme', v); applyTheme(); if (typeof pkstTheme === 'function') pkstTheme(v); return true; });
stgDef('time-format', 'time format (12 or 24)', 'choice', () => (S.settings.clock.h24 ? '24' : '12'), v => { if (v !== '12' && v !== '24') return false; timeFmtSet(v === '24'); return true; });
stgDef('week-start', 'week starts on (monday, sunday or saturday)', 'choice', () => ({ 1: 'monday', 0: 'sunday', 6: 'saturday' })[+S.settings.weekStart] || 'monday', v => { const n = { monday: 1, sunday: 0, saturday: 6 }[v]; if (n == null) return false; prefSet('weekStart', n); if (typeof render === 'function') render(); return true; });
stgDef('date-style', 'date style (mdy, dmy or iso)', 'choice', () => S.settings.dateFmt, stgChoice('dateFmt', ['mdy', 'dmy', 'iso']));
stgDef('spacing', 'spacing (roomy, standard or compact)', 'choice', () => S.settings.ui.density, stgChoice('ui.density', ['roomy', 'standard', 'compact']));
stgDef('reduce-effects', 'reduce transparency and background effects', 'yes/no', () => !!S.settings.a11y.notrans, v => { if (typeof v !== 'boolean') return false; prefSet('a11y.notrans', v); return true; });
stgDef('sound', 'sounds on', 'yes/no', () => !!S.settings.sound.on, v => { if (typeof v !== 'boolean') return false; prefSet('sound.on', v); return true; });
stgDef('volume', 'sound volume (0 to 100)', 'number', () => Math.round((S.settings.sound.vol == null ? 0.7 : S.settings.sound.vol) * 100), v => { const n = snInt(v, 0, 100); if (n == null) return false; prefSet('sound.vol', n / 100); return true; });
const STG_REC = { id: 'app' };
// a copy of the allow-listed values, and putting them back (what Undo does for a settings change)
const stgSnap = () => Object.fromEntries(Object.values(STG).map(s => [s.key, s.get()]));
function stgRestore(snap, after) { let n = 0; for (const s of Object.values(STG)) if (snap[s.key] !== undefined && after && after[s.key] === s.get() && snap[s.key] !== after[s.key]) { try { if (s.set(snap[s.key])) n++; } catch (e) { /* leave it */ } } if (n && typeof save === 'function') save(); return n; } // (returns how many it put back)
snDef({ id: 'settings', name: 'Settings', noun: 'setting', plural: 'settings', icon: 'settings', page: 'settings', allOnly: true, noDelete: true,
  list: () => [STG_REC], label: () => 'Appearance, time and sound', find: id => (id === 'app' ? STG_REC : null),
  fields: [snF('title', 'name', 'text', () => 'Settings', { ro: true }), ...Object.values(STG).map(s => snF(s.key, s.name, s.type, () => s.get(), { set: (r, v) => !!s.set(v) }))],
});

/* ---------- which packs need format 6 because of these sections ---------- */
// A pack that names one of the sections above (in a permission, an action, a related panel, a reference field or a keep-in-step rule) is format 6: an OpenTick from before 0.11
// does not know them, and would otherwise add the pack and quietly leave that part out. (A function declaration: packFormatNeeded can be asked while core.js is loading.)
function sm6Uses(pack) {
  const re = /^(focus|calendar|stats|history|boards|daysoff|drawings|files|tags|settings)$/, hit = t => re.test(String(t == null ? '' : t));
  if (!pack) return false;
  if (pack.permissions && Array.isArray(pack.permissions.sections) && pack.permissions.sections.some(x => hit(x && x.id))) return true;
  return (pack.sections || []).some(s => (s.fields || []).some(f => f && f.type === 'reference' && f.ref && hit(f.ref.to)) || (s.actions || []).some(a => a && hit(a.target)) || (s.related || []).some(r => r && hit(r.target)) || (s.sync || []).some(y => y && hit(y.from)));
}
// (registered in packjs.js, after the list of format 6 parts exists)
