// Pack format 6, theme extras (src/js/packlook.js): font, sounds, layout, glass, keyword colours and drawing colours that a theme brings.
import assert from 'node:assert/strict';
import { makeApp } from './harness.mjs';
const J = o => JSON.parse(JSON.stringify(o)), q = JSON.stringify;
const A = makeApp(); A.__run('toast = () => {}; renderMain = () => {};');
const run = code => J(A.__run(code));
A.__run('pkpConfirmDevice()');
const FONT = 'data:font/woff2;base64,' + Buffer.from('not really a font, only checked for its shape').toString('base64');
const THEME = { name: 'Paper & ink', base: 'light', vars: { '--bg': '#fbf7ee', '--text': '#2b2118', '--acc': '#b5532b' },
  font: { ui: 'humanist', text: 'serif', code: 'mono', lh: 112, faces: [{ name: 'Inkwell', data: FONT, weight: 400 }] },
  sounds: { done: [{ freq: 523.25, at: 0, len: 0.12, wave: 'triangle' }, { freq: 784, at: 0.08, len: 0.3, wave: 'sine', gain: 0.8, bell: true }], error: [[180, 0, 0.2, 'square', 0.4]] },
  layout: { rows: 'airy', radius: 14, sidebar: 'right', sidebarWidth: 260, detailWidth: 420 },
  glass: { blur: 30, tint: 55, wall: ['#ffd7ba', '#c9e4de', '#dbcdf0'] },
  kw: { date: '#2f6fb5', prio: '#c0392b' }, draw: { palette: ['#2b2118', '#b5532b', '#2f6fb5'], paper: 'dots', paperColor: '#fffdf5', width: 4 } };
const PACK = { opentick: 'pack', format: 6, id: 'paper-ink', name: 'Paper and ink', version: '1.0.0', themes: [THEME] };

/* 1. reading the file */
const p = A.packParse(JSON.stringify(PACK)); assert.deepEqual(J(p.warnings), [], 'a valid theme raises no warnings: ' + J(p.warnings));
const pk = J(p.pack), look = pk.themes[0].look;
assert.deepEqual(Object.keys(look).sort(), ['draw', 'font', 'glass', 'kw', 'layout', 'sounds'], 'all six parts are kept');
assert.equal(A.__run(`packFormatNeeded(${q(pk)})`), 6, 'a theme with these parts needs format 6');
assert.equal(look.font.ui, 'humanist'); assert.equal(look.font.faces[0].format, 'woff2'); assert.equal(look.font.lh, 110, 'line spacing goes to steps of 5');
assert.deepEqual(look.sounds.done[1], [784, 0.08, 0.3, 'sine', 0.8, 1]); assert.deepEqual(look.sounds.done[0], [523.25, 0, 0.12, 'triangle', 1, 0]);
assert.deepEqual(look.layout, { rows: 'airy', sidebar: 'right', radius: 14, sidebarWidth: 260, detailWidth: 420 });
assert.deepEqual(look.glass.wall, ['#ffd7ba', '#c9e4de', '#dbcdf0']); assert.equal(look.glass.blur, 30);
assert.deepEqual(look.kw, { date: '#2f6fb5', prio: '#c0392b' }); assert.deepEqual(look.draw, { palette: ['#2b2118', '#b5532b', '#2f6fb5'], paper: 'dots', paperColor: '#fffdf5', width: 4 });
const warnOf = f => { const x = JSON.parse(JSON.stringify(PACK)); f(x.themes[0]); return J(A.packParse(JSON.stringify(x)).warnings).join(' | '); };
assert.ok(/not one OpenTick lists/.test(warnOf(t => { t.font.ui = 'Comic Sans'; })), 'an unknown font name is reported');
assert.ok(/font file was left out/.test(warnOf(t => { t.font.faces[0].data = 'https://example.com/x.woff2'; })), 'a font from the web is refused');
assert.ok(/font file was left out/.test(warnOf(t => { t.font.faces[0].data = 'data:image/svg+xml;base64,AAAA'; })), 'only font data is accepted');
assert.ok(/not a sound OpenTick plays/.test(warnOf(t => { t.sounds.boom = [[200, 0, 0.1]]; })));
assert.ok(/no usable notes/.test(warnOf(t => { t.sounds.done = [{ freq: 99999, len: 0.1 }, { freq: 440, len: 9 }]; })), 'out-of-range notes are dropped');
assert.ok(/layout\.rows/.test(warnOf(t => { t.layout.rows = 'huge'; })) && /layout\.radius/.test(warnOf(t => { t.layout.radius = 99; })) && /layout\.nothing/.test(warnOf(t => { t.layout.nothing = 1; })));
assert.ok(/kw\.date/.test(warnOf(t => { t.kw.date = 'red'; })) && /not a kind of word/.test(warnOf(t => { t.kw.bogus = '#ffffff'; })));
assert.ok(/glass\.wall/.test(warnOf(t => { t.glass.wall = ['#ffffff']; })) && /draw\.paper/.test(warnOf(t => { t.draw.paper = 'canvas'; })));
const odd = J(A.packParse(JSON.stringify({ ...PACK, themes: [{ ...THEME, sounds: { done: Array.from({ length: 30 }, () => [440, 0, 0.1]) }, glass: { blur: 9999, tint: -5 } }] })).pack.themes[0].look);
assert.equal(odd.sounds.done.length, 8, 'at most eight notes a sound'); assert.ok(odd.glass.blur <= 60 && odd.glass.tint >= 20, 'glass numbers keep the same limits as the person\'s own');
assert.equal(J(A.packParse(JSON.stringify({ ...PACK, themes: [{ name: 'Plain', base: 'dark', vars: { '--bg': '#111111', '--text': '#eeeeee', '--acc': '#ff8800' } }] })).pack.themes[0]).look, undefined, 'a theme without extras has none');

/* 2. installing it */
A.__run(`packInstall(${q(pk)}, { kind: 'file' }); 0`);
const rec = () => J(A.__run("S.settings.customThemes.find(c => c.pack === 'paper-ink')"));
assert.ok(rec() && rec().look && rec().look.font.faces.length === 1, 'the theme is stored with its extras'); const ID = rec().id;
assert.deepEqual(J(A.__run(`plookParts(customTheme(${q(ID)}).look)`)), ['font', 'sounds', 'layout', 'glass', 'kw', 'draw']);
/* the stored copy goes through the same cleaner when settings are loaded (also after a sync) */
A.__run(`S.settings.customThemes.find(c => c.pack === 'paper-ink').look.layout.radius = 500; S.settings.customThemes.find(c => c.pack === 'paper-ink').look.font.faces[0].data = 'https://x.test/f.woff2'; migrate(S);`);
assert.equal(rec().look.layout.radius, undefined, 'a value out of range does not survive loading'); assert.equal(rec().look.font.faces.length, 0, 'a font that is not embedded does not survive loading');
A.__run(`S.settings.customThemes.find(c => c.pack === 'paper-ink').look = ${q(look)}; 0`);

/* 3. while the theme is selected */
A.__run(`S.settings.theme = ${q(ID)}`);
assert.deepEqual(run('plookActive("kw")'), look.kw); assert.deepEqual(run('plookSound("done")'), { n: look.sounds.done }); assert.equal(run('plookSound("tick")'), null, 'a sound the theme does not set stays OpenTick\'s own');
const css = A.__run(`plookCss(customTheme(${q(ID)}))`);
assert.ok(css.includes('@font-face{font-family:"Inkwell"') && css.includes('format("woff2")'), 'the embedded font is declared');
assert.ok(css.includes(`html:root[data-custom="${ID}"]{`) && /--ot-font:"Segoe UI"/.test(css) && /--ot-text-font:Charter/.test(css) && /--ot-code-font:ui-monospace/.test(css) && css.includes('--ot-lh:1.1;'), css.slice(0, 600));
assert.ok(css.includes('--kw-date:#2f6fb5;') && css.includes('--kw-prio:#c0392b;') && css.includes('--g-wall:radial-gradient(') && css.includes('--dr-paper:#fffdf5;'));
assert.ok(!/url\((?!data:font)/.test(css), 'nothing is fetched from anywhere');
assert.deepEqual(run('glassPack()'), look.glass); assert.deepEqual(run('plookDraw()'), look.draw);
/* a face used by name */
A.__run(`customTheme(${q(ID)}).look.font.ui = 'Inkwell'`); assert.ok(A.__run(`plookCss(customTheme(${q(ID)}))`).includes('--ot-font:"Inkwell",system-ui'), 'a theme can use the font it embeds'); A.__run(`customTheme(${q(ID)}).look.font.ui = 'humanist'`);
/* the person's switches */
A.__run(`S.settings.look = { ...lookNorm(S.settings.look), tp: { sounds: false, kw: false, layout: false } }; S.settings.look = lookNorm(S.settings.look)`);
assert.deepEqual(run('lookNorm(S.settings.look).tp'), { sounds: false, kw: false, layout: false }); assert.equal(run('plookActive("sounds")'), null); assert.equal(run('plookSound("done")'), null, 'switched off: the person\'s own sounds are heard');
const css2 = A.__run(`plookCss(customTheme(${q(ID)}))`); assert.ok(!css2.includes('--kw-date') && css2.includes('--ot-font'), 'only the parts switched off are left out');
assert.equal(A.__run('lookNorm({ tp: { font: true, glass: false, junk: false } }).tp.junk'), undefined, 'only known parts are kept'); assert.deepEqual(run('lookNorm({ tp: { font: true, glass: false } }).tp'), { glass: false });
A.__run('S.settings.look = lookNorm(null)');

/* 4. layout attributes (a root element with a style and attributes, as the browser has) */
A.__run(`document.documentElement = { dataset: {}, attrs: {}, style: { setProperty(k, v) { this[k] = v; }, removeProperty(k) { delete this[k]; } }, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; } }; S.settings.ui.sideW = 300; S.settings.ui.detailW = 380; plookApply();`);
const root = () => J(A.__run('({ a: document.documentElement.attrs, s: { r: document.documentElement.style["--pl-r"], sw: document.documentElement.style["--pl-sw"], dw: document.documentElement.style["--pl-dw"] } })'));
assert.deepEqual(root().a, { 'data-pl-rows': 'airy', 'data-pl-side': 'right', 'data-pl-r': '1', 'data-pl-sw': '1', 'data-pl-dw': '1' }); assert.deepEqual(root().s, { r: '14px', sw: '260px', dw: '420px' });
A.__run('S.settings.ui.sideW = 340; plookApply();'); assert.equal(root().a['data-pl-sw'], undefined, 'a sidebar the person has resized keeps the person\'s width'); assert.equal(root().a['data-pl-dw'], '1');
A.__run('S.settings.look = { ...lookNorm(null), tp: { layout: false } }; plookApply();'); assert.deepEqual(root().a, {}, 'switched off: no layout attributes'); A.__run('S.settings.look = lookNorm(null)');
A.__run(`S.settings.theme = 'light'; plookApply();`); assert.deepEqual(root().a, {}, 'another theme: nothing of this one stays'); assert.equal(root().s.r, undefined);

/* 5. theme files written as JSON take the same parts, and a theme export keeps them */
const T2 = A.__run(`themeImport(${q(JSON.stringify({ name: 'Json look', base: 'dark', vars: { '--bg': '#101010', '--text': '#eeeeee', '--acc': '#33aaff' }, layout: { rows: 'tight' }, kw: { time: '#44ccaa' } }))}, 'x.json', false)`);
assert.deepEqual(J(T2.rec.look), { layout: { rows: 'tight' }, kw: { time: '#44ccaa' } }, 'a theme file can carry them too');
/* syncing: the parts ride along with the theme */
assert.ok(run('S.settings.customThemes.some(c => c.look)')); assert.equal(run('PREF_SYNC.customThemes'), null);
console.log('packlook: ok');
