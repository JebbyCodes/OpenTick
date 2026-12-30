/* OpenTick custom themes: import a .css (or .json) file, or paste CSS, and use it like a built-in theme.
   A theme is a set of CSS variables (--bg, --text, --acc, …) and may carry any extra rules. Everything is scoped to
   `html:root[data-custom="<id>"]`, so a theme only ever affects the app while it is selected, and a broken file cannot
   leak into the other themes. Imported CSS is sanitised: @import, scripts and remote url()s are dropped.
   Themes live in this device's settings (like the built-in choice), not in the synced data. */

// the variables every theme is expected to define (the rest of the app is built from these)
const THEME_VARS = [
  ['--bg', 'Page background'], ['--side', 'Sidebar and panels'], ['--text', 'Main text'], ['--muted', 'Secondary text'], ['--line', 'Borders'],
  ['--hover', 'Hover background'], ['--sel', 'Selected row'], ['--acc', 'Accent colour'], ['--on-acc', 'Text on the accent'], ['--red', 'Overdue / danger'],
  ['--p1', 'Low priority'], ['--p2', 'Medium priority'], ['--p3', 'High priority'], ['--card', 'Cards and blocks'], ['--shadow', 'Shadow of dialogs'],
];
const THEME_MAX = 200 * 1024;
const themeSlug = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'theme';
const customThemes = () => (S.settings && Array.isArray(S.settings.customThemes) ? S.settings.customThemes : []);
const customTheme = id => customThemes().find(c => c.id === id) || null;

// remove what must never run or load from imported CSS (everything else is kept as written)
// Two steps, repeated until neither changes anything: themeTokens writes the text in a form that can only be read one way, and themeRules takes out what is
// not allowed. Taking something out can join its neighbours into something new (u</style>rl( ), hence the repeats; CSS that is still changing after eight
// rounds was built to get past this, and nothing of it is used. The result has no comments left to remove: a caller must not strip any more, which could join words.
function themeClean(css) {
  let out = String(css);
  for (let round = 0; round < 8; round++) {
    const read = themeTokens(out), next = themeRules(read);
    if (read === out && next === out) return out;
    out = next;
  }
  return '';
}
function themeRules(css) {
  let out = themeDropCalls(css)
    .replace(/@import\b[^;]*;?/gi, '').replace(/@charset\b[^;]*;?/gi, '').replace(/@namespace\b[^;]*;?/gi, '')
    .replace(/expression\s*\(/gi, 'x(').replace(/javascript\s*:/gi, '').replace(/-moz-binding\s*:[^;}]*/gi, '').replace(/behavior\s*:[^;}]*/gi, '');
  for (let i = 0; i < 8; i++) { const less = out.replace(/<\/?style[^<>]*>?/gi, ''); if (less === out) break; out = less; } // (one tag can hide inside another)
  return out;
}
// the other ways to ask for a picture (image-set(), cross-fade(), src(), element(), paint()): the whole call, brackets and all, becomes "none"
function themeDropCalls(css) {
  const re = /(?:^|[^\w-])((?:-webkit-)?image-set|cross-fade|src|element|paint)\s*\(/gi; let out = '', last = 0, m;
  while ((m = re.exec(css))) {
    const start = m.index + m[0].length - m[1].length - (m[0].match(/\s*\($/)[0].length), open = m.index + m[0].length;
    let d = 1, j = open, q = ''; for (; j < css.length && d; j++) { const c = css[j]; if (q) { if (c === '\\') j++; else if (c === q) q = ''; } else if (c === '"' || c === "'") q = c; else if (c === '(') d++; else if (c === ')') d--; }
    out += css.slice(last, start) + 'none'; last = j; re.lastIndex = j;
  }
  return out + css.slice(last);
}
// Reads CSS the way a browser does (comments, strings, names with their escapes, url( ) as one piece) and writes it back so that there is only one way to read it:
//  • outside strings an escape (u\72l( is url( ) becomes the letter it stands for, and any other escape is dropped; inside a string, as in content:"\201C", it stays
//  • every string is closed; one broken by the end of a line, which the browser ignores anyway, becomes empty
//  • a comment is removed, or left empty (/**/) where removing it would join the words on either side
//  • url( ) is kept only for inline data and #fragments; any other address, or anything odd between the brackets, becomes "none"
// So text inside a string is never taken for code, and code cannot hide behind a quote that the browser does not treat as one.
function themeTokens(text) {
  const css = String(text).replace(/\r\n?|\f/g, '\n').replace(/\0/g, '\ufffd'), n = css.length; // (to the browser every kind of line break ends a string)
  const name = /[\w\-\u0080-\uffff]/, gap = /[\s{};,]/;
  const space = at => { while (css[at] === ' ' || css[at] === '\t' || css[at] === '\n') at++; return at; };
  const string = at => { // the string that starts at `at`: where it ends, and how it is written back
    const q = css[at]; let j = at + 1, odd = false;
    for (; j < n; j++) {
      const c = css[j];
      if (c === '\\') { if (j + 1 >= n) odd = true; j++; continue; }
      if (c === q) return { end: j + 1, out: css.slice(at, j + 1) };
      if (c === '\n') return { end: j, out: q + q };
    }
    return { end: n, out: css.slice(at, odd ? n - 1 : n) + q }; // (left open at the end: closed, so that what is put after it is not swallowed)
  };
  let out = '', i = 0;
  while (i < n) {
    const c = css[i];
    if (c === '/' && css[i + 1] === '*') {
      const e = css.indexOf('*/', i + 2); i = e < 0 ? n : e + 2;
      if (out && i < n && !gap.test(out[out.length - 1]) && !gap.test(css[i])) out += '/**/';
      continue;
    }
    if (c === '"' || c === "'") { const s = string(i); out += s.out; i = s.end; continue; }
    if (css.startsWith('<!--', i)) { out += '<!--'; i += 4; continue; } // (one piece to the browser, so a name after it starts afresh)
    if (c !== '\\' && !name.test(c)) { out += c; i++; continue; }
    let word = '';
    while (i < n) {
      if (name.test(css[i])) { word += css[i++]; continue; }
      if (css[i] !== '\\') break;
      const hex = /^[0-9a-fA-F]{1,6}/.exec(css.slice(i + 1, i + 7));
      if (hex) { const v = parseInt(hex[0], 16), ch = v > 0 && v < 0x80 ? String.fromCharCode(v) : ''; if (/[\w-]/.test(ch)) word += ch; i += 1 + hex[0].length; if (css[i] === ' ' || css[i] === '\t' || css[i] === '\n') i++; }
      else { if (/[\w-]/.test(css[i + 1] || '')) word += css[i + 1]; i += 2; } // (\g is g; an escaped symbol is dropped)
    }
    if (css[i] !== '(' || !/^url$/i.test(word)) { out += word; continue; }
    // url( … ): the address is one quoted string, or everything up to the first ")"
    const from = space(i + 1); let value = null, end;
    if (css[from] === '"' || css[from] === "'") {
      const s = string(from), after = space(s.end);
      if (after >= n || css[after] === ')') { if (s.out.length > 2) value = s.out.slice(1, -1); end = after + 1; }
      else { let depth = 1; end = after; while (end < n && depth) { const d = css[end]; if (d === '"' || d === "'") { end = string(end).end; continue; } if (d === '(') depth++; else if (d === ')') depth--; end++; } } // something more than an address: the whole call goes
      if (value !== null && /^\s*(?:data:(?:image|font)\/|#)/i.test(value)) { out += word + '(' + s.out + ')'; i = end; continue; }
    } else {
      end = from; while (end < n && css[end] !== ')') end += css[end] === '\\' ? 2 : 1;
      value = css.slice(from, end).trim(); end++;
      if (/^(?:data:(?:image|font)\/|#)[^"'()\\\s]*$/i.test(value) && !value.includes('/*')) { out += word + '(' + value + ')'; i = end; continue; }
    }
    out += 'none'; i = end;
  }
  return out;
}
// split CSS into top-level pieces: { sel, body } rules and { at, body } blocks (media, supports…) whose bodies are parsed again
function themeBlocks(css) {
  const out = []; let i = 0;
  while (i < css.length) {
    const open = css.indexOf('{', i); if (open < 0) break;
    const head = css.slice(i, open).trim(); let d = 1, j = open + 1;
    while (j < css.length && d) { const c = css[j]; if (c === '"' || c === "'") { const e = css.indexOf(c, j + 1); j = e < 0 ? css.length : e; } else if (c === '{') d++; else if (c === '}') d--; j++; }
    const body = css.slice(open + 1, d ? css.length : j - 1);
    if (head) out.push(head.startsWith('@') ? { at: head, body } : { sel: head, body });
    i = j;
  }
  return out;
}
// make one selector apply only while this theme is on; the root / html / [data-theme] selectors become the theme's own root.
// A condition on one of the theme's own options ( html[data-opt-tone="warm"] .task ) is kept, so an option can switch whole rules.
function themeScopeSel(sel, id) {
  const root = `html:root[data-custom="${id}"]`, opt = /\[data-opt-[a-z][a-z0-9-]*(?:=(?:"[\w-]*"|'[\w-]*'|[\w-]+))?\]/gi;
  const s = sel.trim().replace(/^:root\b(?:\[[^\]]*\])*|^html\b(?:\[[^\]]*\])*|^\[data-theme[^\]]*\](?:\[[^\]]*\])*|^\[data-opt-[^\]]*\](?:\[[^\]]*\])*/i, m => root + (m.match(opt) || []).join(''));
  return s.startsWith(root) ? s : `${root} ${s}`;
}
function themeScope(css, id) {
  return themeBlocks(css).map(b => {
    if (b.sel) return b.sel.split(',').map(x => themeScopeSel(x, id)).join(',') + `{${b.body}}`;
    if (/^@(media|supports|container|layer)\b/i.test(b.at)) return `${b.at}{${themeScope(b.body, id)}}`;
    return `${b.at}{${b.body}}`; // @font-face, @keyframes: global by nature
  }).join('\n');
}
// a bare list of declarations ("--bg: #000; --text: #fff") or a JSON theme becomes ordinary CSS
function themeNormalise(text, fileName) {
  let t = String(text || '').replace(/^\uFEFF/, '').trim();
  if (!t) throw new Error('The file is empty.');
  if (t.length > THEME_MAX) throw new Error('That file is too large for a theme (limit 200 KB).');
  let meta = {};
  if (/^\s*\{/.test(t) && /"\s*:/.test(t)) { // JSON: { "name", "base", "vars": { "--bg": "#…" }, "css": "…" }
    let j; try { j = JSON.parse(t); } catch (e) { throw new Error('This looks like JSON but could not be read: ' + e.message); }
    meta = { name: j.name, base: j.base, options: themeOptClean(j.options), look: typeof plookClean === 'function' ? plookClean(j, null, j.name) : null };
    const vars = j.vars || j.variables || j.colors || {};
    t = `:root{${Object.entries(vars).map(([k, v]) => `${String(k).startsWith('--') ? k : '--' + k}:${v};`).join('')}}\n${j.css || ''}`;
  }
  const cm = t.match(/\/\*[^*]*@name\s*:?\s*([^\n*]+)/i); if (cm) meta.name = cm[1].trim();
  const bm = t.match(/\/\*[^*]*@base\s*:?\s*([\w-]+)/i); if (bm) meta.base = bm[1].trim().toLowerCase();
  const options = [...(meta.options || []), ...themeOptParse(t)].filter((o, i, a) => a.findIndex(x => x.id === o.id) === i).slice(0, 12);
  let css = themeClean(t);
  if (!css.includes('{') && /--[\w-]+\s*:/.test(css)) css = `:root{${css}}`;
  if (!css.trim()) throw new Error('No CSS found in that file.');
  if (!/--[\w-]+\s*:/.test(css) && !css.includes('{')) throw new Error('No theme variables found. Add colours such as --bg, --text and --acc.');
  const name = String(meta.name || (fileName || '').replace(/\.[^.]+$/, '') || 'My theme').trim().slice(0, 40) || 'My theme';
  return { name, base: meta.base, css: css.trim(), options, ...(meta.look ? { look: meta.look } : {}) };
}
// Theme options (0.10): a theme can offer controls, which Settings draws and which reach the CSS as variables --opt-<id> (and as the attribute data-opt-<id> on <html>).
// In a .css file they are written as comments, one per line, so the file stays an ordinary stylesheet:
//   /* @option glow: range 0 100 40 | Glow strength */         --opt-glow: 40 (a number: calc() it where it is used)
//   /* @option round: toggle on | Rounded corners */           --opt-round: 1 or 0, and data-opt-round="on" or "off"
//   /* @option tone: choice warm,cool,neutral warm | Tone */   --opt-tone: warm, and data-opt-tone="warm"
//   /* @option edge: color #ff8800 | Edge colour */            --opt-edge: #ff8800
// In a pack the same thing is  options: [{ id, label, type, def, min, max, step, choices }].  At most 12 per theme.
function themeOptClean(list) {
  const out = [], seen = {};
  for (const o of (Array.isArray(list) ? list : []).slice(0, 12)) {
    if (!o || typeof o !== 'object') continue; const id = String(o.id == null ? '' : o.id).toLowerCase(), type = o.type;
    if (!/^[a-z][a-z0-9-]{0,23}$/.test(id) || seen[id] || !['range', 'toggle', 'choice', 'color'].includes(type)) continue;
    const label = String(o.label == null ? '' : o.label).replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40) || id;
    if (type === 'toggle') { seen[id] = 1; out.push({ id, label, type, def: o.def === true || o.def === 'on' || o.def === 1 || o.def === '1' }); }
    else if (type === 'color') { const d = /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(String(o.def)) ? String(o.def).toLowerCase() : '#888888'; seen[id] = 1; out.push({ id, label, type, def: d }); }
    else if (type === 'choice') { const ch = [...new Set((Array.isArray(o.choices) ? o.choices : []).map(x => String(x).toLowerCase()).filter(x => /^[a-z0-9][\w-]{0,19}$/.test(x)))].slice(0, 12); if (ch.length < 2) continue; seen[id] = 1; out.push({ id, label, type, choices: ch, def: ch.includes(String(o.def).toLowerCase()) ? String(o.def).toLowerCase() : ch[0] }); }
    else { const min = Number.isFinite(+o.min) ? +o.min : 0, max = Number.isFinite(+o.max) && +o.max > min ? +o.max : min + 100, step = +o.step > 0 && +o.step <= max - min ? +o.step : 1, d = Number.isFinite(+o.def) ? Math.min(max, Math.max(min, +o.def)) : min; seen[id] = 1; out.push({ id, label, type, min, max, step, def: d }); }
  }
  return out;
}
function themeOptParse(text) { // the @option comments of a .css file
  const out = [];
  for (const m of String(text).matchAll(/\/\*\s*@option\s+([\w-]{1,24})\s*:\s*(range|toggle|choice|color)\b([^|*]*)(?:\|([^*]*))?\*\//gi)) {
    const type = m[2].toLowerCase(), a = m[3].trim().split(/\s+/).filter(Boolean), o = { id: m[1], type, label: (m[4] || '').trim() };
    if (type === 'range') { o.min = a[0]; o.max = a[1]; o.def = a[2]; o.step = a[3]; } else if (type === 'choice') { o.choices = String(a[0] || '').split(','); o.def = a[1]; } else o.def = a[0];
    out.push(o);
  }
  return themeOptClean(out);
}
const themeOptLine = o => `/* @option ${o.id}: ${o.type} ${o.type === 'range' ? [o.min, o.max, o.def, o.step].join(' ') : o.type === 'choice' ? o.choices.join(',') + ' ' + o.def : o.type === 'toggle' ? (o.def ? 'on' : 'off') : o.def} | ${o.label} */`;
// the value in use: what the person chose (cleaned against the option) or its default
function themeOptValue(o, v) {
  if (o.type === 'toggle') return typeof v === 'boolean' ? v : o.def; if (o.type === 'color') return /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(String(v)) ? String(v).toLowerCase() : o.def;
  if (o.type === 'choice') return o.choices.includes(String(v)) ? String(v) : o.def; const n = +v; return Number.isFinite(n) && v !== '' && v !== null ? Math.min(o.max, Math.max(o.min, n)) : o.def;
}
const themeVar = (css, v) => { const m = String(css).match(new RegExp('(?:^|[;{\\s])' + v.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&') + '\\s*:\\s*([^;}]+)')); return m ? m[1].trim() : ''; };
// the base theme supplies every variable the file leaves out; "dark" / "light" pick a sensible built-in one
function themeBaseId(b, css) {
  b = String(b || '').toLowerCase();
  if (THEMES.some(t => t[0] === b && b !== 'auto')) return b;
  if (b === 'light') return 'light'; if (b === 'dark') return 'dark';
  const bg = themeVar(css, '--bg'), m = bg.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (m) { const h = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1], n = parseInt(h, 16), lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; return lum > 0.55 ? 'light' : 'dark'; }
  return 'gruvbox-dark';
}
// add or replace a theme from file text; returns the stored record
function themeImport(text, fileName, select = true, packId = '') { // select false: only add it (a pack's themes are added, and the person picks one)
  const t = themeNormalise(text, fileName), id = 'custom:' + themeSlug(t.name), rec = { id, name: t.name, base: themeBaseId(t.base, t.css), css: t.css, added: Date.now(), ...(t.options.length ? { opts: t.options } : {}), ...(t.look ? { look: t.look } : {}), ...(/^[a-z0-9-]{1,40}$/.test(packId) ? { pack: packId } : {}) };
  const list = (S.settings.customThemes = customThemes()), i = list.findIndex(c => c.id === id);
  if (i >= 0) list[i] = rec; else list.push(rec);
  if (select) S.settings.theme = id; save(); applyTheme();
  if (!packId && typeof histNote === 'function') histNote('import', `Theme “${t.name}” ${i >= 0 ? 'replaced' : 'imported'}${fileName ? ' from ' + String(fileName).slice(0, 60) : ''}`, 'theme'); // (a pack's themes are told by the pack's own line)
  return { rec, replaced: i >= 0 };
}
function themeRemove(id) {
  S.settings.customThemes = customThemes().filter(c => c.id !== id);
  if (S.settings.theme === id) S.settings.theme = DEFAULT_THEME;
  save(); applyTheme();
}
// theme buttons for the settings dialog: [id, name, background, text, accent]
function themeList() {
  return [...THEMES, ...customThemes().map(c => [c.id, c.name, themeVar(c.css, '--bg') || '#282828', themeVar(c.css, '--text') || '#ebdbb2', themeVar(c.css, '--acc') || '#fabd2f'])];
}
// put the selected custom theme's CSS on the page (or take it off again)
function themeApplyCustom() {
  const root = document.documentElement, c = customTheme(S.settings.theme);
  if (c) { root.dataset.theme = c.base || DEFAULT_THEME; root.dataset.custom = c.id; } else if (root.dataset) delete root.dataset.custom;
  let st = document.querySelector ? document.querySelector('#ot-custom') : null;
  if (c && !st && document.createElement && document.head) { st = document.createElement('style'); st.id = 'ot-custom'; document.head.appendChild(st); }
  if (st) st.textContent = c ? themeScope(c.css, c.id) + themeOptCss(c) + (typeof plookCss === 'function' ? plookCss(c) : '') : '';
  if (root.attributes && root.removeAttribute) for (const a of [...root.attributes]) if (/^data-opt-/.test(a.name)) root.removeAttribute(a.name); // the options of the theme that was on
  if (c && root.setAttribute) for (const o of c.opts || []) { const v = themeOptValue(o, themeOptGet(c, o)); root.setAttribute('data-opt-' + o.id, o.type === 'toggle' ? (v ? 'on' : 'off') : String(v)); }
}
const themeOptGet = (c, o) => ((S.settings.themeOpts || {})[c.id] || {})[o.id];
// the variables: --opt-<id> on the theme's root (the value a toggle has is 1 or 0, a range its number, a choice its word, a colour its #hex)
function themeOptCss(c) {
  const d = (c.opts || []).map(o => { const v = themeOptValue(o, themeOptGet(c, o)); return `--opt-${o.id}:${o.type === 'toggle' ? (v ? 1 : 0) : v};`; }).join('');
  return d ? `\nhtml:root[data-custom="${c.id}"]{${d}}` : '';
}
// a starter file: every variable with the current theme's value, and a short guide
function themeTemplate() {
  const cs = typeof getComputedStyle === 'function' && document.documentElement.style ? getComputedStyle(document.documentElement) : null;
  const cur = THEMES.find(t => t[0] === (document.documentElement.dataset.theme || DEFAULT_THEME)) || THEMES[0];
  const val = v => (cs && cs.getPropertyValue(v).trim()) || '';
  return `/* @name: My theme */
/* @base: ${customTheme(S.settings.theme) ? customTheme(S.settings.theme).base : S.settings.theme === 'auto' ? 'gruvbox-dark' : cur[0]} */

/* Import this file in Settings → Appearance → Import theme.
   Change the colours below. Any variable you leave out keeps the value of the @base theme
   (gruvbox-dark, gruvbox-light, light, dark, nord, solarized-dark or dracula).
   Extra CSS rules are allowed too; they apply only while this theme is selected. */
:root {
${THEME_VARS.map(([v, d]) => `  ${v}: ${val(v) || '#888888'}; /* ${d} */`).join('\n')}
}

/* Example of an extra rule:
.task { border-radius: 12px; } */

/* Example of a setting the person can change (Settings → Appearance), read here as var(--opt-glow):
   @option glow: range 0 100 40 | Glow strength   (also: toggle on | choice a,b,c a | color #ff8800) */
`;
}

/* ---------- settings: the part of the Appearance section that deals with custom themes ---------- */
function themeSettingsHtml() {
  const cts = customThemes();
  return `<div class="ct"><div class="ct-acts"><button type="button" class="btn sm" data-m="themeimp">${ic('upload', 14)} Import theme…</button><button type="button" class="btn sm" data-m="themepaste">${ic('file-text', 14)} Paste CSS…</button><button type="button" class="btn sm" data-m="themetpl">${ic('download', 14)} Template</button></div>`
    + (cts.length ? `<div class="ct-list">${cts.map(c => `<div class="ct-row${S.settings.theme === c.id ? ' on' : ''}"><button type="button" class="ct-sel" data-th="${esc(c.id)}"><i class="ct-sw" style="background:${esc(themeVar(c.css, '--bg') || '#282828')}"><u style="background:${esc(themeVar(c.css, '--acc') || '#fabd2f')}"></u></i><span>${esc(c.name)}</span></button><button type="button" class="ib sm" data-m="themeexp" data-id="${esc(c.id)}" title="Save this theme as a file" aria-label="Export ${esc(c.name)}">${ic('download', 14)}</button><button type="button" class="ib sm" data-m="themedel" data-id="${esc(c.id)}" title="Remove this theme" aria-label="Remove ${esc(c.name)}">${ic('trash', 14)}</button></div>`).join('')}</div>` : '')
    + `<p class="hint">A theme is a CSS file that sets variables like <code>--bg</code>, <code>--text</code> and <code>--acc</code>. Use <b>Template</b> to get a starting point.</p></div>`;
}
const themeSectionHtml = () => `<div class="themes">${themeList().map(([k, n, b, t, a]) => `<button class="thm${S.settings.theme === k ? ' on' : ''}" data-th="${esc(k)}" style="--b:${esc(b)};--t:${esc(t)};--a:${esc(a)}" title="${esc(n)}"><i></i><span>${esc(n)}</span></button>`).join('')}</div>${themeSettingsHtml()}`;
const themeFile = c => `/* @name: ${c.name} */\n/* @base: ${c.base || DEFAULT_THEME} */\n${(c.opts || []).map(themeOptLine).join('\n')}${c.opts && c.opts.length ? '\n' : ''}${c.css}\n`;
function themePasteDialog(done) {
  openModal(`<h3>Paste a theme</h3><p class="hint">CSS with variables such as <code>:root{--bg:#101820;--text:#e8eef5;--acc:#4cc9f0}</code>. Optional first line: <code>/* @name: Ocean */</code></p><textarea id="th-css" class="th-ta" spellcheck="false" placeholder=":root {\n  --bg: #101820;\n  --text: #e8eef5;\n  --acc: #4cc9f0;\n}"></textarea><div class="mact"><button data-m="no">Cancel</button><button class="pri" data-m="ok">Add theme</button></div>`, m => {
    const ta = $('#th-css', m); ta.focus();
    m.onclick = e => {
      const b = e.target.closest('[data-m]'); if (!b) { if (e.target.classList.contains('mback')) { closeModal(); done(); } return; }
      if (b.dataset.m === 'ok') { try { const r = themeImport(ta.value, 'Pasted theme'); closeModal(); toast(r.replaced ? `Updated “${r.rec.name}”` : `Added “${r.rec.name}”`); done(); } catch (err) { toast(err.message); } } else { closeModal(); done(); }
    };
  }, 'wide');
}
