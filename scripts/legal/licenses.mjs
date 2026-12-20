#!/usr/bin/env node
// Generates src/js/licenses.gen.js: the third-party licence data shown in Settings -> About OpenTick -> Licences.
//   node scripts/legal/licenses.mjs           write the file
//   node scripts/legal/licenses.mjs --check   make sure the data can be generated (run by `npm test`); refreshes the file if it is behind.
//                                             With --strict it exits 1 instead when the file is behind.
//   node scripts/legal/licenses.mjs --refresh-rust   re-read every Rust crate's licence with cargo into scripts/legal/rust-licenses.json (then run it again)
// Inputs (all in the repository, so the output is reproducible and has no timestamp):
//   package-lock.json          every npm package, its installed version and the licence the package declares
//   src-tauri/Cargo.toml       the direct Rust dependencies; Cargo.lock gives their resolved versions. The licence of every crate comes from the
//                              committed scripts/legal/rust-licenses.json when it exists (else the direct ones use the table below, marked
//                              "curated"). `cargo` is never run by a plain generate or check, so the result is the same on every machine.
//   scripts/legal/licenses.assets.json  bundled assets and platform components that no package manager knows about (icons, logo, Android template)
//   scripts/legal/license-texts/*    the licence texts themselves; LICENSE is the project's own
// After changing dependencies or assets: `npm run licenses`, then commit the result.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..'), rd = p => readFileSync(join(root, p), 'utf8');
export const OUT = 'src/js/licenses.gen.js';
// official Tauri crates are dual licensed; this is only a fallback for when `cargo metadata` cannot run
const CURATED_RUST = (name) => (name === 'tauri' || name === 'serde_json' || name.startsWith('tauri-plugin-') ? 'Apache-2.0 OR MIT' : null);

export function npmComponents(lock) {
  return Object.entries(lock.packages || {}).filter(([k]) => k).map(([k, v]) => ({
    name: k.replace(/^.*node_modules\//, ''), version: v.version || '', license: v.license || 'UNKNOWN', ecosystem: 'npm',
    scope: v.dev ? 'Build tool (not part of the app you run)' : 'Bundled', url: `https://www.npmjs.com/package/${k.replace(/^.*node_modules\//, '')}`, source: 'package-lock.json',
  })).sort((a, b) => a.name.localeCompare(b.name));
}
export function cargoDirect(toml) {
  const sect = (toml.split(/^\[dependencies\]\s*$/m)[1] || '').split(/^\[/m)[0], out = [];
  for (const line of sect.split('\n')) { const m = /^([A-Za-z0-9_-]+)\s*=\s*(?:"([^"]+)"|\{[^}]*version\s*=\s*"([^"]+)")/.exec(line.trim()); if (m) out.push({ name: m[1], req: m[2] || m[3] }); }
  return out;
}
export function cargoLockVersions(lock) { const v = {}; for (const m of lock.matchAll(/\[\[package\]\]\s*\nname = "([^"]+)"\s*\nversion = "([^"]+)"/g)) (v[m[1]] = v[m[1]] || []).push(m[2]); return v; }
export function rustComponents(toml, lockText, metadata) {
  const lock = lockText ? cargoLockVersions(lockText) : null, byName = {};
  if (metadata) for (const p of metadata.packages || []) byName[p.name + '@' + p.version] = p;
  if (metadata) { // every crate in the resolved build, with the licence its own manifest declares
    return (metadata.packages || []).map(p => ({ name: p.name, version: p.version, license: p.license || 'UNKNOWN', ecosystem: 'crates.io', scope: 'Bundled (compiled into the app)', url: `https://crates.io/crates/${p.name}`, source: 'cargo metadata' }))
      .sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
  }
  return cargoDirect(toml).map(d => ({ name: d.name, version: lock && lock[d.name] ? lock[d.name][0] : `${d.req} (not pinned: no Cargo.lock in the repository)`, license: CURATED_RUST(d.name) || 'UNKNOWN', ecosystem: 'crates.io',
    scope: 'Bundled (compiled into the app); its own dependencies are not listed here', url: `https://crates.io/crates/${d.name}`, source: 'curated (Cargo.toml direct dependencies)' })).sort((a, b) => a.name.localeCompare(b.name));
}
export function splitSpdx(expr) { return [...new Set(String(expr || '').split(/\s+(?:OR|AND|WITH)\s+|[()]/i).map(s => s.trim()).filter(Boolean))]; }

export function build({ lockJson, cargoToml, cargoLock, metadata, assets, texts, projectLicense, pkg }) {
  const comps = [...assets.components, ...npmComponents(lockJson), ...rustComponents(cargoToml, cargoLock, metadata)];
  const used = new Set(['Unlicense']); for (const c of comps) for (const id of splitSpdx(c.license)) used.add(id);
  const outTexts = {}; for (const id of [...used].sort()) if (texts[id]) outTexts[id] = texts[id];
  outTexts.Unlicense = projectLicense.trim();
  return { project: { name: pkg.name, license: 'Unlicense', repository: assets.repository, issues: assets.issues, releases: assets.releases }, notes: assets.notes, components: comps, texts: outTexts };
}
export function render(data) {
  const head = '/* GENERATED by scripts/legal/licenses.mjs from package-lock.json, src-tauri/Cargo.toml (+ Cargo.lock), scripts/legal/licenses.assets.json and scripts/legal/license-texts/. Do not edit: run `npm run licenses`. */\n';
  const comps = data.components.map(c => '    ' + JSON.stringify(c)).join(',\n');
  return `${head}const OT_LICENSES = {\n  project: ${JSON.stringify(data.project)},\n  notes: ${JSON.stringify(data.notes)},\n  components: [\n${comps}\n  ],\n  texts: ${JSON.stringify(data.texts)},\n};\n`;
}
// The full list of Rust crates comes from a COMMITTED file, never from whatever `cargo` happens to find on the machine running this: the old
// way produced a different licenses.gen.js on a laptop with a warm cargo registry than in CI (which has none), so the "up to date" check could
// not agree with itself. Refresh the file on purpose with:  npm run licenses -- --refresh-rust   (needs cargo and network access), then commit it.
export const RUST_CACHE = 'scripts/legal/rust-licenses.json';
export function refreshRust() {
  let out; const run = extra => execFileSync('cargo', ['metadata', '--format-version', '1', '--locked', ...extra, '--manifest-path', join(root, 'src-tauri/Cargo.toml')], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] });
  try { out = run([]); } catch { out = run(['--offline']); }
  const md = JSON.parse(out), crates = md.packages.filter(p => p.source).map(p => ({ name: p.name, version: p.version, license: p.license || 'UNKNOWN', repository: p.repository || '' }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
  writeFileSync(join(root, RUST_CACHE), JSON.stringify({ about: 'Every crate in the resolved Rust build and the licence its manifest declares. Written by `npm run licenses -- --refresh-rust`; read by scripts/legal/licenses.mjs.', crates }, null, 1) + '\n');
  return crates.length;
}
function gather() {
  const cached = existsSync(join(root, RUST_CACHE)) ? JSON.parse(rd(RUST_CACHE)) : null, metadata = cached ? { packages: cached.crates } : null;
  const texts = {}; for (const id of ['MIT', 'ISC', 'Apache-2.0']) texts[id] = rd(`scripts/legal/license-texts/${id}.txt`).trim();
  return build({ lockJson: JSON.parse(rd('package-lock.json')), cargoToml: rd('src-tauri/Cargo.toml'), cargoLock: existsSync(join(root, 'src-tauri/Cargo.lock')) ? rd('src-tauri/Cargo.lock') : null, metadata,
    assets: JSON.parse(rd('scripts/legal/licenses.assets.json')), texts, projectLicense: rd('LICENSE'), pkg: JSON.parse(rd('package.json')) });
}
// The text the app embeds. build-app.mjs and the test harness call this, so the app always carries current licence data whatever is in the file.
export const generate = () => render(gather());
// Writes src/js/licenses.gen.js when it differs (it is committed so the data can be read on GitHub, but nothing depends on it being fresh).
export function refreshFile() { const out = generate(), cur = existsSync(join(root, OUT)) ? rd(OUT) : ''; if (cur !== out) { try { writeFileSync(join(root, OUT), out); } catch { /* read-only checkout: the app still gets `out` */ } } return out; }
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--refresh-rust')) { console.log(`wrote ${RUST_CACHE} (${refreshRust()} crates)`); }
  if (process.argv.includes('--check')) {
    // `npm test` runs this. It can no longer fail just because the committed file is behind (that made every pull request that touched a lock file red,
    // and a bot cannot be asked to run `npm run licenses`): the file is refreshed here and by every build. It fails when the data cannot be made.
    const strict = process.argv.includes('--strict'), cur = existsSync(join(root, OUT)) ? rd(OUT) : '', out = generate();
    try { new Function(out); } catch (e) { console.error('The generated licence data is not valid JavaScript: ' + e.message); process.exit(1); }
    const unknown = (out.match(/"license":"UNKNOWN"/g) || []).length;
    if (unknown) console.log(`note: ${unknown} component(s) declare no licence`);
    if (cur !== out) { if (strict) { console.error(`${OUT} is out of date. Run: npm run licenses`); process.exit(1); } writeFileSync(join(root, OUT), out); console.log(`${OUT} was behind; refreshed it (commit the result when you next touch dependencies)`); }
    else console.log('licence data is up to date');
  } else { const out = generate(); writeFileSync(join(root, OUT), out); console.log(`wrote ${OUT} (${out.length} bytes)`); }
}
