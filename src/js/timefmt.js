/* OpenTick timefmt: 12-hour / 24-hour time everywhere, and the time boxes in every form.
   The choice is S.settings.clock.h24 (kept under that name so older saved settings and synced preferences keep their meaning). Times are stored
   as 24-hour "HH:MM" in every case, so changing the setting never changes data, sync files or exports.
   Everything the app draws goes through fmtTime / fmtMin (core.js). The one thing that did not follow the setting is the browser's own time box
   (<input type="time">), which shows the time the way the computer's language does: 12-hour on a 24-hour setting and the other way round. So the
   app turns each of them into a text box that shows the time the way Settings says and understands what a person types ("3pm", "15:30", "930",
   "9:30 am"); its value is still "HH:MM" and it still sends input and change, so every form that reads it keeps working. A list of times (every
   quarter hour) drops down from it. Arrow up / down moves it by five minutes (an hour with Shift). */
const TF = { dl: null, seen: 0 };
function timeFmtSet(h24) {
  S.settings.clock.h24 = !!h24; save(); if (typeof clockPaint === 'function') clockPaint();
  if (typeof tfRepaint === 'function') tfRepaint();
  if (typeof render === 'function') render();
}
// a moment in time as "13 Dec, 3:05 PM" (or 15:05): the date the way the browser writes it, the time the way Settings says. o: { weekday, year }
function fmtStamp(t, o = {}) {
  const d = new Date(t); if (isNaN(d.getTime())) return '';
  let date = ''; try { date = d.toLocaleDateString([], { ...(o.weekday ? { weekday: 'short' } : {}), day: 'numeric', month: 'short', ...(o.year ? { year: 'numeric' } : {}) }); } catch (e) { date = ymd(d); }
  return date + ', ' + fmtMin(d.getHours() * 60 + d.getMinutes());
}
const tfNorm = v => { const s = String(v == null ? '' : v); if (!validHM(s)) return ''; const n = toMin(s); return pad(Math.floor(n / 60)) + ':' + pad(n % 60); };
const tfText = hm => (validHM(hm) ? fmtMin(toMin(hm)).replace(/ /g, ' ') : '');
// what a person typed -> "HH:MM", '' for nothing, null when it is not a time. `prev` (the time in the box before) decides am or pm when nothing says so.
function tfParse(raw, prev) {
  const s = String(raw == null ? '' : raw).trim().toLowerCase().replace(/[.\s]/g, '').replace(/^(\d{1,2})h(\d{2})?$/, (a, h, m) => h + ':' + (m || '00'));
  if (!s) return '';
  const m = s.match(/^(\d{1,2})(?::?(\d{2}))?(am|pm|a|p)?$/); if (!m) return null;
  let h = +m[1]; const mi = m[2] != null ? +m[2] : 0, ap = m[3] ? m[3][0] : ''; if (mi > 59) return null;
  if (ap) { if (h < 1 || h > 12) return null; h = (h % 12) + (ap === 'p' ? 12 : 0); }
  else {
    if (h > 23) return null;
    const lead0 = m[1].length === 2 && m[1][0] === '0';
    if (!clock24() && h >= 1 && h <= 11 && !lead0) { const pv = validHM(prev) ? toMin(prev) : -1; h = pv >= 0 ? (pv >= 720 ? h + 12 : h) : (h >= 7 ? h : h + 12); } // "3" after "2:00 PM" is 3 PM; with no time before it, 7 to 11 is the morning and 1 to 6 the afternoon
  }
  return pad(h) + ':' + pad(mi);
}
function tfList() { // the quarter-hour list the boxes drop down, written in the chosen format
  if (!document.body || !document.createElement) return null;
  if (!TF.dl) { TF.dl = document.createElement('datalist'); TF.dl.id = 'tf-dl'; document.body.appendChild(TF.dl); }
  const sig = clock24() ? '24' : '12'; if (TF.dl.dataset.sig !== sig) { TF.dl.dataset.sig = sig; TF.dl.innerHTML = Array.from({ length: 96 }, (_, i) => `<option value="${tfText(pad(Math.floor(i / 4)) + ':' + pad((i % 4) * 15))}"></option>`).join(''); }
  return TF.dl;
}
const tfSet = (el, text) => { const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value'); d.set.call(el, text); };
const tfGet = el => { const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value'); return d.get.call(el); };
function tfCommit(el) {
  const st = el._tf, p = tfParse(tfGet(el), st.hm);
  if (p === null) { tfSet(el, tfText(st.hm)); el.classList.add('tf-bad'); setTimeout(() => el.classList.remove('tf-bad'), 700); return; }
  const changed = p !== st.hm; st.hm = p; tfSet(el, tfText(p));
  if (changed) { st.emit = true; try { el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); } finally { st.emit = false; } }
}
function tfEnhance(el) {
  if (el._tf || !el.matches || !el.matches('input[type=time]')) return;
  const hm = tfNorm(el.value), st = el._tf = { hm, emit: false };
  el.type = 'text'; el.setAttribute('data-tf', ''); el.classList.add('tf'); el.size = 8; el.autocomplete = 'off'; el.spellcheck = false; el.maxLength = 9;
  el.setAttribute('inputmode', 'text'); el.setAttribute('placeholder', clock24() ? 'HH:MM' : 'h:mm AM'); const dl = tfList(); if (dl) el.setAttribute('list', dl.id);
  // the value other code reads and writes is always "HH:MM"; what is drawn in the box is the formatted time
  Object.defineProperty(el, 'value', { configurable: true, get() { return st.hm; }, set(v) { st.hm = tfNorm(v); tfSet(el, tfText(st.hm)); } });
  tfSet(el, tfText(hm));
  el.addEventListener('input', e => { if (st.emit) return; const t = e.inputType; if (!t || t === 'insertReplacementText') { tfCommit(el); return; } e.stopImmediatePropagation(); }, true); // keystrokes stay in the box until it is committed; a pick from the list commits at once
  el.addEventListener('change', e => { if (st.emit) return; e.stopImmediatePropagation(); tfCommit(el); }, true);
  el.addEventListener('keydown', e => {
    if (e.key === 'Enter') { tfCommit(el); return; }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault(); const p = tfParse(tfGet(el), st.hm), base = p ? toMin(p) : (e.key === 'ArrowUp' ? -5 : 0), step = (e.shiftKey ? 60 : 5) * (e.key === 'ArrowUp' ? 1 : -1);
      const n = (((base + step) % 1440) + 1440) % 1440; tfSet(el, tfText(pad(Math.floor(n / 60)) + ':' + pad(n % 60))); tfCommit(el);
    }
  });
  el.addEventListener('focus', () => { try { el.select(); } catch (err) { /* not selectable */ } });
}
function tfScan(root) {
  if (!root || !root.querySelectorAll) return;
  if (root.matches && root.matches('input[type=time]')) tfEnhance(root);
  root.querySelectorAll('input[type=time]').forEach(tfEnhance);
}
// the setting changed: every box written the new way
function tfRepaint() {
  if (typeof document === 'undefined' || !document.querySelectorAll) return;
  tfList();
  document.querySelectorAll('input[data-tf]').forEach(el => { if (el._tf) { tfSet(el, tfText(el._tf.hm)); el.setAttribute('placeholder', clock24() ? 'HH:MM' : 'h:mm AM'); } });
}
function tfStart() {
  if (typeof MutationObserver === 'undefined' || !document.body) return;
  tfScan(document.body);
  new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) tfScan(n); }).observe(document.body, { childList: true, subtree: true });
}
if (typeof document !== 'undefined' && document.addEventListener) { if (document.body) tfStart(); else document.addEventListener('DOMContentLoaded', tfStart); }
