#!/usr/bin/env node
// Pushing a tag is the whole release procedure. This is what makes that safe: given the tag, it brings every file in the repository to that
// version, so nobody has to run `npm run bump` first and nothing can be forgotten.
//
//   node scripts/release/sync-version.mjs --tag v0.11.0            do it (the Release workflow runs this and commits the result)
//   node scripts/release/sync-version.mjs --tag v0.11.0 --check    change nothing; exit 1 when the files do not already match the tag
//
// What it does, in order:
//   1. checks the tag is a version (v1.2.3 or v1.2.3-beta.1) that is not older than package.json (a release cannot go backwards)
//   2. CHANGELOG.md: if there is no finished "## 1.2.3" section, writes one from the commits since the previous tag (changelog.mjs);
//      a section somebody wrote by hand is left alone
//   3. package.json, package-lock.json, tauri.conf.json, Cargo.toml / Cargo.lock, snapcraft.yaml, the MSIX manifest, the F-Droid recipe,
//      the README's "What's new" and the F-Droid changelog file (bump-version.mjs: setVersion)
//   4. docs/TIMELINE.md (timeline.mjs) and the licence data (licenses.mjs), so the checks in `npm test` cannot fail on them
//   5. proves it worked: every file agrees, the release notes exist, and no other tracked file still names the old version
// With GITHUB_OUTPUT set it reports `changed=true|false` and `version=`.
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync, appendFileSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { setVersion, versions, problems, FILES, changelogSection, fastlaneText } from './bump-version.mjs';
import { applySection, groupCommits, previousTag, commitsSince, cmpVersion } from './changelog.mjs';
import { build as buildTimeline, OUT as TIMELINE } from './timeline.mjs';
import { androidVersionCode } from '../android/check-android-version.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const P = f => join(root, f), rd = f => readFileSync(P(f), 'utf8');
const arg = n => { const i = process.argv.indexOf('--' + n); return i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : ''; };
const fail = msg => { console.error(`::error title=Release version sync::${msg}`); console.error(msg); process.exit(1); };
export const TAG = /^v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/;

// text files that may legitimately name an old version (history, lock files, screenshots of an older release, tests)
const ALLOW = [/^CHANGELOG\.md$/, /^docs\/TIMELINE\.md$/, /^docs\/RELEASE-CHECKS-/, /^package-lock\.json$/, /^src-tauri\/Cargo\.lock$/, /^docs\/images\//, /^docs\/SCREENSHOTS\.md$/,
  /^node_modules\//, /^dist\//, /^test\//, /^src\/js\/licenses\.gen\.js$/, /^\.git\//, /^src-tauri\/(target|gen)\//, /\.(png|jpg|jpeg|gif|webp|ico|icns|woff2?|ttf|zip|gz|jks|keystore|bin)$/i,
  /^docs\/fdroid\/metadata/, /^fastlane\/metadata\/android\/[^/]+\/changelogs\//, /^src-tauri\/icons\//];
export function staleFiles(oldV, newV) {
  if (!oldV || oldV === newV) return [];
  const out = [], re = new RegExp(`(?<![\\d.])${oldV.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\d])`);
  let files = null;
  try { files = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 26 }).split('\n').filter(Boolean); } catch { /* not a git checkout */ }
  if (!files) { files = []; const walk = d => { for (const n of readdirSync(P(d || '.'))) { const rel = d ? `${d}/${n}` : n; if (/^(node_modules|dist|\.git|target)$/.test(n)) continue; const st = statSync(P(rel)); st.isDirectory() ? walk(rel) : files.push(rel); } }; walk(''); }
  for (const f of files) {
    if (ALLOW.some(r => r.test(f)) || !existsSync(P(f))) continue;
    let t; try { if (statSync(P(f)).size > 2e6) continue; t = rd(f); } catch { continue; }
    if (t.includes('\u0000')) continue;
    const line = t.split('\n').findIndex(l => re.test(l)); if (line >= 0) out.push({ file: f, line: line + 1 });
  }
  return out;
}

export function sync(tag, { date = '', quiet = false } = {}) {
  const m = TAG.exec(tag); if (!m) throw new Error(`"${tag}" is not a release tag like v1.2.3 or v1.2.3-beta.1`);
  const v = m[1], was = JSON.parse(rd(FILES.pkg)).version, log = (...a) => { if (!quiet) console.log(...a); };
  if (cmpVersion(v, was) < 0) throw new Error(`The tag ${tag} is older than the version in package.json (${was}). A release cannot go backwards: tag a newer version, or lower package.json on purpose first.`);
  // 2. the changelog
  const prev = previousTag(v), repo = process.env.GITHUB_REPOSITORY || 'JebbyCodes/OpenTick';
  const cl = rd(FILES.changelog), commits = commitsSince(prev), next = applySection(cl, v, groupCommits(commits, repo));
  if (next !== cl) writeFileSync(P(FILES.changelog), next);
  log(`CHANGELOG.md: ${changelogSection(next, v) && next !== cl ? 'wrote the ' + v + ' section from ' + commits.length + ' commit(s) since ' + (prev || 'the start') : 'the ' + v + ' section was already there'}`);
  // 3. every versioned file
  setVersion(v);
  const code = androidVersionCode(v); if (code != null) writeFileSync(P(`${FILES.fastlaneDir}/${code}.txt`), fastlaneText(changelogSection(rd(FILES.changelog), v)));
  // 4. generated documents
  writeFileSync(P(TIMELINE), buildTimeline({ date: date || new Date().toISOString().slice(0, 10), newest: v }));
  try { execFileSync('node', [join(root, 'scripts/legal/licenses.mjs')], { cwd: root, stdio: ['ignore', 'pipe', 'inherit'] }); } catch (e) { throw new Error('Could not regenerate src/js/licenses.gen.js: ' + e.message); }
  // 5. proof
  const after = versions(), bad = Object.entries(after).filter(([, x]) => x !== v).map(([f, x]) => `${f} says ${x}`), more = problems(v);
  if (bad.length || more.length) throw new Error('After the sync these still disagree: ' + [...bad, ...more].join('; '));
  const stale = staleFiles(was, v);
  return { version: v, was, previousTag: prev, commits: commits.length, stale };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const tag = arg('tag') || ('v' + JSON.parse(rd(FILES.pkg)).version);
  if (!TAG.test(tag)) fail(`"${tag}" is not a release tag like v1.2.3 or v1.2.3-beta.1`);
  const v = TAG.exec(tag)[1];
  if (process.argv.includes('--check')) {
    const was = JSON.parse(rd(FILES.pkg)).version, bad = Object.entries(versions()).filter(([, x]) => x !== v), more = problems(v);
    if (was !== v || bad.length || more.length) fail(`The files do not match ${tag}: ` + [...bad.map(([f, x]) => `${f} says ${x}`), ...more].join('; '));
    console.log(`Every file already says ${v}.`); process.exit(0);
  }
  const before = new Map(); for (const f of [FILES.pkg, FILES.changelog, TIMELINE]) if (existsSync(P(f))) before.set(f, rd(f));
  let r; try { r = sync(tag, { date: arg('date') }); } catch (e) { fail(e.message); }
  const changed = [...before].some(([f, t]) => !existsSync(P(f)) || rd(f) !== t) || r.was !== v;
  for (const s of r.stale) console.log(`::warning file=${s.file},line=${s.line}::This file still mentions ${r.was}. Check whether it should say ${v}.`);
  console.log(`Version ${r.was} -> ${r.version}: ${r.commits} commit(s) read since ${r.previousTag || 'the start'}; ${r.stale.length} file(s) still mention the old version.`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `changed=${changed}\nversion=${v}\n`);
}
