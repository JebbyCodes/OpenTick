// Contrast of every built-in theme (WCAG 2.1: SC 1.4.3 text 4.5:1 and SC 1.4.11 graphics 3:1) and of the drawing editor's own marks on each theme.
// A pair that fails today is listed in KNOWN with the ratio it has: the test fails when a NEW pair falls under its limit, when a listed pair gets worse, and
// when a listed pair now passes (so the list only ever shrinks). The colours are the theme's own tokens, read from src/styles.css.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeApp } from './harness.mjs';
const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
const A = makeApp({ store: {} }), run = c => JSON.parse(JSON.stringify(A.__run(c))), q = JSON.stringify;
const themes = {};
for (const m of css.matchAll(/:root(?:,:root)?\[data-theme=([\w-]+)\]\{([^}]*)\}/g)) { const o = {}; for (const t of m[2].matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{3,6})\b/g)) o[t[1]] = t[2]; themes[m[1]] = o; }
assert.ok(Object.keys(themes).length >= 8, 'found the themes: ' + Object.keys(themes));
const ratio = (a, b) => run(`drContrast(${q(a)}, ${q(b)})`);
const hex = h => run(`drHex(drRgb(${q(h)}))`);
// the pairs, with the limit each must reach
const PAIRS = [['text', 'bg', 4.5, 'body text'], ['text', 'side', 4.5, 'text in the sidebar'], ['text', 'card', 4.5, 'text on a card'], ['muted', 'side', 4.5, 'secondary text in the sidebar'], ['muted', 'card', 4.5, 'secondary text on a card'], ['muted', 'bg', 4.5, 'secondary text'], ['on-acc', 'acc', 4.5, 'text on an accent button'], ['acc', 'bg', 3, 'accent controls'], ['red', 'bg', 3, 'error marks']];
const found = {};
for (const [name, t] of Object.entries(themes)) {
  for (const [f, b, lim, what] of PAIRS) { if (!t[f] || !t[b]) continue; const r = ratio(hex(t[f]), hex(t[b])); if (r < lim - 1e-9) found[`${name}: ${what} (--${f} on --${b}) needs ${lim}`] = Math.round(r * 100) / 100; }
}
// the editor marks do not depend on the tokens above except the desk colour, so every desk a theme can make is tried: the theme's background, side and its 9% text mix
for (const [name, t] of Object.entries(themes)) for (const paper of ['#ffffff', '#fffbe6', '#1c1c1e', '#000000']) for (const view of ['light', 'dark']) {
  const mix = run(`drHex(drRgb(${q(t.bg)}).map((v, i) => v * 0.91 + drRgb(${q(t.text)})[i] * 0.09))`), shown = run(`drShownPaper(${q(paper)}, ${q(view)})`), c = run(`drChrome(${q(shown)}, ${q(mix)})`);
  for (const k of ['edge']) { const r1 = ratio(c[k], mix), r2 = ratio(c[k], shown); assert.ok(r1 >= 3 && r2 >= 3, `${name}/${paper}/${view}: the page edge ${c[k]} is ${r1.toFixed(2)} against the desk and ${r2.toFixed(2)} against the paper`); }
  for (const k of ['acc', 'ring']) { const r = ratio(c[k], shown); assert.ok(r >= 3, `${name}/${paper}/${view}: ${k} ${c[k]} is ${r.toFixed(2)} on the paper`); }
}
const KNOWN = JSON.parse(readFileSync(new URL('./contrast-known.json', import.meta.url), 'utf8'));
const fresh = Object.keys(found).filter(k => !(k in KNOWN)), worse = Object.keys(found).filter(k => k in KNOWN && found[k] < KNOWN[k] - 0.01), fixed = Object.keys(KNOWN).filter(k => !(k in found));
if (process.env.UPDATE_CONTRAST) { console.log(JSON.stringify(found, null, 1)); process.exit(0); }
assert.deepEqual(fresh, [], 'new pairs under their limit: ' + fresh.map(k => `${k} = ${found[k]}`).join('; '));
assert.deepEqual(worse, [], 'pairs that got worse: ' + worse.map(k => `${k}: ${KNOWN[k]} -> ${found[k]}`).join('; '));
assert.deepEqual(fixed, [], 'these pairs pass now: remove them from test/contrast-known.json: ' + fixed.join('; '));
console.log(`contrast: ok (${Object.keys(themes).length} themes; ${Object.keys(KNOWN).length} known pair(s) under their limit)`);
