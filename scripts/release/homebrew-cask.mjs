#!/usr/bin/env node
// Fills in the Homebrew Cask template with the version and the SHA-256 of a .dmg that a release REALLY contains.
//
//   node scripts/release/homebrew-cask.mjs --version 0.10.1 --sha256 <64 hex> --out opentick.rb
//   node scripts/release/homebrew-cask.mjs --version 0.10.1 --dmg OpenTick_0.10.1_universal.dmg --out opentick.rb     (works the checksum out itself)
//
// It refuses anything it cannot vouch for: a version that is not a version, a checksum that is not 64 hex characters or is all one character
// (a placeholder), a missing or empty file. It never writes a cask with a made-up checksum, and the template never contains `:no_check`.
import { readFileSync, writeFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const TEMPLATE = join(root, 'packaging', 'homebrew', 'opentick.rb.tmpl');

export function render({ version, sha256, template = readFileSync(TEMPLATE, 'utf8') }) {
  if (!/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(version || '')) throw new Error('Not a stable version (x.y.z): ' + version + '. Pre-releases are not put in the tap.');
  if (!/^[0-9a-f]{64}$/.test(sha256 || '')) throw new Error('Not a SHA-256 checksum: ' + sha256);
  if (/^(.)\1{63}$/.test(sha256)) throw new Error('That checksum is a placeholder, not a checksum.');
  if (!template.includes('{{version}}') || !template.includes('{{sha256}}')) throw new Error('The template has lost its {{version}} or {{sha256}}.');
  const out = template.replaceAll('{{version}}', version).replaceAll('{{sha256}}', sha256);
  if (/\{\{|\}\}/.test(out)) throw new Error('The template has a placeholder that was not filled in.');
  return out;
}
export const sha256File = path => { if (statSync(path).size < 1024) throw new Error(path + ' is too small to be an installer.'); return createHash('sha256').update(readFileSync(path)).digest('hex'); };

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const arg = n => { const i = process.argv.indexOf('--' + n); return i >= 0 ? process.argv[i + 1] : ''; };
  try {
    const sha256 = arg('sha256') || (arg('dmg') ? sha256File(arg('dmg')) : '');
    const text = render({ version: arg('version'), sha256 });
    if (arg('out')) { writeFileSync(arg('out'), text); console.log(`Cask for ${arg('version')} written to ${arg('out')} (sha256 ${sha256})`); } else process.stdout.write(text);
  } catch (e) { console.error('::error::' + e.message); process.exit(1); }
}
