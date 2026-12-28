// 0.11.0 quick-add keywords: where each word of a typed task sits (for the colours), the person's own keywords, and the safety of patterns they write.
import assert from 'node:assert/strict';
const eq = (a, b, m) => assert.equal(JSON.stringify(a), JSON.stringify(b), m); // (the app runs in its own realm, so compare by value)
import { makeApp } from './harness.mjs';

const A = makeApp({}), { parseQuick, kwNorm, kwWordNorm, kwSafeRegex, kwDue, kwMirrorHtml, kwPresets, kwSpansLines } = A;
const lists = [{ id: 'inbox', name: 'Inbox' }, { id: 'w', name: 'Work' }], ctx = { subjects: [{ id: 's1', name: 'Maths' }], contacts: [{ id: 'c1', name: 'Anna' }] };
const base = new Date(2026, 11, 14, 10, 0, 0); // Monday 14 December 2026
const P = (t, w) => parseQuick(t, lists, base, ctx, w);
const words = (t, o) => o.spans.map(s => `${s.kind}:${t.slice(s.s, s.e)}`);

/* ---------- 1. every recognised word is reported, at its true place in the text ---------- */
{
  const t = 'Pay rent tomorrow 5pm !high #bills ~Work every week for 30m @maths +anna /exam', o = P(t);
  eq(words(t, o).sort(), ['class:@maths', 'contact:+anna', 'date:tomorrow', 'dur:for 30m', 'kind:/exam', 'list:~Work', 'prio:!high', 'repeat:every week', 'tag:#bills', 'time:5pm'].sort());
  assert.equal(o.title, 'Pay rent');
  const t2 = '  Call mum at 9:30am next monday until 2027-01-31'; eq(words(t2, P(t2)).sort(), ['date:next monday', 'repeat:until 2027-01-31', 'time:at 9:30am']);
  const t3 = 'Plan  dec 25   daily café 日本語 !low'; eq(words(t3, P(t3)).sort(), ['date:dec 25', 'prio:!low', 'repeat:daily']);
  eq(P('Just a title').spans, [], 'plain words are not coloured');
  eq(P('').spans, []);
  // spans never overlap, never leave the text, and always point at real characters (also for odd spacing and emoji)
  for (const x of ['a #x #y  tomorrow  !high', '😀 buy 😀 tomorrow 5pm #🎉 #ok', '\ttab\t#x\t', 'every day every week', '#a#b #c', '!high!low !low']) {
    const r = P(x), s = [...r.spans].sort((a, b) => a.s - b.s);
    for (let i = 0; i < s.length; i++) { assert.ok(s[i].s >= 0 && s[i].e <= x.length && s[i].e > s[i].s, x); assert.ok(!/^\s|\s$/.test(x.slice(s[i].s, s[i].e)), 'a span has no stray space: ' + JSON.stringify(x)); if (i) assert.ok(s[i].s >= s[i - 1].e, 'no overlap in ' + x); }
  }
  // the title and every field are exactly what they were before spans existed (4000 sentences were compared against 0.10.4 when this was written)
  const o2 = P('Call mum tomorrow 1pm !high'); assert.equal(o2.title, 'Call mum'); assert.equal(o2.time, '13:00'); assert.equal(o2.priority, 3); assert.equal(o2.due, '2026-12-15');
}

/* ---------- 2. the coloured copy of the text lines up character for character ---------- */
{
  const strip = h => { let t = h, before; do { before = t; t = t.replace(/<[^>]+>/g, ''); } while (t !== before); // tags out until none is left,
    return t.replace(/&(lt|gt|amp|quot|#39);/g, (m, k) => ({ lt: '<', gt: '>', amp: '&', quot: '"', '#39': "'" })[k]); }; // then entities in one pass: nothing is decoded twice
  for (const t of ['Pay rent tomorrow 5pm !high #bills', 'a <b>bold</b> & "quoted" #x', '  two  spaces  #y  ', 'emoji 😀 #z tomorrow']) {
    assert.equal(strip(kwMirrorHtml(t, P(t).spans)), t, 'the copy shows exactly the text that was typed: ' + t);
  }
  assert.ok(!kwMirrorHtml('<img src=x onerror=alert(1)> #t', P('<img src=x onerror=alert(1)> #t').spans).includes('<img'), 'typed text is escaped');
  assert.ok(kwMirrorHtml('a\n', []).endsWith(' '), 'a trailing newline keeps its line');
  // a box with several lines (Add from text): each line is read on its own, after a list marker or checkbox
  const text = '- Pay rent tomorrow #bills\n[ ] Call mum !high\nplain'; const sp = kwSpansLines(text);
  eq(sp.map(s => `${s.kind}:${text.slice(s.s, s.e)}`), ['date:tomorrow', 'tag:#bills', 'prio:!high']);
}

/* ---------- 3. your own keywords ---------- */
{
  const w = kwPresets(); assert.ok(w.length >= 4 && w.every(x => kwWordNorm(x)), 'every example is itself valid');
  let o = P('Fix the bug urgent', w); assert.equal(o.priority, 3); assert.equal(o.due, '2026-12-14'); assert.equal(o.title, 'Fix the bug'); eq(words('Fix the bug urgent', o), ['custom:urgent']);
  o = P('Ask Sam wait', w); eq(o.tags, ['waiting']); assert.equal(o.title, 'Ask Sam');
  o = P('Essay hw: please', w); assert.equal(o.kind, 'homework'); assert.equal(o.due, '2026-12-15'); assert.equal(o.title, 'Essay please');
  o = P('Report eow', w); assert.equal(o.due, '2026-12-20', 'end of week (the Sunday)');
  o = P('Tidy quick', w); assert.equal(o.dur, 15);
  const hash = kwNorm({ words: [{ id: 'a', name: 'sprint', trig: { k: 'hash', t: 'sprint' }, set: { tags: ['work'], list: 'work', prio: 2, notes: 'Review at the sprint', due: '+3d', time: '09:30', repeat: 'weekly', cls: 'maths', contacts: ['anna'], cf: { ticket: 'ABC' } } }] }).words;
  o = P('Plan #sprint', hash); eq(o.tags, ['work']); assert.equal(o.listId, 'w'); assert.equal(o.priority, 2); assert.equal(o.notes, 'Review at the sprint'); assert.equal(o.due, '2026-12-17'); assert.equal(o.time, '09:30');
  assert.equal(o.repeat.unit, 'week'); assert.equal(o.subjectId, 's1'); eq(o.contactIds, ['c1']); eq(o.cf, { ticket: 'ABC' });
  eq(words('Plan #sprint', o), ['custom:#sprint'], 'the keyword is not also read as a tag');
  // each kind of trigger
  const mk = (k, t) => kwNorm({ words: [{ id: k + t, name: t, trig: { k, t }, set: { prio: 1 } }] }).words;
  assert.equal(P('x !rush', mk('bang', 'rush')).priority, 1); assert.equal(P('x /rush', mk('slash', 'rush')).priority, 1); assert.equal(P('x rush: y', mk('colon', 'rush')).priority, 1);
  assert.equal(P('x rush', mk('word', 'rush')).priority, 1); assert.equal(P('x rushed', mk('word', 'rush')).priority, 0, 'only the whole word');
  assert.equal(P('x RUSH', mk('word', 'rush')).priority, 1, 'any capitals'); assert.equal(P('x rush', mk('word', 'rush')).title, 'x');
  assert.equal(P('x ticket-42 y', mk('regex', 'ticket-\\d+')).priority, 1); assert.equal(P('x ticket-a y', mk('regex', 'ticket-\\d+')).priority, 0);
  // a keyword that is switched off does nothing; an explicit built-in word still works next to one
  const off = kwNorm({ words: [{ id: 'o', name: 'urgent', on: false, trig: { k: 'word', t: 'urgent' }, set: { prio: 3 } }] }).words; assert.equal(P('x urgent', off).priority, 0); assert.equal(P('x urgent', off).title, 'x urgent');
  assert.equal(P('x urgent !low', w).priority, 1, 'an explicit !low is the last word, so it wins over the keyword’s priority'); // (built-ins run after custom ones)
  // the person's words are used when none are passed explicitly (the real setting)
  A.S.settings.kw = kwNorm({ words: w }); assert.equal(A.parseQuick('t urgent', lists, base, ctx).priority, 3); A.S.settings.kw = kwNorm({ on: false, words: w }); assert.equal(A.parseQuick('t urgent', lists, base, ctx).priority, 0, 'switched off as a whole');
  A.S.settings.kw = kwNorm();
}

/* ---------- 4. what is saved is always clean ---------- */
{
  const n = kwNorm(null); eq(n, { on: true, legend: true, colors: {}, words: [] });
  const dirty = kwNorm({ on: 0, legend: false, colors: { date: '#ABCDEF', time: 'red', bogus: '#000000', tag: '#12345' }, words: [null, 5, {}, { trig: { k: 'word', t: 'ok' }, set: { prio: 9, due: 'someday', tags: ['#A b', ''], list: 'x'.repeat(500), kind: 'weird', repeat: 'hourly', dur: 99999, time: '25:00' } }, { id: 'dup', trig: { k: 'word', t: 'a' }, set: { prio: 1 } }, { id: 'dup', trig: { k: 'word', t: 'b' }, set: { prio: 2 } }, { trig: { k: 'word', t: 'has space' }, set: { prio: 1 } }] });
  assert.equal(dirty.on, true, 'on is only ever turned off by false'); assert.equal(dirty.legend, false); eq(dirty.colors, { date: '#abcdef' }, 'only real #rrggbb colours of known kinds');
  assert.equal(dirty.words.length, 2, 'invalid words dropped, duplicates by id dropped'); const ok = dirty.words.find(x => x.trig.t === 'ok');
  eq(ok.set, { tags: ['ab'], list: 'x'.repeat(80) }, 'out-of-range values are dropped, not kept: ' + JSON.stringify(ok.set));
  assert.equal(kwNorm({ words: Array.from({ length: 90 }, (_, i) => ({ id: 'w' + i, trig: { k: 'word', t: 'w' + i }, set: { prio: 1 } })) }).words.length, 60, 'at most 60 keywords');
  eq(kwNorm(kwNorm({ words: kwPresets() })), kwNorm({ words: kwPresets() }), 'normalising twice changes nothing');
  assert.ok(!('re' in kwNorm({ words: kwPresets() }).words[0]), 'nothing but plain data is stored (compiled patterns are kept elsewhere)');
  const raw = JSON.parse(JSON.stringify(A.S)); delete raw.settings.kw; const mig = A.migrate(raw); eq(mig.settings.kw, { on: true, legend: true, colors: {}, words: [] }, 'an older data file gets the defaults');
}

/* ---------- 5. dates a keyword can set ---------- */
{
  const d = s => kwDue(s, base);
  assert.equal(d('today'), '2026-12-14'); assert.equal(d('tomorrow'), '2026-12-15'); assert.equal(d('+3d'), '2026-12-17'); assert.equal(d('+2w'), '2026-12-28'); assert.equal(d('+1m'), '2027-01-14');
  assert.equal(d('next monday'), '2026-12-21'); assert.equal(d('friday'), '2026-12-18'); assert.equal(d('monday'), '2026-12-21', 'the same weekday means next week'); assert.equal(d('next week'), '2026-12-21');
  assert.equal(d('end of week'), '2026-12-20'); assert.equal(d('end of month'), '2026-12-31'); assert.equal(d('2027-02-03'), '2027-02-03'); assert.equal(d('someday'), null); assert.equal(d(''), null);
}

/* ---------- 6. a pattern you write cannot hang the app ---------- */
{
  for (const bad of ['(a+)+$', '(a|aa)+', '(a*)*b', '(.*a){10}', '(\\w+\\s?)*$', '(a|a)*', '(?<=x)y', '(?<n>a)\\k<n>', '(a)\\1', 'x'.repeat(121), '', '(', '[', 'a{1000000000}{2}']) assert.equal(kwSafeRegex(bad), null, 'refused: ' + bad);
  for (const good of ['ticket-\\d+', 'bug#\\d{1,5}', '(?:p|P)[0-3]', '[a-z]+-\\d+', '\\d{4}-w\\d\\d']) assert.equal(kwSafeRegex(good), good, 'allowed: ' + good);
  // even a pattern that passes is only ever run on the one sentence being typed, and quickly
  const w = kwNorm({ words: [{ id: 'r', name: 'r', trig: { k: 'regex', t: '[a-z]+-\\d+' }, set: { prio: 1 } }] }).words, long = ('abcdefgh-'.repeat(2000)).slice(0, 4000), t0 = Date.now();
  P(long, w); assert.ok(Date.now() - t0 < 500, 'a long sentence stays fast');
  assert.equal(kwWordNorm({ trig: { k: 'regex', t: '(a+)+$' }, set: { prio: 1 } }), null, 'an unsafe pattern never reaches the saved setting');
}
console.log('keyword tests passed (spans, mirror alignment, custom keywords, clean saving, due words, pattern safety)');
