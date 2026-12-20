/* Looks (0.10): the part of theming that is not a colour scheme.
     fonts           the interface, notes and long text, and code each get a typeface: a few that every device has, or any font that is installed (by name)
     line spacing    one slider, 85-150 %
     CSS snippets    small stylesheets the person adds (a file, pasted text, or a font file embedded as data) and switches on and off, like Obsidian's snippets
     theme options   the controls a theme declares for itself (themes.js: @option), kept per theme
   Everything is plain data in S.settings (look, themeOpts), so it syncs and seals with the rest of the settings (PREF_SYNC), and the CSS passes through the same cleaner as a theme
   (no @import, no remote pictures or fonts, no escapes that hide those). Nothing here runs anything.
   Function declarations only where migrate() reaches them while core.js is loading (lookNorm, themeOptsNorm). */
function lookFontIds() { return ['default', 'system', 'humanist', 'geometric', 'rounded', 'serif', 'slab', 'mono', 'readable']; }
function lookFamily(id) {
  return ({
    system: 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif',
    humanist: '"Segoe UI","Gill Sans","Gill Sans MT",Calibri,"Trebuchet MS",sans-serif',
    geometric: '"Avenir Next",Avenir,Montserrat,"Century Gothic",Futura,sans-serif',
    rounded: 'ui-rounded,"SF Pro Rounded",Nunito,"Varela Round",system-ui,sans-serif',
    serif: 'Charter,"Bitstream Charter","Sitka Text",Cambria,"Iowan Old Style",Georgia,serif',
    slab: 'Rockwell,"Roboto Slab","Courier New",serif',
    mono: 'ui-monospace,SFMono-Regular,Menlo,Consolas,monospace',
    readable: '"Atkinson Hyperlegible",Verdana,Tahoma,sans-serif',
  })[id] || '';
}
const LOOK_NAMES = { default: 'OpenTick default', system: 'System', humanist: 'Humanist', geometric: 'Geometric', rounded: 'Rounded', serif: 'Serif', slab: 'Slab serif', mono: 'Monospace', readable: 'Easy to read', custom: 'Another font…', same: 'Same as the interface' };

function lookNorm(l) {
  l = l && typeof l === 'object' && !Array.isArray(l) ? l : {};
  const ids = lookFontIds(), pick = (v, d, extra) => (ids.includes(v) || v === extra ? v : d), nm = v => String(v == null ? '' : v).replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const lh = Number(l.lh), snip = [], used = {}; let total = 0;
  for (const x of (Array.isArray(l.snip) ? l.snip : []).slice(0, 12)) {
    if (!x || typeof x !== 'object' || typeof x.css !== 'string') continue;
    const css = themeClean(x.css).replace(/\/\*[\s\S]*?\*\//g, '').trim(); if (!css || css.length > 100000 || total + css.length > 240000) continue; total += css.length;
    let id = String(x.id == null ? '' : x.id).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24) || 'snip' + (snip.length + 1); while (used[id]) id = id.slice(0, 21) + '-' + (snip.length + 1); used[id] = 1;
    snip.push({ id, name: String(x.name == null ? '' : x.name).replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40) || 'Snippet', css, on: x.on !== false });
  }
  const tp = {}; for (const k of ['font', 'sounds', 'layout', 'glass', 'kw', 'draw']) if (l.tp && typeof l.tp === 'object' && l.tp[k] === false) tp[k] = false;
  return { tp, ui: pick(l.ui, 'default', 'custom'), uiName: nm(l.uiName), text: l.text === 'same' ? 'same' : pick(l.text, 'same', 'custom'), textName: nm(l.textName), code: pick(l.code, 'default', 'custom'), codeName: nm(l.codeName),
    lh: Number.isFinite(lh) ? Math.min(150, Math.max(85, Math.round(lh / 5) * 5)) : 100, snip };
}
// the values chosen for each theme's options: { 'custom:ocean': { glow: 40, round: true } }
function themeOptsNorm(o) {
  const out = {}; if (!o || typeof o !== 'object' || Array.isArray(o)) return out;
  for (const id of Object.keys(o).slice(0, 40)) {
    if (!/^custom:[a-z0-9-]{1,40}$/.test(id) || !o[id] || typeof o[id] !== 'object') continue; const v = {};
    for (const k of Object.keys(o[id]).slice(0, 12)) { const x = o[id][k]; if (!/^[a-z][a-z0-9-]{0,23}$/.test(k)) continue; if (typeof x === 'boolean' || (typeof x === 'number' && isFinite(x))) v[k] = x; else if (typeof x === 'string' && x.length <= 24) v[k] = x; }
    if (Object.keys(v).length) out[id] = v;
  }
  return out;
}

/* ---------- putting it on the page ---------- */
function lookStack(id, name, base) {
  if (id === 'custom') return name ? `"${name}",${base}` : '';
  return id === 'default' ? '' : lookFamily(id);
}
function lookApply() {
  if (typeof document === 'undefined' || !document.documentElement) return;
  const L = lookNorm(S.settings && S.settings.look), st = document.documentElement.style, def = lookFamily('system');
  const set = (k, v) => { if (st && st.setProperty) { if (v) st.setProperty(k, v); else if (st.removeProperty) st.removeProperty(k); } };
  const ui = lookStack(L.ui, L.uiName, def);
  set('--ot-font', ui); set('--ot-text-font', L.text === 'same' ? '' : lookStack(L.text, L.textName, ui || def)); set('--ot-code-font', lookStack(L.code, L.codeName, lookFamily('mono'))); set('--ot-lh', L.lh === 100 ? '' : String(L.lh / 100));
  const css = L.snip.filter(x => x.on).map(x => x.css).join('\n');
  let el = document.querySelector ? document.querySelector('#ot-snips') : null;
  if (css && !el && document.createElement && document.head) { el = document.createElement('style'); el.id = 'ot-snips'; document.head.appendChild(el); }
  if (el) el.textContent = css;
}

/* ---------- Settings → Appearance ---------- */
function lookFontRow(key, label, hint, val, name, same) {
  const ids = [...(same ? ['same'] : []), ...lookFontIds(), 'custom'];
  return `<label class="a11y-r"><span><b>${label}</b><small>${hint}</small></span><select data-pf="look.${key}" aria-label="${label}">${ids.map(i => `<option value="${i}"${val === i ? ' selected' : ''}>${esc(LOOK_NAMES[i])}</option>`).join('')}</select></label>`
    + (val === 'custom' ? `<label class="a11y-r look-name"><span><b>Font name</b><small>Exactly as it is installed on this device, or the name of a font file you added below.</small></span><input type="text" data-pf="look.${key}Name" value="${esc(name)}" maxlength="60" placeholder="e.g. Inter" spellcheck="false" autocomplete="off" aria-label="${label}: font name"></label>` : '');
}
function lookOptionsHtml() {
  const c = customTheme(S.settings.theme); if (!c || !(c.opts || []).length) return '';
  const ctl = o => { const v = themeOptValue(o, themeOptGet(c, o)), at = `data-lo="${o.id}" data-lt="${esc(c.id)}"`;
    if (o.type === 'toggle') return `<label class="a11y-r tg"><span><b>${esc(o.label)}</b></span><input type="checkbox" ${at}${v ? ' checked' : ''}></label>`;
    if (o.type === 'choice') return `<label class="a11y-r"><span><b>${esc(o.label)}</b></span><select ${at}>${o.choices.map(x => `<option value="${esc(x)}"${v === x ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></label>`;
    if (o.type === 'color') return `<label class="a11y-r"><span><b>${esc(o.label)}</b></span><input type="color" ${at} value="${esc(v)}"></label>`;
    return `<label class="a11y-r"><span><b>${esc(o.label)}</b></span><span class="look-rng"><input type="range" min="${o.min}" max="${o.max}" step="${o.step}" value="${v}" ${at}><output>${v}</output></span></label>`; };
  return `<h4 class="mh">“${esc(c.name)}” options</h4>${c.opts.map(ctl).join('')}<div class="mrow tight"><button type="button" class="btn sm" data-m="lookoptreset">Reset these</button></div>`;
}
function lookSettingsHtml() {
  const L = lookNorm(S.settings.look), sn = L.snip;
  return `<div id="looksec"><h4 class="mh">Fonts &amp; text</h4>`
    + lookFontRow('ui', 'Interface font', 'Menus, lists, buttons and everything else.', L.ui, L.uiName, false) + lookFontRow('text', 'Notes &amp; long text', 'What you read and write in notes.', L.text, L.textName, true) + lookFontRow('code', 'Code', 'Code in notes, and anything set in a fixed-width font.', L.code, L.codeName, false)
    + `<label class="a11y-r"><span><b>Line spacing</b><small>Space between lines of text.</small></span><span class="look-rng"><input type="range" min="85" max="150" step="5" data-pf="look.lh" data-pfn="1" value="${L.lh}" aria-label="Line spacing"><output>${L.lh}%</output></span></label>`
    + `<p class="look-sample" aria-hidden="true">The quick brown fox jumps over the lazy dog. 0123456789</p><p class="hint">A font that is not on this device falls back to the next best one. Interface size (zoom) is just above, and Accessibility has the dyslexia-friendly font.</p>`
    + lookOptionsHtml()
    + `<h4 class="mh">CSS snippets</h4><p class="hint">Small stylesheets of your own, on or off with a switch. They can restyle anything; remote pictures, fonts and imports are removed.</p>`
    + (sn.length ? `<div class="ct-list">${sn.map(x => `<div class="ct-row"><label class="chkl look-sn"><input type="checkbox" data-sn="${esc(x.id)}"${x.on ? ' checked' : ''}> <span>${esc(x.name)}</span></label><button type="button" class="ib" data-m="snipexp" data-id="${esc(x.id)}" aria-label="Save ${esc(x.name)}" title="Save as a file">${ic('download', 15)}</button><button type="button" class="ib" data-m="snipdel" data-id="${esc(x.id)}" aria-label="Remove ${esc(x.name)}" title="Remove">${ic('trash', 15)}</button></div>`).join('')}</div>` : '')
    + `<div class="ct-acts"><button type="button" class="btn sm" data-m="snipimp">${ic('upload', 14)} Add a .css file…</button><button type="button" class="btn sm" data-m="snippaste">${ic('file-text', 14)} Paste CSS…</button><button type="button" class="btn sm" data-m="snipfont">${ic('heading', 14)} Add a font file…</button></div></div>`;
}
const lookRefresh = () => { const el = typeof $ === 'function' ? $('#looksec') : null; if (el) { const p = el.parentNode; if (p) { const t = document.createElement('div'); t.innerHTML = lookSettingsHtml(); el.replaceWith(t.firstElementChild); } } };
function lookSnipAdd(name, css) {
  const L = lookNorm(S.settings.look), clean = themeClean(css).replace(/\/\*[\s\S]*?\*\//g, '').trim();
  if (!clean) throw new Error('There is no CSS in that.'); if (clean.length > 100000) throw new Error('That is too large for a snippet (100 KB at most).');
  if (L.snip.length >= 12) throw new Error('Twelve snippets is the limit; remove one first.');
  if (L.snip.reduce((n, x) => n + x.css.length, 0) + clean.length > 240000) throw new Error('The snippets together are too large; remove one first.');
  const nm = String(name || 'Snippet').replace(/\.[^.]+$/, '').trim().slice(0, 40) || 'Snippet', i = L.snip.findIndex(x => x.name === nm);
  if (i >= 0) L.snip[i] = { ...L.snip[i], css: clean, on: true }; else L.snip.push({ id: 'sn' + Date.now().toString(36), name: nm, css: clean, on: true });
  S.settings.look = lookNorm(L); save(); lookApply(); return { name: nm, replaced: i >= 0 };
}
// a font file becomes a snippet that declares it (as data, so it needs nothing from the network)
function lookFontCss(name, mime, b64) { const fmt = { 'font/woff2': 'woff2', 'font/woff': 'woff', 'font/ttf': 'truetype', 'font/otf': 'opentype' }[mime]; return `@font-face{font-family:"${name}";src:url(data:${mime};base64,${b64}) format("${fmt}");font-display:swap}`; }
function lookPickFont() {
  return new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.woff2,.woff,.ttf,.otf'; i.onchange = () => { const f = i.files[0]; if (!f) return res(null); const r = new FileReader(); r.onload = () => res({ name: f.name, data: String(r.result) }); r.onerror = () => res(null); r.readAsDataURL(f); }; i.click(); });
}
function lookPasteDialog(done) {
  openModal(`<h3>Paste a CSS snippet</h3><label class="blk"><span>Name</span><input id="sn-name" maxlength="40" placeholder="My tweaks" autocomplete="off"></label><textarea id="sn-css" class="th-ta" spellcheck="false" placeholder=".task { border-radius: 14px; }"></textarea><div class="mact"><button data-m="no">Cancel</button><button class="pri" data-m="ok">Add snippet</button></div>`, m => {
    $('#sn-css', m).focus();
    m.onclick = e => {
      const b = e.target.closest('[data-m]'); if (!b) { if (e.target.classList.contains('mback')) { closeModal(); done(); } return; }
      if (b.dataset.m === 'ok') { try { const r = lookSnipAdd($('#sn-name', m).value || 'Pasted snippet', $('#sn-css', m).value); closeModal(); toast(r.replaced ? `Updated “${r.name}”` : `Added “${r.name}”`); done(); } catch (err) { toast(err.message); } } else { closeModal(); done(); }
    };
  }, 'wide');
}
// the Settings dialog's own clicks (main.js calls this before its own list)
function lookSettingsAct(a, b, m) {
  const redo = () => { lookRefresh(); };
  if (a === 'snipimp') { pickText(['css', 'txt'], 'CSS', true).then(f => { if (!f) return; try { const r = lookSnipAdd(f.name, f.text); redo(); toast(r.replaced ? `Updated “${r.name}”` : `Added “${r.name}”`); } catch (err) { toast(err.message || 'Could not read that file'); } }); return true; }
  if (a === 'snippaste') { closeModal(); lookPasteDialog(openSettings); return true; }
  if (a === 'snipfont') {
    lookPickFont().then(f => {
      if (!f) return; const mm = f.data.match(/^data:([^;,]*)(?:;[^,]*)?;base64,(.*)$/s), ext = (f.name.match(/\.([a-z0-9]+)$/i) || [])[1] || '', mime = { woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf' }[ext.toLowerCase()];
      if (!mm || !mime) return toast('Choose a .woff2, .woff, .ttf or .otf file.'); if (mm[2].length > 90000) return toast('That font file is too large to embed (about 65 KB at most; a .woff2 subset is usually smaller). For a bigger font, install it on this device and type its name.');
      const name = f.name.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N} ._-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 40) || 'My font';
      try { lookSnipAdd('Font · ' + name, lookFontCss(name, mime, mm[2])); redo(); toast(`Added the font “${name}”. Choose “Another font…” in a list above and type that name.`); } catch (err) { toast(err.message); }
    }); return true;
  }
  if (a === 'snipexp') { const x = lookNorm(S.settings.look).snip.find(s => s.id === b.dataset.id); if (x) saveText(themeSlug(x.name) + '.css', x.css + '\n', 'text/css').then(ok => ok && toast('Snippet saved')).catch(err => toast('Could not save: ' + (err.message || err))); return true; }
  if (a === 'snipdel') { const L = lookNorm(S.settings.look); L.snip = L.snip.filter(s => s.id !== b.dataset.id); S.settings.look = L; save(); lookApply(); redo(); return true; }
  if (a === 'lookoptreset') { const c = customTheme(S.settings.theme); if (c) { const o = themeOptsNorm(S.settings.themeOpts); delete o[c.id]; S.settings.themeOpts = o; save(); themeApplyCustom(); redo(); } return true; }
  return false;
}
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  document.addEventListener('change', e => {
    const el = e.target; if (!el || !el.dataset) return;
    if (el.dataset.sn) { const L = lookNorm(S.settings.look), x = L.snip.find(s => s.id === el.dataset.sn); if (x) { x.on = el.checked; S.settings.look = L; save(); lookApply(); } return; }
    if (el.dataset.lo) lookOptSet(el, true);
  });
  document.addEventListener('input', e => { const el = e.target; if (el && el.dataset && el.dataset.lo) lookOptSet(el, false); if (el && el.dataset && el.dataset.pf === 'look.lh') { const o = el.parentNode && el.parentNode.querySelector && el.parentNode.querySelector('output'); if (o) o.textContent = el.value + '%'; } });
}
function lookOptSet(el, final) { // a theme option changed: kept per theme, applied at once
  const c = customTheme(el.dataset.lt), o = c && (c.opts || []).find(x => x.id === el.dataset.lo); if (!c || !o) return;
  const v = o.type === 'toggle' ? el.checked : o.type === 'range' ? +el.value : el.value, all = themeOptsNorm(S.settings.themeOpts); all[c.id] = { ...(all[c.id] || {}), [o.id]: themeOptValue(o, v) };
  S.settings.themeOpts = all; themeApplyCustom(); const out = el.parentNode && el.parentNode.querySelector && el.parentNode.querySelector('output'); if (out) out.textContent = String(all[c.id][o.id]); if (final) save();
}
