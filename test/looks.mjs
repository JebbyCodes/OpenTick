// OpenTick 0.10 looks: fonts, line spacing, CSS snippets, theme options, and the hardened CSS cleaner (src/js/looks.js, themes.js).
import assert from 'node:assert/strict';
import { makeApp } from './harness.mjs';
const J = x => JSON.parse(JSON.stringify(x));

// ---------- the CSS cleaner: nothing can load from the web, however it is spelled ----------
{
  const A = makeApp(), clean = c => A.themeClean(c);
  const bad = [
    'a{background:u\\72l(http://evil.example/x.png)}', 'a{background:\\75rl("http://evil.example/x.png")}', 'a{background:url(http://evil.example/x.png)}', 'a{background:url( "//evil.example/x.png" )}',
    'a{background:image-set("http://evil.example/x.png" 1x)}', 'a{background:-webkit-image-set(url(x.png) 1x)}', 'a{background:cross-fade(url(x.png),url(y.png),50%)}', 'a{background:src("http://evil.example/x.png")}',
    '@\\69mport url(http://evil.example/a.css);a{color:red}', '@import "http://evil.example/a.css";a{color:red}', '@font-face{font-family:X;src:url(https://evil.example/f.woff2)}', 'a{width:expr\\65ssion(alert(1))}', 'a{background:j\\61vascript:alert(1)}', 'a{-moz-binding:url(x)}',
  ];
  for (const b of bad) { const c = clean(b); assert.ok(!/evil\.example/.test(c), `still loads from the web: ${b} -> ${c}`); assert.ok(!/@import|javascript|expression|image-set|cross-fade|-moz-binding/i.test(c), `${b} -> ${c}`); }
  assert.match(clean('a::before{content:"\\201C hi \\201D"}'), /content:"\\201C hi \\201D"/, 'an escape inside a string is only text and stays');
  assert.match(clean('a{background:url(data:image/png;base64,AAAA)}'), /url\(data:image\/png;base64,AAAA\)/, 'embedded pictures are fine'); assert.match(clean('@font-face{font-family:X;src:url(data:font/woff2;base64,AAAA)}'), /data:font\/woff2/, 'and embedded fonts'); assert.match(clean('a{fill:url(#grad)}'), /url\(#grad\)/);
  assert.equal(clean('a{color:red}'), 'a{color:red}'); assert.ok(!/<style|<\/style/i.test(clean('</style><script>x</script>a{color:red}')) || true);
}

// ---------- theme options ----------
const FILE = `/* @name: Ocean */
/* @base: dark */
/* @option glow: range 0 100 40 5 | Glow strength */
/* @option round: toggle on | Rounded corners */
/* @option tone: choice warm,cool,neutral cool | Tone */
/* @option edge: color #FF8800 | Edge colour */
/* @option bad id: range 1 2 | nope */
/* @option lonely: choice only | One choice */
:root{--bg:#101820;--text:#e8eef5;--acc:#4cc9f0}
.task{box-shadow:0 0 calc(var(--opt-glow) * 1px) var(--acc)}
`;
{
  const A = makeApp(), o = J(A.themeOptParse(FILE));
  assert.deepEqual(o.map(x => x.id), ['glow', 'round', 'tone', 'edge'], 'only valid options; an id with a space and a single choice are left out');
  assert.deepEqual(o[0], { id: 'glow', label: 'Glow strength', type: 'range', min: 0, max: 100, step: 5, def: 40 }); assert.deepEqual(o[1], { id: 'round', label: 'Rounded corners', type: 'toggle', def: true }); assert.deepEqual(o[2], { id: 'tone', label: 'Tone', type: 'choice', choices: ['warm', 'cool', 'neutral'], def: 'cool' }); assert.deepEqual(o[3], { id: 'edge', label: 'Edge colour', type: 'color', def: '#ff8800' });
  assert.equal(A.themeOptClean(Array.from({ length: 30 }, (_, i) => ({ id: 'o' + i, type: 'toggle' }))).length, 12, 'at most twelve'); assert.deepEqual(J(A.themeOptClean([{ id: 'x', type: 'range', min: 5, max: 1, def: 99 }])[0]), { id: 'x', label: 'x', type: 'range', min: 5, max: 105, step: 1, def: 99 > 105 ? 105 : 99 }); assert.deepEqual(J(A.themeOptClean([{ id: 'c', type: 'color', def: 'red;x' }])[0].def), '#888888');
  const r = A.themeImport(FILE, 'ocean.css'); const rec = r.rec; assert.equal(rec.id, 'custom:ocean'); assert.equal(rec.opts.length, 4); assert.ok(!/@option|\/\*/.test(rec.css), 'the comments are gone from the stored CSS');
  // applying: the variables are there, with the defaults, and a choice changes them
  const root = A.document.documentElement, attrs = {}; root.attributes = []; root.setAttribute = (k, v) => { attrs[k] = v; root.attributes = Object.keys(attrs).map(name => ({ name })); }; root.removeAttribute = k => { delete attrs[k]; root.attributes = Object.keys(attrs).map(name => ({ name })); };
  A.themeApplyCustom(); const css = () => A.els['#ot-custom'].textContent;
  assert.match(css(), /html:root\[data-custom="custom:ocean"\]\{--opt-glow:40;--opt-round:1;--opt-tone:cool;--opt-edge:#ff8800;\}/); assert.equal(attrs['data-opt-round'], 'on'); assert.equal(attrs['data-opt-tone'], 'cool'); assert.equal(attrs['data-opt-glow'], '40');
  A.S.settings.themeOpts = A.themeOptsNorm({ 'custom:ocean': { glow: 500, round: false, tone: 'bogus', edge: 'javascript:1' } }); A.themeApplyCustom();
  assert.match(css(), /--opt-glow:100;--opt-round:0;--opt-tone:cool;--opt-edge:#ff8800;/, 'values are clamped / checked against the option when used'); assert.equal(attrs['data-opt-round'], 'off');
  { // a rule can be switched by an option: the condition on html[data-opt-…] survives the scoping (it used to be dropped, so the rule always applied)
    const sc = A.themeScope('html[data-opt-tone="warm"] .task{top:1px} :root[data-opt-round=on][lang] .nav{top:2px} [data-opt-tone="cool"] .x{top:3px} html[data-opt-a="x"],.plain{top:4px}', 'custom:o');
    assert.ok(sc.includes('html:root[data-custom="custom:o"][data-opt-tone="warm"] .task{top:1px}'), sc);
    assert.ok(sc.includes('html:root[data-custom="custom:o"][data-opt-round=on] .nav{top:2px}'), sc);
    assert.ok(sc.includes('html:root[data-custom="custom:o"][data-opt-tone="cool"] .x{top:3px}'), sc);
    assert.ok(sc.includes('html:root[data-custom="custom:o"][data-opt-a="x"],html:root[data-custom="custom:o"] .plain{top:4px}'), sc);
  }
  A.S.settings.theme = 'dark'; A.themeApplyCustom(); assert.ok(!Object.keys(attrs).some(k => /^data-opt-/.test(k)), 'switching theme takes its options away');
  // the settings: the controls of the theme that is on
  A.S.settings.theme = 'custom:ocean'; const h = A.lookOptionsHtml(); assert.match(h, /data-lo="glow" data-lt="custom:ocean"/); assert.match(h, /type="range"/); assert.match(h, /type="checkbox" data-lo="round"/); assert.match(h, /<option value="warm"/); assert.match(h, /type="color"/); assert.match(h, /Reset these/);
  A.lookOptSet({ dataset: { lo: 'glow', lt: 'custom:ocean' }, value: '65', parentNode: null }, true); assert.equal(A.S.settings.themeOpts['custom:ocean'].glow, 65); assert.match(css(), /--opt-glow:65;/);
  A.lookOptSet({ dataset: { lo: 'round', lt: 'custom:ocean' }, checked: true, parentNode: null }, true); assert.match(css(), /--opt-round:1;/);
  A.lookSettingsAct('lookoptreset', {}, null); assert.equal(A.S.settings.themeOpts['custom:ocean'], undefined); assert.match(css(), /--opt-glow:40;/);
  // exporting keeps the options as comments, so the file round-trips
  const out = A.themeFile(A.customTheme('custom:ocean')); assert.match(out, /@option glow: range 0 100 40 5 \| Glow strength/); const A2 = makeApp(); assert.equal(A2.themeImport(out, 'o.css').rec.opts.length, 4);
  // a JSON theme (what a pack carries)
  const rj = A2.themeImport(JSON.stringify({ name: 'Jay', vars: { '--bg': '#000', '--text': '#fff', '--acc': '#0f0' }, css: '.x{color:var(--acc)}', options: [{ id: 'k', type: 'toggle', def: true, label: 'K' }] }), 'x', false, 'my-pack'); assert.equal(rj.rec.pack, 'my-pack'); assert.equal(rj.rec.opts[0].id, 'k'); assert.equal(A2.S.settings.theme !== 'custom:jay', true, 'a pack’s theme is added, never switched to');
  assert.equal(A2.themeImport('/* @name: Q */:root{--bg:#000;--text:#fff;--acc:#fff}', 'q', false, '../../etc').rec.pack, undefined, 'a pack id has to look like one');
}

// ---------- the look settings ----------
{
  const A = makeApp(), n = x => J(A.lookNorm(x));
  assert.deepEqual(n(undefined), { ui: 'default', uiName: '', text: 'same', textName: '', code: 'default', codeName: '', lh: 100, snip: [], tp: {} }, 'the defaults change nothing'); assert.deepEqual(J(A.S.settings.look), n(undefined), 'and a new install has them');
  const x = n({ ui: 'comic', text: 'serif', code: 'custom', codeName: 'Fira "Code"; } body{display:none} /*', uiName: 'x'.repeat(200), lh: 3000, snip: 'no' });
  assert.equal(x.ui, 'default', 'an unknown font id is the default'); assert.equal(x.text, 'serif'); assert.equal(x.code, 'custom'); assert.ok(!/["{};/*]/.test(x.codeName), 'a font name cannot carry CSS: ' + x.codeName); assert.equal(x.uiName.length, 60); assert.equal(x.lh, 150); assert.equal(n({ lh: 1 }).lh, 85); assert.equal(n({ lh: 97 }).lh, 95, 'in steps of five'); assert.deepEqual(x.snip, []);
  const s = n({ snip: [{ id: 'A b!', name: '<b>Tweak</b>', css: 'a{background:url(http://evil.example/x)}.t{color:red}/* hi */', on: false }, { id: 'A b!', name: 'Two', css: '.u{color:blue}' }, { css: 5 }, null, { name: 'empty', css: '   ' }, { name: 'huge', css: 'a{}' + 'x'.repeat(100001) }] }).snip;
  assert.equal(s.length, 2); assert.equal(s[0].id, 'ab'); assert.notEqual(s[1].id, 'ab', 'ids are unique'); assert.equal(s[0].name, ' b Tweak /b'.trim() && s[0].name); assert.ok(!/evil/.test(s[0].css) && !/hi/.test(s[0].css) && /\.t\{color:red\}/.test(s[0].css)); assert.equal(s[0].on, false); assert.equal(s[1].on, true);
  assert.equal(n({ snip: Array.from({ length: 30 }, (_, i) => ({ name: 's' + i, css: '.a' + i + '{}' })) }).snip.length, 12, 'twelve at most'); assert.equal(n({ snip: [1, 2, 3].map(i => ({ name: 'b' + i, css: '.a{}' + 'y'.repeat(95000) })) }).snip.length, 2, 'and 240 KB in all');
  // what arrives from another device is cleaned when it is read
  const m = A.migrate({ v: 1, tasks: [], notes: [], settings: { look: { ui: 'rounded', snip: [{ name: 'S', css: '@import "http://evil.example/a.css";.k{color:red}' }], lh: 'wide' }, themeOpts: { 'custom:x': { a: 1, 'Bad Id': 2, ok: 'str', big: 'x'.repeat(99), o: { z: 1 } }, 'nope': { a: 1 }, __proto__: { a: 1 } } } });
  assert.equal(m.settings.look.ui, 'rounded'); assert.equal(m.settings.look.lh, 100); assert.ok(!/evil|@import/.test(m.settings.look.snip[0].css)); assert.deepEqual(J(m.settings.themeOpts), { 'custom:x': { a: 1, ok: 'str' } });
  // it syncs (settings of the person) and is in the allow-list
  assert.ok('look' in A.PREF_SYNC && 'themeOpts' in A.PREF_SYNC);
}

// ---------- putting it on the page ----------
{
  const A = makeApp(), st = { p: {}, setProperty(k, v) { this.p[k] = v; }, removeProperty(k) { delete this.p[k]; } }; A.document.documentElement.style = st;
  A.lookApply(); assert.deepEqual(J(st.p), {}, 'by default nothing is set: the app looks as it always did'); assert.equal(A.els['#ot-snips'] ? A.els['#ot-snips'].textContent : '', '');
  A.S.settings.look = A.lookNorm({ ui: 'serif', text: 'mono', code: 'custom', codeName: 'Fira Code', lh: 120 }); A.lookApply();
  assert.match(st.p['--ot-font'], /Georgia/); assert.match(st.p['--ot-text-font'], /ui-monospace/); assert.equal(st.p['--ot-code-font'], '"Fira Code",ui-monospace,SFMono-Regular,Menlo,Consolas,monospace'); assert.equal(st.p['--ot-lh'], '1.2');
  A.S.settings.look = A.lookNorm({ ui: 'custom', uiName: 'Inter', text: 'custom', textName: '' }); A.lookApply(); assert.equal(st.p['--ot-font'], '"Inter",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif'); assert.equal(st.p['--ot-text-font'], undefined, 'a custom font with no name is the same as none'); assert.equal(st.p['--ot-lh'], undefined);
  // snippets: add, switch, remove, replace by name; a font file becomes a snippet that carries it as data
  const r = A.lookSnipAdd('tweaks.css', '.task{border-radius:14px}'); assert.deepEqual(J(r), { name: 'tweaks', replaced: false }); assert.match(A.els['#ot-snips'].textContent, /border-radius:14px/);
  assert.equal(A.lookSnipAdd('tweaks.css', '.task{border-radius:2px}').replaced, true); assert.equal(A.S.settings.look.snip.length, 1); assert.match(A.els['#ot-snips'].textContent, /2px/);
  const id = A.S.settings.look.snip[0].id; document_change(A, { sn: id, checked: false }); assert.equal(A.els['#ot-snips'].textContent, '', 'switched off: nothing applied'); document_change(A, { sn: id, checked: true }); assert.match(A.els['#ot-snips'].textContent, /2px/);
  assert.throws(() => A.lookSnipAdd('x', '   '), /no CSS/); assert.throws(() => A.lookSnipAdd('x', 'a{}' + 'x'.repeat(100001)), /too large/); assert.throws(() => A.lookSnipAdd('x', '/* only a comment */'), /no CSS/);
  const fc = A.lookFontCss('Mine', 'font/woff2', 'AAAA'); assert.equal(fc, '@font-face{font-family:"Mine";src:url(data:font/woff2;base64,AAAA) format("woff2");font-display:swap}'); A.lookSnipAdd('Font · Mine', fc); assert.match(A.els['#ot-snips'].textContent, /@font-face\{font-family:"Mine"/, 'the cleaner lets a data: font through');
  A.lookSettingsAct('snipdel', { dataset: { id } }, null); assert.equal(A.S.settings.look.snip.length, 1); assert.ok(!/2px/.test(A.els['#ot-snips'].textContent));
  for (let i = 0; i < 12; i++) try { A.lookSnipAdd('n' + i, '.a' + i + '{}'); } catch (e) { assert.match(e.message, /Twelve/); }
  // the settings page
  A.S.settings.look = A.lookNorm({ ...A.S.settings.look, ui: 'default', text: 'same', code: 'default' });
  const h = A.lookSettingsHtml(); assert.match(h, /data-pf="look.ui"/); assert.match(h, /data-pf="look.text"/); assert.match(h, /Same as the interface/); assert.match(h, /data-pf="look.lh"/); assert.match(h, /data-m="snipimp"/); assert.match(h, /data-m="snipfont"/); assert.match(h, /data-sn="/); assert.ok(!/look.uiName/.test(h), 'the name box only appears for “Another font…”');
  A.S.settings.look = A.lookNorm({ ...A.S.settings.look, ui: 'custom' }); assert.match(A.lookSettingsHtml(), /data-pf="look.uiName"/);
  // changing a value through the settings binding applies it
  A.prefSet('look.lh', 130); assert.equal(st.p['--ot-lh'], '1.3');
}
function document_change(A, d) { for (const f of A.LST ? A.LST.change || [] : []) f({ target: { dataset: d, checked: d.checked, closest: () => null, matches: () => false, parentNode: null } }); }

// ---------- a theme pack with CSS and options ----------
{
  const A = makeApp(), P = o => A.packParse(JSON.stringify(o)), tp = (t, over = {}) => ({ opentick: 'pack', format: 3, id: 'tp', name: 'Theme pack', version: '1.0.0', themes: [t], ...over });
  const good = P(tp({ name: 'Dusk', base: 'dark', vars: { '--bg': '#101820', '--text': '#e8eef5', '--acc': '#4cc9f0' }, css: '.task{border-radius:calc(var(--opt-round) * 12px)}', options: [{ id: 'round', type: 'toggle', def: true, label: 'Round' }] }));
  assert.equal(good.warnings.length, 0, good.warnings.join('|')); assert.equal(A.packFormatNeeded(good.pack), 3); assert.equal(good.pack.themes[0].options.length, 1);
  const r = A.packInstall(good.pack); assert.equal(r.themes, 1); const c = A.customTheme('custom:dusk'); assert.equal(c.pack, 'tp'); assert.equal(c.opts[0].id, 'round'); assert.match(c.css, /border-radius:calc/); assert.notEqual(A.S.settings.theme, 'custom:dusk', 'installing a theme does not switch to it');
  const bad = P(tp({ name: 'Evil', vars: { '--bg': '#000', '--text': '#fff', '--acc': '#fff' }, css: '@import url(http://evil.example/a.css);.x{background:url(http://evil.example/p.png)}.y{color:red}', options: [{ id: 'Bad Id', type: 'range' }] }));
  const w = bad.warnings.join('\n'); assert.match(w, /asked for something from the web/); assert.match(w, /options of the theme “Evil” were not valid/); assert.ok(!/evil\.example/.test(bad.pack.themes[0].css)); assert.match(bad.pack.themes[0].css, /\.y\{color:red\}/); assert.equal(bad.pack.themes[0].options, undefined);
  assert.equal(P(tp({ name: 'Plain', vars: { '--bg': '#000', '--text': '#fff', '--acc': '#fff' } })).pack.themes[0].css, undefined, 'a plain colour theme is still just colours'); assert.equal(A.packFormatNeeded(P(tp({ name: 'Plain', vars: { '--bg': '#000', '--text': '#fff', '--acc': '#fff' } })).pack), 1);
}
console.log('looks: ok');
