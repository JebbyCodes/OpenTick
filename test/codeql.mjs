// Regression tests for the faults CodeQL code scanning reported in the app (and the ones found next to them while fixing those).
// Each block feeds the input that used to get through and checks the ordinary input still comes out as before.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeApp, fakeIndexedDB, q } from './harness.mjs';

const step = (name, fn) => Promise.resolve().then(fn).then(() => console.log('  ok  ' + name), e => { console.error('  FAIL  ' + name); throw e; });
const A = makeApp({ store: {} });
const J = o => JSON.parse(JSON.stringify(o));

await step('markdown: an escaped entity is decoded once, not twice', () => {
  assert.equal(A.ev(`MD_UNESC(${q('&amp;lt;b&amp;gt; &amp; &quot;x&quot; &#39;')})`), '&lt;b&gt; & "x" \'');
});

await step('note titles: typed angle brackets stay, markup goes', () => {
  assert.equal(A.ev(`mdPlain(${q('**bold** a < b > c <script>')})`), 'bold a < b > c <script>');
});

await step('icon packs: a hostile transform is refused at once, a normal one is kept', () => {
  const t0 = Date.now();
  assert.equal(A.ev(`icoAttr('transform', ${q('scale(' + '\t)scale('.repeat(26) + '!')})`), '');
  assert.ok(Date.now() - t0 < 3000, `the pattern backtracked for ${Date.now() - t0} ms`); // (instant now; the old pattern took over ten seconds)
  for (const ok of ['translate(1 2) rotate( 45 )', 'matrix(1,0,0,1,0,0)', ' scale(2)  ']) assert.equal(A.ev(`icoAttr('transform', ${q(ok)})`), ok.trim());
  assert.match(A.ev(`icoSvg(${q('<!<!-- -->-- note --><svg viewBox="0 0 24 24"><path d="M1 1h2"/></svg>')}).b`), /M1 1h2/);
});

await step('themes: what one removal joins together is removed too', () => {
  const clean = css => A.ev(`themeClean(${q(css)})`);
  for (const hostile of [
    'a{background:u</style>rl(http://evil.example/x)}', '@imp<style>ort "http://evil.example/a.css";', 'a{b:exp<style>ression(1)}',
    'a{background:url("http://evil.example/x)")}', "a{background:url('http://evil.example/\"')}", 'a{background:url(http://evil.example/never-closed',
    'a{b:"<style "}c{background:u\\72l(//evil.example/x)}', '<sty<style>le>x',
  ]) assert.doesNotMatch(clean(hostile), /evil\.example|<\/?style[^>]*>|@import|expression\(/i, hostile + ' -> ' + clean(hostile));
  assert.equal(clean('<sty'.repeat(9) + '<style>' + 'le>'.repeat(9) + 'x'), 'x', 'tags hidden inside tags all go');
  assert.equal(clean('<sty'.repeat(100) + '<style>' + 'le>'.repeat(100) + 'x'), '', 'CSS built to outlast the cleaning is dropped whole');
  for (const benign of ['a{color:red}', 'a{background:url(data:image/png;base64,AA==)}', 'a{fill:url(#g)}', 'a{background:url("data:image/svg+xml,<svg xmlns=\'http://www.w3.org/2000/svg\'/>")}', 'a::after{content:"\\201C"}'])
    assert.equal(clean(benign), benign);
  assert.equal(clean('/* @name Mine */a{color:red}'), 'a{color:red}', 'comments go');
  assert.equal(A.ev(`themeVar(${q(':root{--bg.x:#000;--bg:#fff}')}, '--bg')`), '#fff');
});

await step('themes: a quote, a line break or a comment cannot hide a remote address from the cleaner', () => {
  const clean = css => A.ev(`themeClean(${q(css)})`), E = 'http://evil.example/x';
  for (const hostile of [
    `a{content:"url(#";background:url(${E})}`, `a{content:"url("#;background:url(${E});content:")"}`, `a{x:url("data:image/,\r);background:url(${E});y:")}`,
    `a{x:url(')}b{background:\\75rl(${E})}`, `a{b:"\r;background:\\75rl(${E})}`, `a{b:"\f;background:\\75rl(${E})}`, `a{x:#url(a"b) " ;}b{background:url(${E})}`,
    `a{background:url("${E}" x())}`, `a{background:URL( '${E}' )}`,
  ]) { // text inside a string loads nothing, so strings are emptied before looking (an address written as url("…") is kept and looked at)
    const code = clean(hostile).replace(/(url\(\s*)?("(?:[^"\\\n]|\\[\s\S])*"|'(?:[^'\\\n]|\\[\s\S])*')/gi, (m, u) => (u ? m : '""'));
    assert.doesNotMatch(code, /(?:url\(\s*["']?|\\75rl\()http:/i, hostile + ' -> ' + clean(hostile));
  }
  // words that a comment kept apart stay apart: the result is stored and shown as it is, so nothing may strip it afterwards
  for (const split of [`a{background:u/*@name*/rl(${E})}`, `@imp/*@base*/ort "${E}";`, `a{background:u/**/rl(${E})}`]) {
    const css = A.ev(`themeNormalise(${q(':root{--bg:#000}' + split)}, 't.css').css`);
    assert.doesNotMatch(css, /url\(\s*["']?http|@import/i, split + ' -> ' + css);
  }
  for (const benign of ['.a{content:"url("} b{color:red}', 'div/**/.x:hover{margin:0 1px}', '.s{grid-template-areas:"a b" "c d"}', 'a::after{content:"see http://example.com/x"}'])
    assert.equal(clean(benign), benign);
});

await step('drawings: nothing that runs or loads survives in an exported or imported SVG', () => {
  const safe = svg => A.ev(`drSvgSafe(${q(svg)})`);
  const wrap = body => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:x="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">${body}</svg>`;
  for (const hostile of [
    '<script>alert(1)</script>', '<x:script>alert(1)</x:script>', '<scr<script></script>ipt>alert(1)</script>', '<SCRIPT >alert(1)</SCRIPT >',
    '<rect onload="alert(1)"/>', '<rect ONLOAD=alert(1) />', '<a xlink:href="&#106;avascript:alert(1)"><text>t</text></a>', '<a href="data:text/html,x">t</a>',
    '<image href="http://evil.example/x.png"/>', '<style>a{fill:u&#114;l(http://evil.example/x)}</style>', '<style><![CDATA[@import "http://evil.example/a.css";]]></style>',
    '<rect style="fill:u\\72l(http://evil.example/x)"/>', '<rect fill="url(http://evil.example/x)"/>', '<foreignObject><div><script>1</script></div></foreignObject>',
    '<set attributeName="href" to="javascript:alert(1)"/>', '<g xml:base="http://evil.example/"><use href="#a"/></g>',
  ]) assert.doesNotMatch(safe(wrap(hostile)), /<(\w+:)?script|\son\w+\s*=|javascript:|data:text|evil\.example|foreignObject|<set\b/i, hostile + ' -> ' + safe(wrap(hostile)));
  assert.doesNotMatch(safe('<!DOCTYPE svg [<!ENTITY a "b">]>' + wrap('')), /DOCTYPE|ENTITY/);
  const kept = wrap('<image href="data:image/png;base64,AA==" width="4"/><image xlink:href="data:image/jpeg;base64,AA=="/><use href="#p" opacity="0.5"/><path id="p" d="M0 0L4 4" fill="url(#g)"/><text>javascript: is only a word here &lt;script&gt;</text><style>.a{fill:red}</style>');
  assert.equal(safe(kept), kept, 'a clean picture is not changed at all (embedded images stay embedded)');
  const file = A.ev(`drToSvg({ id: 'd1', name: 'A <b> & "c"', w: 100, h: 80, bg: 'grid', paper: '#ffffff', strokes: [{ k: 'text', c: '#000000', s: 12, o: 1, p: [1, 2], t: 'x < y' }, { k: 'rect', c: '#000000', w: 2, o: 1, p: [1, 1, 9, 9] }] })`);
  assert.equal(safe(file), file.replace(/^<\?xml[^>]*\?>/, ''), 'OpenTick’s own export passes through unchanged');
  for (const big of [wrap('<a x="'.repeat(20000)), '<!DOCTYPE ' + 'x'.repeat(2e5), '<!x [' + ' '.repeat(2e5), '<script>'.repeat(5e4) + '</b>'.repeat(5e4)]) {
    const t0 = Date.now(); safe(big); assert.ok(Date.now() - t0 < 3000, `hostile input took ${Date.now() - t0} ms: ${big.slice(0, 40)}`); // (tens of seconds if a pattern or a search is quadratic)
  }
});

await step('copying a table: a backslash in front of a pipe does not split the cell', () => {
  const cell = text => ({ tagName: 'TD', childNodes: [{ nodeType: 3, nodeValue: text }] });
  const table = { querySelectorAll: () => [{ children: ['a\\|b', 'C:\\Users\\me', 'x|y'].map(cell) }] };
  const row = A.clipTable(table, { pre: false }).split('\n')[0];
  assert.equal(row, '| a\\\\\\|b | C:\\Users\\me | x\\|y |');
  assert.equal(A.ev(`mdCells(${q(row)})`).length, 3);
});

await step('pasting: the HTML is rebuilt from an allow list before the browser parses it', () => {
  const scrub = html => A.ev(`clipScrub(${q(html)})`);
  for (const hostile of [
    '<script>alert(1)</script>', '<SCRIPT >alert(1)</SCRIPT >', '<img src=x onerror=alert(1)>', '<p onclick="alert(1)">t</p>', '<a href="javascript:alert(1)">t</a>', '<a href="&#106;avascript:alert(1)">t</a>',
    '<a href="data:text/html,x">t</a>', '<iframe src="http://evil.example/"></iframe>', '<object data="http://evil.example/x"></object>', '<embed src="http://evil.example/x">', '<form action="http://evil.example/"><button formaction="http://evil.example/">b</button></form>',
    '<div style="background:url(http://evil.example/x)">t</div>', '<svg><a xlink:href="javascript:1"><script>1</script></a></svg>', '<style>@import "http://evil.example/a.css";</style>', '<base href="http://evil.example/">', '<meta http-equiv="refresh" content="0;url=http://evil.example/">',
  ]) assert.doesNotMatch(scrub(hostile), /<(script|iframe|object|embed|svg|style|base|meta)\b|\son\w+=|javascript:|data:|evil\.example|action=/i, hostile + ' -> ' + scrub(hostile));
  // what Markdown is made from survives
  assert.equal(scrub('<p>a &amp; <b>b</b> <a href="https://x.example/?a=1&amp;b=2" onclick="x()">l</a></p>'), '<p>a &amp; <b>b</b> <a href="https://x.example/?a=1&amp;b=2">l</a></p>');
  assert.equal(scrub('<span style="font-size:11pt;font-weight:700">x</span><o:p></o:p>'), '<span style="font-weight:bold;">x</span><ot-x></ot-x>');
  assert.equal(scrub('<pre><code class="language-js">a < b</code></pre>'), '<pre><code class="language-js">a &lt; b</code></pre>');
  assert.equal(scrub('one<!-- c -->two<!-->three'), 'one<!---->two<!---->three');
  for (const big of ['<a '.repeat(2e5), '<a x="'.repeat(1e5), '<!--'.repeat(2e5), '<script>'.repeat(5e4), '<a b' + ' '.repeat(5e5), '<p ' + 'x='.repeat(3e5), '<'.repeat(3e5)]) {
    const t0 = Date.now(); scrub(big); assert.ok(Date.now() - t0 < 3000, `hostile input took ${Date.now() - t0} ms: ${big.slice(0, 40)}`);
  }
});

await step('the app bridge: an app name never reaches inherited members of the paired apps', async () => {
  const B = makeApp({ store: {} });
  B.__run('brCfg().on = true');
  const call = async app => (await B.bridgeCall({ cmd: 'tasks.list', app, token: 'x', args: {} })).error.code;
  assert.equal(await call('__proto__'), 'bad_args');
  for (const app of ['constructor', 'prototype', 'never.paired']) assert.equal(await call(app), 'unauthorized', app);
  assert.equal(B.ev(`String([({}).used, Object.used, Object.prototype.used])`), ',,');
});

await step('cloud sign-ins: tokens in the secure store are never copied back out readable', async () => {
  const fakeOs = () => {
    const m = new Map(), T = { m, failSet: false };
    T.core = { async invoke(cmd, a) { if (cmd === 'secret_probe') return 'os'; if (cmd === 'secret_set') { if (T.failSet) throw new Error('keyring locked'); m.set(a.name, a.value); return null; } if (cmd === 'secret_get') return m.get(a.name) ?? null; m.delete(a.name); return null; } };
    return T;
  };
  const boot = async T => { const store = {}, indexedDB = fakeIndexedDB(), B = makeApp({ store, indexedDB }); B.win.__TAURI__ = T; await B.secretInit(); return { B, store, indexedDB }; };
  const reread = async f => { const C = makeApp({ store: f.store, indexedDB: f.indexedDB }); await C.clReady(); return C.ev('CL.tok.gdrive && CL.tok.gdrive.refresh'); }; // (what a restart reads from storage)
  const save = async (B, refresh) => { B.__run(`CL.cfg = CL.cfg || {}; CL.tok.gdrive = { access: 'a', refresh: ${q(refresh)}, exp: 1 }; CL.secOk = true; cloudSave();`); await B.cloudDrain(); };
  const T = fakeOs(), { B, store } = await boot(T);
  await save(B, 'REFRESH-ONE');
  assert.equal(store['opentick.cloud.v1.sec'], '{"os":1}');
  T.failSet = true; await save(B, 'REFRESH-TWO');
  assert.ok(!JSON.stringify(store).includes('REFRESH-'), 'the store failed: still no readable copy');
  assert.equal(store['opentick.cloud.v1.sec'], '{"os":1}');
  T.failSet = false; await save(B, 'REFRESH-THREE');
  assert.match(T.m.get('opentick.cloud.tokens'), /REFRESH-THREE/, 'the next save puts them in');
  const U = fakeOs(); U.failSet = true; const first = await boot(U); await save(first.B, 'REFRESH-NEW');
  assert.ok(!JSON.stringify(first.store).includes('REFRESH-'), 'never in the store: not readable there either');
  assert.equal(await reread(first), 'REFRESH-NEW', 'and it stays where it was (sealed), so the sign-in is not lost');
  const now = (C, refresh) => C.__run(`CL.cfg = CL.cfg || {}; CL.tok.gdrive = { access: 'a', refresh: ${q(refresh)}, exp: 1 }; CL.secOk = true; cloudSave();`); // without waiting for the queue
  const V = fakeOs(), quit = await boot(V); now(quit.B, 'REFRESH-QUIT');
  assert.ok(!JSON.stringify(quit.store).includes('REFRESH-'), 'not even for a moment is it written readable');
  await quit.B.cloudDrain(); assert.equal(quit.store['opentick.cloud.v1.sec'], '{"os":1}');
  const H = fakeOs(), hang = await boot(H), answer = H.core.invoke; H.core.invoke = (c, a) => c === 'secret_set' ? new Promise(() => {}) : answer(c, a); now(hang.B, 'REFRESH-HANG');
  for (let i = 0; i < 200 && !hang.store['opentick.cloud.v1.sec']; i++) await new Promise(r => setTimeout(r, 5));
  assert.equal(await reread(hang), 'REFRESH-HANG', 'a store that never answers: the new sign-in is already on disk, sealed');
  const W = fakeOs(); W.failSet = true; const out = await boot(W); now(out.B, 'REFRESH-GONE');
  out.B.__run(`delete CL.tok.gdrive; cloudSave();`); await out.B.cloudDrain();
  assert.ok(!JSON.stringify(out.store).includes('REFRESH-'), 'signed out while a write was waiting: nothing brings the tokens back');
  const X = fakeOs(), two = await boot(X); now(two.B, 'REFRESH-A'); now(two.B, 'REFRESH-B'); await two.B.cloudDrain();
  assert.match(X.m.get('opentick.cloud.tokens'), /REFRESH-B/); assert.equal(two.store['opentick.cloud.v1.sec'], '{"os":1}', 'two saves in a row: the newest is in the store');
});

await step('workflows: a build only ever moves to the default branch or a version tag', () => {
  if (process.platform === 'win32') return console.log('      (skipped on Windows: the step is a bash script; CI runs it)');
  const script = readFileSync(new URL('../.github/actions/use-build-commit/action.yml', import.meta.url), 'utf8').split('\n      run: |\n')[1].replace(/^ {8}/gm, '');
  const dir = mkdtempSync(join(tmpdir(), 'ot-commit-'));
  try {
    const git = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    const origin = join(dir, 'origin'), work = join(dir, 'work');
    git(dir, 'init', '-q', '-b', 'main', origin);
    const commit = name => { writeFileSync(join(origin, 'f'), name); git(origin, 'add', 'f'); git(origin, 'commit', '-qm', name); return git(origin, 'rev-parse', 'HEAD'); };
    const started = commit('one'), old = commit('two');
    git(origin, 'checkout', '-qb', 'side'); const stray = commit('stray'), light = (git(origin, 'checkout', '-qb', 'rel'), commit('light'));
    git(origin, 'tag', 'v1.0.0', light); const annotated = commit('annotated'); git(origin, 'tag', '-a', '-m', 'x', 'v1.1.0', annotated);
    const other = commit('other'); git(origin, 'tag', 'nightly', other);
    git(origin, 'checkout', '-q', 'main'); const tip = commit('three');
    git(origin, 'config', 'uploadpack.allowAnySHA1InWant', 'true'); // (GitHub allows fetching a commit by its id)
    const run = wanted => {
      rmSync(work, { recursive: true, force: true });
      git(dir, 'init', '-q', work); git(work, 'remote', 'add', 'origin', origin); git(work, 'fetch', '-q', '--depth=1', 'origin', started); git(work, 'checkout', '-q', '--detach', started);
      const r = spawnSync('bash', ['-c', script], { cwd: work, encoding: 'utf8', env: { ...process.env, WANTED: wanted, DEFAULT_BRANCH: 'main' }, timeout: 30000 });
      return { ok: r.status === 0, at: git(work, 'rev-parse', 'HEAD'), out: r.stdout + r.stderr };
    };
    for (const [name, wanted, want] of [['nothing asked', '', started], ['the run’s own commit', started, started], ['the tip of main', tip, tip], ['a tagged commit', light, light], ['an annotated tag’s commit', annotated, annotated]]) {
      const r = run(wanted); assert.ok(r.ok && r.at === want, `${name}: ${r.out}`);
    }
    for (const [name, wanted] of [['a commit on a side branch', stray], ['an untagged older commit', old], ['a commit under another tag', other], ['a branch name', 'side'], ['a short id', tip.slice(0, 12)], ['shell text', '$(touch pwned)'], ['two lines', tip + '\n::warning::x']]) {
      const r = run(wanted); assert.ok(!r.ok && r.at === started, `${name} must be refused: ${r.out}`); assert.match(r.out, /::error::/);
      assert.doesNotMatch(r.out, /^::warning::x/m, 'an unchecked value is never printed');
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

console.log('code scanning regression tests passed');
process.exit(0);
