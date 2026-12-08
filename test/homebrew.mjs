// The Homebrew cask: the template, the script that fills it in, and the workflow that proposes it. A checksum is never invented,
// nothing tells anyone to switch macOS's checks off, and the file name the cask downloads is the one the release really has.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { render, sha256File, TEMPLATE } from '../scripts/release/homebrew-cask.mjs';
const root = join(dirname(fileURLToPath(import.meta.url)), '..'), rd = p => readFileSync(join(root, p), 'utf8');
const tmpl = readFileSync(TEMPLATE, 'utf8'), pkg = JSON.parse(rd('package.json')), V = pkg.version;
const H = createHash('sha256').update('a real file would go here').digest('hex');

// 1. it fills in a cask that says what it should
const cask = render({ version: V, sha256: H });
assert.ok(cask.includes(`version "${V}"`) && cask.includes(`sha256 "${H}"`) && !/\{\{|\}\}/.test(cask), 'both values are in and no placeholder is left');
assert.ok(/^cask "opentick" do$/m.test(cask) && /app "OpenTick\.app"/.test(cask) && /homepage "https:\/\/github\.com\/JebbyCodes\/OpenTick"/.test(cask));
// the file it downloads is the file the release has (the same rule the release notes use)
const assets = rd('scripts/release/collect-assets.mjs'); assert.ok(assets.includes("R('^OpenTick_{v}_universal\\\\.dmg$')"), 'the release names the macOS file OpenTick_<version>_universal.dmg');
assert.ok(cask.includes('/releases/download/v#{version}/OpenTick_#{version}_universal.dmg'), 'and the cask downloads exactly that');
// the app is the one Tauri builds: its product name and identifier
const conf = JSON.parse(rd('src-tauri/tauri.conf.json')); assert.equal(conf.productName, 'OpenTick'); assert.ok(cask.includes(conf.identifier) && cask.split(conf.identifier).length > 3, 'zap paths use the real bundle identifier');
// 2. nothing that gets around macOS's checks, and no way to skip the checksum
for (const bad of [':no_check', '--no-quarantine', 'no_quarantine', 'xattr', 'spctl', 'quarantine', 'sudo']) assert.ok(!tmpl.replace(/#.*$/gm, '').includes(bad) , 'the template must not contain ' + bad);
assert.match(cask, /Open Anyway/); assert.match(cask, /Control-click/); assert.match(cask, /SHA-256/);
for (const f of ['docs/HOMEBREW.md', 'packaging/homebrew/TAP-README.md', '.github/workflows/publish-homebrew.yml']) {
  const t = rd(f); for (const m of t.matchAll(/(--no-quarantine|xattr -[a-z]|spctl --master-disable)/g)) { const line = t.slice(Math.max(0, m.index - 120), m.index + 80); assert.ok(/(do not|never|no |not run|nor |without|neither)/i.test(line), f + ': ' + m[0] + ' only appears in a sentence that forbids it: ' + line); }
}
// 3. it refuses what it cannot vouch for
for (const v of ['', 'v0.10.1', '0.10', '0.10.1-beta.1', '0.10.1; rm -rf /', undefined]) assert.throws(() => render({ version: v, sha256: H }), /stable version/, 'version: ' + v);
for (const h of ['', 'abc', 'A'.repeat(64), H.toUpperCase(), H.slice(1), H + '0', '0'.repeat(64), 'f'.repeat(64), undefined, 'TODO', H.replace(/.$/, 'g')]) assert.throws(() => render({ version: V, sha256: h }), /checksum|SHA-256/, 'checksum: ' + h);
assert.throws(() => render({ version: V, sha256: H, template: 'cask "x" do\nend\n' }), /lost its/);
assert.throws(() => render({ version: V, sha256: H, template: tmpl + '\n{{other}}\n' }), /not filled in/);
// 4. the command line: hashes a real file itself, refuses a tiny or missing one, writes nothing when it refuses
const dir = mkdtempSync(join(tmpdir(), 'brew-')), dmg = join(dir, 'OpenTick.dmg'); writeFileSync(dmg, Buffer.alloc(4096, 7)); const out = join(dir, 'opentick.rb');
let r = spawnSync('node', [join(root, 'scripts/release/homebrew-cask.mjs'), '--version', V, '--dmg', dmg, '--out', out], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr);
assert.ok(rd2(out).includes(`sha256 "${createHash('sha256').update(Buffer.alloc(4096, 7)).digest('hex')}"`), 'the checksum is the real one of the file');
function rd2(p) { return readFileSync(p, 'utf8'); }
writeFileSync(dmg, 'tiny'); const out2 = join(dir, 'never.rb'); r = spawnSync('node', [join(root, 'scripts/release/homebrew-cask.mjs'), '--version', V, '--dmg', dmg, '--out', out2], { encoding: 'utf8' }); assert.notEqual(r.status, 0); assert.ok(!readdirSync(dir).includes('never.rb'), 'nothing is written when it refuses');
r = spawnSync('node', [join(root, 'scripts/release/homebrew-cask.mjs'), '--version', V, '--out', out2], { encoding: 'utf8' }); assert.notEqual(r.status, 0, 'no checksum and no file: refuses');
r = spawnSync('node', [join(root, 'scripts/release/homebrew-cask.mjs'), '--version', V + '-beta.1', '--sha256', H, '--out', out2], { encoding: 'utf8' }); assert.notEqual(r.status, 0, 'a pre-release is not put in the tap');
// 5. Ruby accepts it, when Ruby is here (it is on macOS runners)
const ruby = spawnSync('ruby', ['-c', out], { encoding: 'utf8' }); if (ruby.error) console.log('ruby not found: syntax check skipped'); else assert.equal(ruby.status, 0, 'ruby -c: ' + ruby.stdout + ruby.stderr);
// 6. the workflow: stable only, a token, the real file, compared with SHA256SUMS, a pull request and never a push
const wf = rd('.github/workflows/publish-homebrew.yml'), rel = rd('.github/workflows/release.yml');
assert.ok(wf.includes('OPENTICK_HOMEBREW_TOKEN') && wf.includes('Homebrew skipped') && wf.includes('steps.gate.outputs.ready'), 'skips itself without its token');
assert.ok(/SHA256SUMS\.txt/.test(wf) && /\[ "\$listed" = "\$actual" \]/.test(wf), 'compares the file it hashed with the release\'s SHA256SUMS.txt and stops if they differ');
assert.ok(/peter-evans\/create-pull-request/.test(wf) && !/git push|push:/.test(wf.replace(/#.*$/gm, '')), 'a pull request, never a push');
assert.ok(/\^\[0-9\]\+\\\.\[0-9\]\+\\\.\[0-9\]\+\$/.test(wf), 'a stable tag only');
assert.match(rel, /publish-homebrew:\n[\s\S]*?needs: \[prepare, release\]\n\s+if: \$\{\{ !cancelled\(\) && needs\.release\.result == 'success' && needs\.prepare\.outputs\.stable == 'true' \}\}\n\s+uses: \.\/\.github\/workflows\/publish-homebrew\.yml/, 'called by Release after the release exists, for stable releases only');
assert.ok(/needs: \[prepare, tests[^\]]*publish-homebrew/.test(rel), 'and it is in the summary');
assert.ok(rd('docs/RELEASING.md').includes('publish-homebrew.yml') && rd('docs/RELEASING.md').includes('OPENTICK_HOMEBREW_TOKEN'), 'documented in RELEASING.md');
assert.ok(rd('README.md').includes('brew install --cask'), 'the README tells people how to install it');
console.log('homebrew cask: ok');
