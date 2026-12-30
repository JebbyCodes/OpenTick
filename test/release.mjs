// The release pipeline: the helper scripts the workflows call, and the rules the workflow files must keep (they cannot be run here, so they are checked).
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, mkdtempSync, writeFileSync, mkdirSync, readdirSync as ls } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { missing, REQUIRED, OPTIONAL } from '../scripts/release/collect-assets.mjs';
import { RULES, buildNotes, downloadsTable } from '../scripts/release/release-notes.mjs';
import { STAGES, summarise } from '../scripts/release/run-summary.mjs';
import { stagedName, flavourOf } from '../scripts/android/stage-apks.mjs';
const root = new URL('..', import.meta.url).pathname, rd = p => readFileSync(join(root, p), 'utf8');
const V = JSON.parse(rd('package.json')).version;

/* ---- the file names every stage agrees on ---- */
const FULL = [
  `OpenTick_${V}_x64-setup.exe`, `OpenTick_${V}_x64_en-US.msi`, `OpenTick_${V}_x64-portable.zip`, `OpenTick_${V}_x64.msix`, `OpenTick_${V}.msixbundle`,
  `OpenTick_${V}_x86-setup.exe`, `OpenTick_${V}_x86_en-US.msi`, `OpenTick_${V}_x86-portable.zip`, `OpenTick_${V}_x86.msix`,
  `OpenTick_${V}_arm64-setup.exe`, `OpenTick_${V}_arm64_en-US.msi`, `OpenTick_${V}_arm64-portable.zip`, `OpenTick_${V}_arm64.msix`,
  `OpenTick_${V}_universal.dmg`, `OpenTick_${V}_amd64.AppImage`, `OpenTick_${V}_amd64.deb`, `OpenTick-${V}-1.x86_64.rpm`, `opentick_${V}_amd64.snap`,
  `OpenTick_${V}_aarch64.AppImage`, `OpenTick_${V}_arm64.deb`, `OpenTick-${V}-1.aarch64.rpm`, `opentick_${V}_arm64.snap`,
  `OpenTick_${V}_android-universal.apk`, `OpenTick_${V}_android-arm64-v8a.apk`, `OpenTick_${V}_android-armeabi-v7a.apk`, `OpenTick_${V}_android-x86_64.apk`, `OpenTick_${V}_android-x86.apk`,
  `OpenTick_${V}_android-eink-universal.apk`, `OpenTick_${V}.aab`, `OpenTick_${V}_ios.ipa`, `OpenTick_${V}_web.zip`, `OpenTick_${V}_web-eink.zip`, `OpenTick_${V}_web-watch.zip`,
  `OpenTick_${V}_android-watch-universal.apk`, `OpenTick_${V}_tizen-unsigned.wgt`,
  `OpenTick_${V}_docker-amd64.tar.gz`, `OpenTick_${V}_docker-arm64.tar.gz`, `OpenTick_${V}_docker-armv7.tar.gz`, `OpenTick_${V}_docker-i386.tar.gz`, `OpenTick_${V}_docker-compose.yml`,
];
let m = missing(FULL, V); assert.deepEqual(m, { required: [], optional: [] }, 'a complete release has nothing missing: ' + JSON.stringify(m));
m = missing(FULL.filter(n => !/x86-setup|arm64\.snap|ios|docker-armv7/.test(n)), V);
assert.deepEqual(m.required, [], 'optional targets never block a release'); assert.equal(m.optional.length, 4);
m = missing(FULL.filter(n => !/docker-arm64|docker-compose/.test(n)), V);
assert.deepEqual(m.required, ['Docker image, 64-bit ARM', 'Docker compose file'], 'a release without its Docker files is incomplete');
m = missing(FULL.filter(n => !/android-watch|tizen/.test(n)), V);
assert.deepEqual(m.required, [], 'the Wear OS and Tizen packages are optional: they never block a release'); assert.equal(m.optional.length, 2);
m = missing(FULL.filter(n => !/web-watch/.test(n)), V);
assert.deepEqual(m.required, ['Smartwatch website zip'], 'the watch website zip is built with the other websites, so it is required');
m = missing(FULL.filter(n => !/\.msixbundle|android-universal/.test(n)), V);
assert.deepEqual(m.required, ['Windows MSIX bundle', 'Android universal APK'], 'a missing required file is named');
assert.ok(missing([`OpenTick_0.0.1_x64-setup.exe`], V).required.includes('Windows 64-bit installer'), 'a file from another version does not count');
for (const n of FULL) assert.ok(RULES.some(([, , re]) => re.test(n)), `release notes list ${n}`);
for (const [label] of [...REQUIRED, ...OPTIONAL]) assert.ok(label.length > 3);

/* ---- release notes ---- */
const notes = buildNotes({ tag: 'v' + V, files: FULL.map(name => ({ name, size: 5e6 })), changelog: rd('CHANGELOG.md') });
assert.match(notes, new RegExp(`^## What's new in ${V.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\n`), 'the description starts with what is new');
assert.ok(notes.includes('Docker') && notes.includes('SHA256SUMS.txt') && notes.includes('#### Android') && notes.includes('E-ink'), 'downloads, docker and verification are described');
assert.ok(notes.includes('#### Docker') && notes.includes(`ghcr.io/jebbycodes/opentick:${V}`) && notes.includes('docker load') && notes.includes('_docker-amd64.tar.gz'), 'the Docker image has its own section: registry command, offline files, compose');
assert.ok(!/TODO/.test(notes.split('## Downloads')[0]), 'no TODO in the notes');
assert.ok(downloadsTable([{ name: 'surprise.bin', size: 10 }], 'v1.0.0').includes('Other files'), 'unknown files are still listed');
assert.equal(spawnSync('node', ['scripts/release/release-notes.mjs', '--tag', 'v' + V, '--check'], { cwd: root }).status, 0, 'this version has release notes');
assert.notEqual(spawnSync('node', ['scripts/release/release-notes.mjs', '--tag', 'v9.9.9', '--check'], { cwd: root }).status, 0, 'a tag with no CHANGELOG section is refused');

/* ---- Android file naming ---- */
assert.equal(stagedName('x/apk/arm64/release/app-arm64-release.apk', V), `OpenTick_${V}_android-arm64-v8a.apk`);
assert.equal(stagedName('x/apk/arm/release/app-arm-release.apk', V), `OpenTick_${V}_android-armeabi-v7a.apk`);
assert.equal(stagedName('x/apk/x86_64/release/app-x86_64-release.apk', V), `OpenTick_${V}_android-x86_64.apk`);
assert.equal(stagedName('x/bundle/universalRelease/app-universal-release.aab', V), `OpenTick_${V}.aab`);
assert.equal(stagedName('x/apk/universal/release/app-universal-release.apk', V, 'eink'), `OpenTick_${V}_android-eink-universal.apk`);
assert.equal(stagedName('x/apk/universal/release/app-universal-release.apk', V, 'watch'), `OpenTick_${V}_android-watch-universal.apk`, 'the Wear OS APK has its own name');
assert.equal(flavourOf('x/apk/mystery/app.apk'), null);

/* ---- Winget: the installer filter must pick exactly the MSIs (64-bit, 32-bit, ARM64) that the release really contains ---- */
{
  const re = new RegExp((/installers-regex:\s*'([^']+)'/.exec(rd('.github/workflows/publish-winget.yml')) || [])[1] || '(missing)');
  const hits = FULL.filter(n => re.test(n));
  assert.deepEqual(hits, ['x64', 'x86', 'arm64'].map(a => `OpenTick_${V}_${a}_en-US.msi`), 'Winget is given the MSI for every Windows CPU and nothing else: ' + JSON.stringify(hits));
}

/* ---- a pushed tag is the whole release procedure: the changelog, the timeline and every versioned file follow from it ---- */
import { parseSubject, classify, groupCommits, renderSection, applySection, cmpVersion } from '../scripts/release/changelog.mjs';
import { highlights, render as renderTimeline, knownDates } from '../scripts/release/timeline.mjs';
import { TAG } from '../scripts/release/sync-version.mjs';
import { cpSync, rmSync } from 'node:fs';
{
  assert.deepEqual(parseSubject('feat(notes)!: draw on a note (#41)'), { type: 'feat', scope: 'notes', breaking: true, text: 'draw on a note', pr: 41 });
  assert.equal(classify({ subject: 'fix: copy keeps blank lines' }), 'Fixed');
  assert.equal(classify({ subject: 'Add a 12-hour clock' }), 'Added');
  assert.equal(classify({ subject: 'Bump vite from 5.0.1 to 5.1.0', author: 'dependabot[bot]' }), 'Dependencies');
  assert.equal(classify({ subject: 'perf: cache the browser tests' }), 'Performance');
  assert.equal(classify({ subject: 'Tidy things', labels: ['bug'] }), 'Fixed', 'a pull request label steers a title that says nothing');
  for (const noise of ['chore(release): v0.11.0', 'Merge branch main into x', 'Update screenshots', 'WIP', 'refactor [skip changelog]']) assert.equal(classify({ subject: noise }), null, noise + ' is not news');
  const g = groupCommits([
    { subject: 'feat(notes): draw on a note (#41)', body: '', author: 'a' }, { subject: 'Merge pull request #7 from a/b', body: 'Add 12-hour clock option', author: 'a' },
    { subject: 'Bump vite from 5.0.1 to 5.1.0', body: '', author: 'dependabot[bot]' }, { subject: 'Bump vite from 4.9.0 to 5.0.1', body: '', author: 'dependabot[bot]' },
    { subject: 'fix: copy keeps blank lines', body: 'BREAKING CHANGE: none really', author: 'a' }, { subject: 'chore(release): v9.9.9', body: '', author: 'bot' },
  ], 'o/r');
  const sec = renderSection('9.9.9', g);
  assert.match(sec, /\*\*Added\*\*\n- \*\*Notes\*\* - Draw on a note \(\[#41\]\(https:\/\/github\.com\/o\/r\/pull\/41\)\)\n- Add 12-hour clock option \(\[#7\]/, 'sorted into the CHANGELOG style, with pull-request links');
  assert.match(sec, /\*\*Dependencies\*\*\n- Updated \*\*vite\*\* from 4\.9\.0 to 5\.1\.0\.\n/, 'two bumps of one package become one line');
  assert.ok(sec.includes('Breaking changes in this release') && !sec.includes('chore(release)') && !/TODO/.test(sec));
  assert.ok(!/TODO/.test(renderSection('9.9.9', groupCommits([])) ) && /Maintenance release/.test(renderSection('9.9.9', groupCommits([]))), 'no commits is still a finished section');
  const cl = '# Changelog\n\n## Unreleased\n\n**Added**\n- **Draw** - written by hand\n\n## 0.10.4\n\n**Fixed**\n- x\n';
  const once = applySection(cl, '9.9.9', g);
  assert.ok(once.includes('## 9.9.9\n\n**Added**\n- **Draw** - written by hand') && !once.includes('Draw on a note'), 'a section somebody wrote is kept exactly as it is');
  assert.equal(applySection(once, '9.9.9', g), once, 'running it again changes nothing');
  assert.ok(applySection('# Changelog\n\n## 0.10.4\n\n- x\n', '9.9.9', g).includes('## 9.9.9\n\n> **Breaking'), 'a missing section is written above the newest one');
  assert.ok(applySection('# Changelog\n\n## 9.9.9\n\n- TODO: describe\n\n## 0.10.4\n\n- x\n', '9.9.9', g).includes('Draw on a note'), 'a TODO stub is replaced');
  assert.deepEqual(['0.10.4', '0.11.0', '0.9.9', '1.0.0-beta.1', '1.0.0'].sort(cmpVersion), ['0.9.9', '0.10.4', '0.11.0', '1.0.0-beta.1', '1.0.0']);
  assert.ok(TAG.test('v1.2.3') && TAG.test('v1.2.3-beta.1') && !TAG.test('1.2.3') && !TAG.test('v1.2') && !TAG.test('v1.2.3; rm -rf'), 'only real version tags are accepted');
  // timeline
  const tl = renderTimeline('# Changelog\n\n## Unreleased\n\n- **Next thing** - soon\n\n## 0.2.0\n\n**Added**\n- **A** - one\n- **B** - two\n\n## 0.1.0\n\n- first\n', '## 0.1.0 · 2026-01-02\n', { date: '2026-03-04', newest: '0.2.0' });
  assert.ok(tl.indexOf('## Unreleased (next release)') < tl.indexOf('## 0.2.0 · 2026-03-04') && tl.includes('## 0.1.0 · 2026-01-02') && tl.includes('- A\n- B'), 'newest first; dates are kept once written; the release being made gets the date given');
  assert.deepEqual(knownDates(tl), { '0.2.0': '2026-03-04', '0.1.0': '2026-01-02' });
  assert.equal(spawnSync('node', ['scripts/release/timeline.mjs', '--check'], { cwd: root }).status, 0, 'docs/TIMELINE.md is up to date');
  assert.equal(highlights('- **One** - a\n- two. more\n', 1).more, 1);
  // the sync itself, on a scratch copy
  const tmp = mkdtempSync(join(tmpdir(), 'ot-sync-'));
  cpSync(root, tmp, { recursive: true, filter: src => !/^(node_modules|dist|\.git|test|site|src-tauri\/(icons|target|gen)|docs\/images|src\/js|src\/css|android-widgets)(\/|$)/.test(src.slice(root.length).replace(/^\/+/, '')) || src.endsWith('licenses.gen.js') });
  mkdirSync(join(tmp, 'src/js'), { recursive: true }); writeFileSync(join(tmp, 'src/js/licenses.gen.js'), '');
  const run = (...a) => spawnSync('node', ['scripts/release/sync-version.mjs', ...a], { cwd: tmp, encoding: 'utf8' });
  const [maj, min, pat] = V.split('.').map(Number), next = `${maj}.${min}.${pat + 1}`;
  let r = run('--tag', 'v' + next, '--check'); assert.notEqual(r.status, 0, 'files that do not match the tag are reported');
  r = run('--tag', 'v' + next); assert.equal(r.status, 0, 'the sync works: ' + r.stdout + r.stderr);
  const T = f => readFileSync(join(tmp, f), 'utf8');
  assert.equal(JSON.parse(T('package.json')).version, next); assert.equal(JSON.parse(T('package-lock.json')).packages[''].version, next);
  assert.equal(JSON.parse(T('src-tauri/tauri.conf.json')).version, next); assert.match(T('src-tauri/Cargo.toml'), new RegExp(`^version = "${next}"`, 'm'));
  assert.match(T('snap/snapcraft.yaml'), new RegExp(`version: '${next}'`)); assert.match(T('packaging/msix/Package.appxmanifest'), new RegExp(`Version="${next}\\.0"`));
  assert.ok(T('CHANGELOG.md').includes(`## ${next}\n`) && !/TODO/.test(T('CHANGELOG.md')), 'a changelog section appears with nobody writing it');
  assert.ok(T('README.md').includes(`## What's new in ${next}`) && T('docs/TIMELINE.md').includes(`## ${next} · `), 'the README and the timeline follow');
  assert.equal(spawnSync('node', ['scripts/release/bump-version.mjs', '--check'], { cwd: tmp }).status, 0, 'every file agrees afterwards');
  assert.equal(spawnSync('node', ['scripts/release/release-notes.mjs', '--tag', 'v' + next, '--check'], { cwd: tmp }).status, 0, 'and the release notes are accepted');
  const before = T('CHANGELOG.md') + T('docs/TIMELINE.md'); r = run('--tag', 'v' + next); assert.equal(r.status, 0); assert.equal(T('CHANGELOG.md') + T('docs/TIMELINE.md'), before, 'running it twice changes nothing');
  assert.equal(run('--tag', 'v' + next, '--check').status, 0);
  r = run('--tag', `v${maj}.${min}.${Math.max(0, pat - 1)}`); assert.notEqual(r.status, 0, 'a tag older than package.json is refused'); assert.match(r.stderr, /cannot go backwards/);
  assert.notEqual(run('--tag', 'banana').status, 0, 'a tag that is not a version is refused');
  rmSync(tmp, { recursive: true, force: true });
}

/* ---- the workflow files ---- */
const WF = readdirSync(join(root, '.github/workflows'))
  .filter(f => f.endsWith('.yml'))
  .sort();

const wf = f => rd('.github/workflows/' + f);

const EXPECTED_WORKFLOWS = [
  'build-android.yml',
  'build-desktop.yml',
  'build-docker.yml',
  'build-ios.yml',
  'build-snap.yml',
  'build-watch.yml',
  'build-web.yml',
  'ci.yml',
  'codeql.yml',
  'deploy-pages.yml',
  'prepare-release.yml',
  'publish-chocolatey.yml',
  'publish-docker.yml',
  'publish-homebrew.yml',
  'publish-microsoft-store.yml',
  'publish-scoop.yml',
  'publish-snap-store.yml',
  'publish-winget.yml',
  'release.yml',
  'update-screenshots.yml',
];

assert.deepEqual(
  WF,
  EXPECTED_WORKFLOWS,
  'workflow files are named build-* / publish-* / deploy-* / prepare-release / ci / codeql / release',
);

for (const f of WF) {
  const t = wf(f);

  assert.match(t, /^name: .+/m, f + ' has a name');

  // the `on:` block is everything between `on:` and the next top-level key
  const on = (/^on:\n((?:[ \t].*\n|\n)*)/m.exec(t) || [])[1] || '';

  if (f !== 'release.yml') {
    assert.ok(
      !/^\s+tags:/m.test(on),
      f + ' is started by Release, not by a tag of its own',
    );
  }
}

const desktop = wf('build-desktop.yml');
assert.match(
  desktop,
  /! -name 'linuxdeploy-plugin-appimage\.AppImage'/,
  'Linux AppImage build-tool helpers are not uploaded as desktop release packages',
);

const rel = wf('release.yml');

assert.match(
  rel,
  /on:\n\s+push:\n\s+tags: \['v\[0-9\]\+/,
  'git push origin <tag> starts the Release',
);

for (const f of WF.filter(f => /^(build|publish)-/.test(f))) {
  assert.match(wf(f), /workflow_call:/, f + ' can be called');
  assert.ok(
    rel.includes('./.github/workflows/' + f),
    'Release calls ' + f,
  );
}

assert.ok(
  rel.includes('./.github/workflows/ci.yml'),
  'Release runs the tests first',
);

// A release made with GITHUB_TOKEN sends no `release` event, so no publisher may wait for one. The screenshots workflow is the one deliberate listener (it is wanted for a
// release made by hand or with a personal token), and it does not depend on it: Release calls it too (asserted below), and a weekly check backs both up.
assert.deepEqual(
  WF.filter(f => /release:\s*\n\s+types:/.test(wf(f))),
  ['update-screenshots.yml'],
  'only the screenshots workflow listens for a release: published event; no publisher waits for one',
);

assert.ok(
  !WF.includes('build.yml') && !WF.includes('deploy-web.yml') && !WF.includes('update-scoop-bucket.yml') && !WF.includes('test-snap.yml'),
  'the old duplicate workflows (a second tag release, a second Pages deploy, a second Scoop updater, a manual Snap test) stay deleted',
);

assert.equal(
  WF.filter(f => /actions\/deploy-pages@/.test(wf(f))).length,
  1,
  'exactly one workflow deploys GitHub Pages',
);

/* ---- Docker is part of the release ---- */
assert.ok(
  rel.includes('./.github/workflows/build-docker.yml') &&
  rel.includes('./.github/workflows/publish-docker.yml') &&
  /needs\.docker\.result == 'success'/.test(rel),
  'the release builds the Docker files, needs them, and then publishes the image',
);

assert.ok(
  /needs: \[prepare, release\]\s*\n\s+if: \$\{\{ !cancelled\(\) && needs\.release\.result == 'success' \}\}\s*\n\s+permissions:\s*\n\s+contents: read\s*\n\s+packages: write\s*\n\s+uses: \.\/\.github\/workflows\/publish-docker\.yml/.test(rel),
  'the image is pushed to the registry only after the GitHub Release exists',
);

const dockerBuild = wf('build-docker.yml');
assert.ok(
  !/push:\s*true/.test(dockerBuild) && dockerBuild.includes('type=docker,dest=') && dockerBuild.includes('/healthz'),
  'Build / Docker makes files and tests the image; it does not push',
);

const dockerPublish = wf('publish-docker.yml');
assert.ok(
  dockerPublish.includes('packages: write') && /push:\s*true/.test(dockerPublish) && dockerPublish.includes(':latest') && dockerPublish.includes('STABLE'),
  'Publish / Docker pushes, and only stable releases move `latest`',
);

/* ---- the Snap Store takes every .snap, and pre-release tags ---- */
const snapStore = wf('publish-snap-store.yml');
assert.ok(
  !/Expected exactly one/.test(snapStore) && /for snap_file in snaps\/\*\.snap/.test(snapStore) && snapStore.includes('(-[0-9A-Za-z.-]+)?$'),
  'every .snap in the release is uploaded (amd64 and arm64), and a pre-release tag is accepted',
);

/* ---- a missing store secret skips a publisher, it never fails it ---- */
assert.ok(
  !/throw "Missing GitHub secrets/.test(wf('publish-microsoft-store.yml')) && wf('publish-microsoft-store.yml').includes('Microsoft Store skipped'),
  'the Microsoft Store publisher skips with a warning when its secrets are missing, like the others',
);

assert.ok(
  /needs: \[prepare, release\]/.test(rel) &&
  rel.includes('publish-microsoft-store') &&
  rel.includes('publish-snap'),
  'stores run after the GitHub Release exists',
);

assert.ok(
  rel.includes('collect-assets.mjs') &&
  rel.includes('release-notes.mjs') &&
  rel.includes('body_path: release-notes.md') &&
  rel.includes('generate_release_notes: true'),
  'the release says what is new',
);

assert.ok(rel.includes('attest-build-provenance'));

/* ---- the smartwatch packages are part of the release, but never hold it back ---- */
assert.ok(/\n  watch:\n[^\n]*\n    needs: prepare\n    uses: \.\/\.github\/workflows\/build-watch\.yml/.test(rel), 'Release builds the smartwatch packages');
assert.ok(/needs: \[prepare, tests, desktop, android, web, docker, snap, msix-bundle, ios, watch\]/.test(rel) && !/needs\.watch\.result == 'success'/.test(rel), 'the release waits for the watch builds but does not need them to succeed (like iOS)');
assert.ok(notes.includes('#### Smartwatch') && notes.includes('_tizen-unsigned.wgt') && notes.includes('not signed') && notes.includes('_android-watch-universal.apk'), 'the release description explains the watch downloads');
assert.ok(notes.includes('/watch/') && notes.includes('_web-watch.zip'), 'the watch website is listed');
const wbuild = wf('build-watch.yml');
assert.ok(wbuild.includes("watch: 'true'") && wbuild.includes('OPENTICK_WATCH') && wbuild.includes('--edition watch') && wbuild.includes('make-tizen-wgt.mjs') && wbuild.includes('name: pkg-android-watch') && wbuild.includes('name: pkg-tizen'), 'Build / Smartwatch makes the Wear OS APK and the Tizen package');
for (const f of ['deploy-pages.yml', 'build-web.yml']) assert.ok(wf(f).includes('--watch --out'), f + ' builds the watch edition');
assert.ok(wf('build-docker.yml').includes('/watch/') && rd('Dockerfile').includes('--watch --out site/watch') && rd('docker/nginx.conf').includes('location /watch/'), 'the Docker image serves /watch/ and the release checks it');

// pushing a tag is the whole procedure: the workflow syncs every file to it, commits, moves the tag, and every job builds that commit
assert.ok(
  rel.includes('version:check') && rel.includes('scripts/release/sync-version.mjs --tag "$tag"') && rel.includes('git push --force origin "refs/tags/$tag"')
  && rel.includes('Could not move the tag') && /sha: \$\{\{ steps\.v\.outputs\.sha \}\}/.test(rel) && rel.includes('contents: write'),
  'a pushed tag brings every file to its version, commits that, and moves the tag onto the commit',
);
for (const job of ['tests', 'desktop', 'android', 'ios', 'watch', 'web', 'docker', 'snap'])
  assert.ok(new RegExp(`\\n  ${job}:\\n[\\s\\S]*?\\n      ref: \\$\\{\\{ needs\\.prepare\\.outputs\\.sha \\}\\}`).test(rel), `${job} builds the sync commit, not the commit the tag used to point at`);
assert.ok(rel.includes('target_commitish: ${{ needs.prepare.outputs.sha }}'), 'the release is made from the sync commit');
// Every checkout in a build or CI workflow is followed at once by the step that proves the requested commit is release code and only then moves
// to it; no workflow hands the requested value to actions/checkout itself (code scanning: cache poisoning). test/codeql.mjs runs that step.
for (const f of readdirSync(join(root, '.github/workflows')).filter(n => /^(build|ci)/.test(n))) {
  const text = wf(f), checkouts = text.split(/uses: actions\/checkout@/).slice(1);
  assert.ok(/workflow_call:\n    inputs:[\s\S]*?\n      ref:/.test(text), f + ' can be told which commit to build');
  assert.ok(!/ref: \$\{\{ inputs\.ref \}\}/.test(text) && checkouts.length, f + ' does not check out an unverified ref');
  for (const after of checkouts)
    assert.match(after, /^v\d+\n\n      - name: Switch to the commit to build\n        uses: \.\/\.github\/actions\/use-build-commit\n        with:\n          commit: \$\{\{ inputs\.ref \}\}\n/, f + ' verifies the commit straight after checking out');
}

assert.ok(
  rel.includes("'candidate' || 'beta'") &&
  rel.includes("stable == 'true'"),
  'pre-releases skip the stores',
);

const snap = wf('build-snap.yml');

assert.ok(
  !/chmod a\+r "\$SNAP/.test(snap) &&
  /sudo chown "\$\(id -u\)/.test(snap) &&
  snap.indexOf('chown') < snap.indexOf('chmod a+r'),
  'the Snap is chowned to the runner user before chmod',
);

assert.ok(
  !snap.includes('npm test') &&
  !snap.includes('rustup') &&
  snap.includes('download-artifact'),
  'the Snap wraps the desktop .deb instead of rebuilding Rust',
);

assert.ok(
  rd('snap/ci/snapcraft.yaml').includes('@VERSION@') &&
  rd('snap/ci/snapcraft.yaml').includes('assemble.sh') &&
  rd('snap/snapcraft.yaml').includes('snap/local/assemble.sh'),
  'both snapcraft files share assemble.sh',
);

assert.ok(
  rd('snap/local/assemble.sh').startsWith('#!/usr/bin/env bash'),
);

/* ---- CI installs everything the browser tests use ---- */
// The browser job once crashed because test_background.py imports Pillow and test_help_about.py runs pdfinfo, and neither is on a GitHub runner.
// Read the tests themselves, so a new dependency that CI does not install is caught here and not as a red run.
const ci = wf('ci.yml');
const browserTests = readdirSync(join(root, 'test/browser')).filter(f => f.endsWith('.py')).map(f => rd('test/browser/' + f)).join('\n');
// what CI installs for them is test/browser/requirements.txt (which is also the key of its pip cache) and the apt line
const pyReq = rd('test/browser/requirements.txt').split('\n').filter(l => l.trim() && !l.trim().startsWith('#')).join('\n');
assert.ok(/pip install[^\n]*-r test\/browser\/requirements\.txt/.test(ci), 'ci.yml installs test/browser/requirements.txt');
const needs = [
  [/^\s*(from|import) PIL\b/m, /^Pillow(==[\w.]+)?$/m.test(pyReq), 'Pillow (the tests import PIL)'],
  [/['"]pdfinfo['"]|['"]pdftotext['"]/, /apt-get install[^\n]*poppler-utils/.test(ci), 'poppler-utils (the tests run pdfinfo / pdftotext)'],
  [/from playwright\b/, /^playwright(==[\w.]+)?$/m.test(pyReq), 'Playwright (the tests import it)'],
  [/^\s*(from|import) cryptography\b/m, /^cryptography(==[\w.]+)?$/m.test(pyReq), 'cryptography (the tests import it)'],
];
for (const [used, installed, what] of needs) {
  if (used.test(browserTests)) assert.ok(installed, 'ci installs ' + what);
}
// the three browser shards cover every test file exactly once
{
  const all = spawnSync('python3', ['test/browser/run.py', '--partition-only'], { cwd: root, encoding: 'utf8' });
  if (all.error) console.log('python3 not found: shard check skipped');
  else {
    const want = all.stdout.split('\n').filter(Boolean).sort(), shards = (ci.match(/shard: \[([^\]]*)\]/) || [])[1].split(',').map(x => x.trim().replace(/['"]/g, ''));
    const got = shards.flatMap(sh => spawnSync('python3', ['test/browser/run.py', '--partition-only', '--shard', sh], { cwd: root, encoding: 'utf8' }).stdout.split('\n').filter(Boolean)).sort();
    assert.ok(want.length > 20 && shards.length >= 2, 'there are browser tests and shards');
    assert.deepEqual(got, want, 'every browser test file runs in exactly one shard');
  }
}

/* ---- the linter itself ---- */
const lint = spawnSync('python3', ['scripts/ci/lint-workflows.py'], { cwd: root, encoding: 'utf8' });
if (lint.error) console.log('python3 not found: workflow lint skipped'); else assert.equal(lint.status, 0, 'workflow lint:\n' + lint.stdout + lint.stderr);

/* ---- collect-assets end to end ---- */
const tmp = mkdtempSync(join(tmpdir(), 'ot-rel-')); mkdirSync(join(tmp, 'a/x'), { recursive: true }); mkdirSync(join(tmp, 'b'), { recursive: true });
for (const [i, n] of FULL.entries()) writeFileSync(join(tmp, i % 2 ? 'a/x' : 'b', n), 'file ' + n);
writeFileSync(join(tmp, 'a/x', 'notes.txt'), 'ignored'); writeFileSync(join(tmp, 'b', 'OpenTick.AppImage.sig'), 'ignored');
writeFileSync(join(tmp, 'a/x', 'linuxdeploy-plugin-appimage.AppImage'), 'helper');
let r = spawnSync('node', ['scripts/release/collect-assets.mjs', '--from', join(tmp, '.'), '--to', join(tmp, 'out'), '--version', V], { cwd: root, encoding: 'utf8' });
assert.equal(r.status, 0, r.stdout + r.stderr);
const out = ls(join(tmp, 'out')); assert.ok(out.includes('SHA256SUMS.txt') && out.length === FULL.length + 1 + 0, 'every package plus the checksums: ' + out.length);
assert.ok(readFileSync(join(tmp, 'out/SHA256SUMS.txt'), 'utf8').split('\n').filter(Boolean).every(l => /^[0-9a-f]{64}  \S+$/.test(l)), 'checksums are in sha256sum format');
writeFileSync(join(tmp, 'b', FULL[0]), 'dup'); mkdirSync(join(tmp, 'c')); writeFileSync(join(tmp, 'c', FULL[0]), 'dup2');
r = spawnSync('node', ['scripts/release/collect-assets.mjs', '--from', join(tmp, '.'), '--to', join(tmp, 'out2'), '--version', V], { cwd: root, encoding: 'utf8' });
assert.notEqual(r.status, 0, 'two jobs making the same file name is an error');
/* ---- Prepare release: the version bump from the Actions tab ---- */
const prep = wf('prepare-release.yml');
assert.match(prep, /on:\n\s+workflow_dispatch:/, 'Prepare release is started by hand');
assert.ok(!/^\s+(push|pull_request|schedule):/m.test((/^on:\n((?:[ \t].*\n|\n)*)/m.exec(prep) || [])[1] || ''), 'Prepare release has no other trigger');
assert.match(prep, /npm run --silent bump -- "\$VERSION"/, 'it runs the same bump as `npm run bump`');
assert.match(prep, /npm run --silent version:check/, 'and proves every file agrees afterwards');
assert.ok(!/\$\{\{\s*inputs\.version\s*\}\}/.test(prep.split('\n').filter(l => !/^\s*(VERSION_INPUT|description):/.test(l)).join('\n')), 'the typed version is only read through an environment variable, never pasted into a script');
assert.match(prep, /release\/v/, 'it works on a release/vX.Y.Z branch');
assert.match(prep, /pull-requests: write/); assert.match(prep, /ls-remote --exit-code --tags/, 'it refuses a version whose tag already exists');
assert.ok(!/gh release|git tag |git push [^\n]*--tags|git push origin "?v/.test(prep.replace(/^\s*(#|echo ).*$/gm, '')), 'it prepares a release; it never tags or publishes one');

/* ---- the screenshots of the released app ---- */
const shots = wf('update-screenshots.yml'), shotsCode = shots.replace(/^\s*#.*$/gm, ''), shotsOn = '\n' + ((/^on:\n((?:[ \t].*\n|\n)*)/m.exec(shots) || [])[1] || '');
for (const t of ['release:', 'workflow_call:', 'workflow_dispatch:', 'schedule:']) assert.ok(shotsOn.includes('\n  ' + t), 'screenshots start: ' + t);
assert.ok(!/\n  (push|pull_request|pull_request_target|workflow_run|create|delete):/.test(shotsOn), 'no trigger it could start itself from (it writes a branch and a pull request)');
assert.match(shotsOn, /types: \[published\]/, 'a published release');
assert.match(shots, /\npermissions:\n  contents: read\n/, 'read-only by default; only the job may write');
assert.match(shots, /concurrency:\n  group: update-screenshots\n  cancel-in-progress: false/, 'one run at a time, never cancelled halfway');
assert.match(shots, /github\.event\.release\.prerelease == false && github\.event\.release\.draft == false/, 'a pre-release or a draft does nothing');
const at = t => { const i = shotsCode.indexOf(t); assert.ok(i >= 0, 'the workflow runs ' + t); return i; };
const steps = ['python3 -I scripts/screenshots/fetch-release.py "${args[@]}"', 'gh attestation verify ".build/shots/OpenTick_${VERSION}_web.zip"', 'python3 -I scripts/screenshots/publish.py "${args[@]}" | tee .build/shots/check.txt',
  'python -m playwright install --with-deps chromium', 'python3 -I scripts/screenshots/capture.py --site .build/shots/site', 'python3 -I scripts/screenshots/publish.py "${args[@]}" | tee .build/shots/apply.txt'].map(at);
assert.deepEqual(steps, [...steps].sort((a, b) => a - b), 'download and check, verify the attestation, ask whether anything is new, only then install a browser, photograph, publish');
assert.deepEqual(shotsCode.split('\n').filter(l => /git push/.test(l)).map(l => l.trim()), ['git push --force origin "$branch"'], 'it pushes one thing: the bot branch');
assert.match(shotsCode, /branch=bot\/screenshots\n/, 'the bot branch');
assert.ok(/gh pr create/.test(shotsCode) && /gh pr edit/.test(shotsCode) && /gh pr list --head/.test(shotsCode), 'one pull request, opened or updated');
assert.deepEqual(shots.split('\n').filter(l => /\$\{\{\s*(inputs|github\.event)\./.test(l) && !/^\s*(#|if:|TAG:|FORCE:|description:|ref:)/.test(l)), [], 'inputs and event text reach the shell only through environment variables');
assert.ok(/uses: actions\/upload-artifact@/.test(shotsCode) && /name: screenshots\n/.test(shotsCode), 'the pictures are kept as an artifact so a failed run can be looked at');
assert.ok(!/--from-zip/.test(shotsCode) && !/(^|\s)(node|npm) /m.test(shotsCode), 'it photographs the downloaded release, never a local zip and never a build of the source');
// Release calls it for stable releases only, optional, with the tag, after the GitHub Release exists
assert.match(rel, /\n  screenshots:\n[\s\S]*?needs: \[prepare, release\]\n[\s\S]*?needs\.release\.result == 'success' && needs\.prepare\.outputs\.stable == 'true'[\s\S]*?contents: write\n      pull-requests: write\n    uses: \.\/\.github\/workflows\/update-screenshots\.yml\n    with:\n      tag: \$\{\{ needs\.prepare\.outputs\.tag \}\}\n    secrets: inherit/, 'Release calls the screenshots workflow after the release exists, for stable releases, with the tag');
assert.ok(!/needs: \[[^\]]*screenshots/.test(rel.slice(0, rel.indexOf('\n  summary:'))), 'nothing waits for the screenshots');
assert.equal(STAGES.find(s => s[0] === 'screenshots')[3], 'optional', 'a failed screenshots run is reported as optional');
assert.ok(rd('docs/RELEASING.md').includes('update-screenshots.yml') && rd('docs/SCREENSHOTS.md').includes('.github/workflows/update-screenshots.yml'), 'documented');

/* ---- the release run's status table ---- */
const relJobs = [...rel.slice(rel.indexOf('\njobs:')).matchAll(/^  ([a-z][a-z-]*):\s*$/gm)].map(x => x[1]);
assert.deepEqual([...relJobs].sort(), [...STAGES.map(s => s[0]), 'summary'].sort(), 'every job in release.yml has a line in the status table, and the table has no stale lines');
const sumNeeds = (/\n  summary:[\s\S]*?needs: \[([^\]]+)\]/.exec(rel) || [])[1] || '';
assert.deepEqual(sumNeeds.split(',').map(s => s.trim()).sort(), STAGES.map(s => s[0]).sort(), 'the summary job waits for every stage');
assert.match(rel, /\n  summary:[\s\S]*?if: \$\{\{ always\(\) \}\}/, 'and runs even when one failed');
const ok = Object.fromEntries(STAGES.map(s => [s[0], { result: 'success', outputs: {} }]));
ok.prepare.outputs = { tag: 'v9.9.9', publish: 'true', stable: 'true' };
let sm = summarise(ok);
assert.ok(sm.released && sm.failedRequired.length === 0 && /was released/.test(sm.markdown) && /v9\.9\.9/.test(sm.markdown), 'a clean release says so');
assert.equal(sm.markdown.split('\n').filter(l => /^\| \*\*|^\| `/.test(l)).length, STAGES.length, 'one table row per stage');
sm = summarise({ ...ok, desktop: { result: 'failure' }, release: { result: 'skipped' } });
assert.deepEqual(sm.failedRequired, ['desktop']); assert.ok(!sm.released && /No release was made/.test(sm.markdown) && /`desktop`/.test(sm.markdown), 'a failed required stage is named');
sm = summarise({ ...ok, ios: { result: 'failure' }, watch: { result: 'skipped' }, 'publish-scoop': { result: 'failure' } });
assert.ok(sm.released && sm.failedRequired.length === 0 && JSON.stringify(sm.failedOptional) === JSON.stringify(['ios', 'publish-scoop']) && /Optional stages that did not work/.test(sm.markdown), 'an optional stage failing does not stop the release but is reported');
sm = summarise({ ...ok, prepare: { result: 'success', outputs: { tag: 'v9.9.9', publish: 'false', stable: 'true' } }, release: { result: 'skipped' } });
assert.ok(/Dry run/.test(sm.markdown) && !sm.released, 'a dry run is called one');
sm = summarise({ ...ok, prepare: { result: 'success', outputs: { tag: 'v9.9.9-beta.1', publish: 'true', stable: 'false' } }, 'publish-scoop': { result: 'skipped' } });
assert.ok(/pre-release/.test(sm.markdown) && /stable releases only/.test(sm.markdown), 'a pre-release explains why the stores were skipped');
assert.ok(/Tag, code and CHANGELOG/.test(summarise({ prepare: { result: 'failure' } }).markdown) || /could not be checked/.test(summarise({ prepare: { result: 'failure' } }).markdown), 'a failed tag check is reported first');
assert.doesNotThrow(() => summarise(undefined), 'no data at all still produces a table');
r = spawnSync('node', ['scripts/release/run-summary.mjs'], { cwd: root, encoding: 'utf8', env: { ...process.env, NEEDS: JSON.stringify(ok), GITHUB_REPOSITORY: 'a/b', GITHUB_RUN_ID: '7' } });
assert.equal(r.status, 0, r.stderr); assert.ok(r.stdout.includes('actions/runs/7') && r.stdout.includes('| Stage | Result |'), 'the command line prints the table');
r = spawnSync('node', ['scripts/release/run-summary.mjs'], { cwd: root, encoding: 'utf8', env: { ...process.env, NEEDS: 'not json' } });
assert.equal(r.status, 0, 'a broken NEEDS never fails the run');

/* ---- GitHub's release-notes categories, and the checks CI makes ---- */
const rn = rd('.github/release.yml');
assert.match(rn, /^changelog:/m); assert.match(rn, /labels: \["\*"\]/, 'unlabelled pull requests still land somewhere');
for (const label of ['contacts', 'sections', 'packs', 'themes', 'sync', 'encryption', 'security', 'bug', 'documentation', 'dependencies']) assert.ok(new RegExp('\\b' + label + '\\b').test(rn), 'release notes have a place for the ' + label + ' label');
assert.ok(rd('docs/RELEASING.md').includes('.github/release.yml'), 'RELEASING.md explains the release-notes categories');
assert.ok(!/marketplace|packs:check/.test(ci + rd('.github/workflows/deploy-pages.yml')), 'the pack library is its own repository (OpenTick-Packs), not part of this one');
assert.ok(!existsSync(new URL('../marketplace', import.meta.url)), 'marketplace/ moved to the OpenTick-Packs repository');

console.log('release pipeline tests passed');
