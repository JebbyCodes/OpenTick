#!/usr/bin/env node
// Writes a CHANGELOG.md section from what git already knows, with nobody typing anything.
//
//   node scripts/release/changelog.mjs --version 0.11.0            print the section that would be written for 0.11.0
//   node scripts/release/changelog.mjs --version 0.11.0 --write    put it in CHANGELOG.md (kept if the section already has real text)
//
// Where the text comes from, in order of trust:
//   1. a "## Unreleased" or "## x.y.z" section somebody already wrote by hand: it is kept exactly as it is (with --merge, whatever git knows
//      that it does not mention is appended under it). Running this again changes nothing
//   2. the commits (or merged pull-request titles) since the previous release tag, read with `git log`: "feat: ...", "fix(scope): ...",
//      "Add ...", "Fixed ...", "Bump x from 1 to 2" and merge/squash titles such as "Fix the thing (#12)" are sorted into
//      Added / Changed / Fixed / Security / Performance / Dependencies, in the style the rest of the file uses
//   3. nothing at all (no tags, no git, only noise): a single honest line, never "TODO"
//
// Commits that are not news are skipped: merges, "chore(release)", version bumps, CHANGELOG/TIMELINE/licence regeneration, bots'
// "Update screenshots" pull requests, and anything marked `[skip changelog]`. A pull request label can steer a title that is not in a
// conventional form: GITHUB labels "bug", "enhancement", "dependencies", "security", "performance", "documentation" (see LABEL_KIND).
//
// `node scripts/release/changelog.mjs --self-test` is run by test/release.mjs; the pure functions are exported for it.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const P = f => join(root, f);
export const GROUPS = ['Added', 'Changed', 'Fixed', 'Security', 'Performance', 'Dependencies'];
export const LABEL_KIND = { bug: 'Fixed', fix: 'Fixed', enhancement: 'Added', feature: 'Added', dependencies: 'Dependencies', security: 'Security', performance: 'Performance', documentation: 'Changed', docs: 'Changed', breaking: 'Changed' };
const TYPE_KIND = { feat: 'Added', add: 'Added', feature: 'Added', fix: 'Fixed', bug: 'Fixed', hotfix: 'Fixed', perf: 'Performance', security: 'Security', sec: 'Security',
  refactor: 'Changed', change: 'Changed', docs: 'Changed', doc: 'Changed', style: 'Changed', ui: 'Changed', build: 'Changed', revert: 'Changed', deps: 'Dependencies', dep: 'Dependencies' };
// words a plain title starts with when it is not in the "type: text" form
const VERB_KIND = [
  [/^(add|adds|added|adding|create|created|introduce|introduced|implement|implemented|support|new)\b/i, 'Added'],
  [/^(fix|fixes|fixed|fixing|resolve|resolved|repair|repaired|correct|corrected|prevent|stop|handle)\b/i, 'Fixed'],
  [/^(speed|speeds|sped|optimi[sz]e|optimi[sz]ed|faster|cache|cached|reduce|reduced)\b/i, 'Performance'],
  [/^(secure|harden|hardened|sanitise|sanitize|patch(ed)? (cve|vuln))\b/i, 'Security'],
  [/^(bump|bumps|bumped|update|updates|updated|upgrade|upgraded)\b.*\b(from|to|in|dependenc)/i, 'Dependencies'],
  [/^(update|updated|change|changed|improve|improved|make|made|move|moved|rename|renamed|remove|removed|drop|dropped|replace|replaced|rework|reworked|rewrite|rewrote|allow|allowed)\b/i, 'Changed'],
];
// commits that are bookkeeping, not news
const NOISE = [/^merge (branch|remote|pull request #\d+ from)/i, /^chore\(release\)/i, /^release:?\s+v?\d/i, /^v?\d+\.\d+\.\d+\b/, /^bump (the )?version\b/i, /\[skip (changelog|ci)\]/i,
  /^(regenerate|update|refresh|sync)\w* (the )?(changelog|timeline|licen[cs]es?|version(s)?)\b/i, /^update (readme )?screenshots\b/i, /^docs\(timeline\)/i, /^auto-?(fix|sync)\b/i, /^initial commit$/i,
  /^fixup!|^squash!|^wip\b/i];
const BOT = /\[bot\]|dependabot|github-actions/i;

const cap = s => s.replace(/^\s+/, '').replace(/^[a-z]/, c => c.toUpperCase());
const tidy = s => cap(s.replace(/\s+/g, ' ').replace(/[\s.:;,-]+$/, '').trim());

// "feat(notes)!: draw on a note (#41)" -> { type, scope, breaking, text, pr }
export function parseSubject(raw) {
  let s = String(raw || '').trim(), pr = null;
  const m = /\s*\(#(\d+)\)\s*$/.exec(s); if (m) { pr = +m[1]; s = s.slice(0, m.index).trim(); }
  const pm = /^Merge pull request #(\d+) from \S+/i.exec(s); if (pm) pr = +pm[1];
  const c = /^(\w+)(?:\(([^)]+)\))?(!)?:\s+(.+)$/.exec(s);
  if (c && TYPE_KIND[c[1].toLowerCase()]) return { type: c[1].toLowerCase(), scope: c[2] || '', breaking: !!c[3], text: c[4], pr };
  if (c && /^(chore|ci|test|tests|build)$/i.test(c[1])) return { type: c[1].toLowerCase(), scope: c[2] || '', breaking: !!c[3], text: c[4], pr };
  return { type: '', scope: '', breaking: false, text: s, pr };
}

const isNoise = (text, author = '') => NOISE.some(r => r.test(text)) || (BOT.test(author) && !/^bump|^update|dependenc/i.test(text));
// Which group a commit belongs in; null means "leave it out"
export function classify(c) {
  const p = parseSubject(c.subject), text = p.text;
  if (isNoise(c.subject, c.author) || isNoise(text, c.author)) return null;
  if (/^(chore|ci|test|tests)$/.test(p.type)) return /\bdeps?\b|bump|dependenc/i.test(p.scope + ' ' + text) ? 'Dependencies' : null;
  for (const l of c.labels || []) if (LABEL_KIND[String(l).toLowerCase()]) return LABEL_KIND[String(l).toLowerCase()];
  if (p.type && TYPE_KIND[p.type]) return TYPE_KIND[p.type];
  if (/^(bump|update)\b.* from \S+ to \S+/i.test(text) || /^bump\b/i.test(text)) return 'Dependencies';
  for (const [re, kind] of VERB_KIND) if (re.test(text)) return kind;
  return 'Changed';
}

// "Bump vite from 5.0.1 to 5.1.0" -> { name: 'vite', from, to }
export const depBump = text => { const m = /^(?:chore\(deps(?:-dev)?\):\s*)?(?:bump|update|upgrade)\s+(?:the\s+)?(\S+?)(?:\s+group)?\s+(?:from\s+(\S+)\s+)?to\s+(\S+)/i.exec(text.replace(/\s+in\s+\S+.*$/, '')); return m ? { name: m[1], from: m[2] || '', to: m[3] } : null; };

// commits: [{ subject, body, author, labels }] newest first (git log order) -> { Added: [...], ... }
export function groupCommits(commits, repo = '') {
  const out = Object.fromEntries(GROUPS.map(g => [g, []])), seen = new Set(), deps = new Map(), breaking = [];
  const link = pr => (pr ? (repo ? ` ([#${pr}](https://github.com/${repo}/pull/${pr}))` : ` (#${pr})`) : '');
  // a merge commit says nothing; its pull-request title is the first line of the body
  const norm = commits.map(c => /^Merge pull request/i.test(c.subject) ? { ...c, subject: ((c.body || '').split('\n').find(l => l.trim()) || '').trim() + (c.subject.match(/#(\d+)/) ? ` (#${c.subject.match(/#(\d+)/)[1]})` : '') } : c).filter(c => c.subject);
  for (const c of norm) {
    const kind = classify(c); if (!kind) continue;
    const p = parseSubject(c.subject);
    if (kind === 'Dependencies') {
      const d = depBump(p.text);
      if (d) { const k = deps.get(d.name) || { name: d.name, from: d.from, to: d.to, pr: p.pr }; if (d.from) k.from = d.from; deps.set(d.name, k); continue; }
    }
    const text = tidy(p.text), key = text.toLowerCase(); if (!text || seen.has(key)) continue; seen.add(key);
    const line = p.scope && !/^deps?$/i.test(p.scope) ? `**${cap(p.scope.replace(/[-_]/g, ' '))}** - ${text}${link(p.pr)}` : `${text}${link(p.pr)}`;
    out[kind].push(line);
    if (p.breaking || /^BREAKING[ -]CHANGE:/m.test(c.body || '')) breaking.push(text);
  }
  if (deps.size) {
    const rows = [...deps.values()].sort((a, b) => a.name.localeCompare(b.name));
    const lines = rows.length > 6 ? [`Updated ${rows.length} dependencies (${rows.slice(0, 6).map(d => d.name).join(', ')} and others) to their latest versions.`]
      : rows.map(d => `Updated **${d.name}**${d.from ? ` from ${d.from}` : ''} to ${d.to}.`);
    out.Dependencies = lines.concat(out.Dependencies);
  }
  out.breaking = breaking;
  return out;
}

export function renderSection(version, groups) {
  let body = '';
  if (groups.breaking && groups.breaking.length) body += `> **Breaking changes in this release:** ${groups.breaking.map(b => b.replace(/\.$/, '')).join('; ')}.\n\n`;
  for (const g of GROUPS) if (groups[g] && groups[g].length) body += `**${g}**\n${groups[g].map(l => `- ${l}`).join('\n')}\n\n`;
  if (!body) body = '**Changed**\n- Maintenance release: no user-visible changes were recorded.\n\n';
  return `## ${version}\n\n${body}`.replace(/\n+$/, '\n\n');
}

/* ---- merging with what a person already wrote ---- */
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const sectionRe = v => new RegExp(`^## v?${esc(v)}\\b[^\\n]*\\n([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, 'm');
const bulletKey = l => l.replace(/\*\*/g, '').replace(/\([^)]*#\d+[^)]*\)/g, '').replace(/[^a-z0-9]+/gi, ' ').trim().toLowerCase().slice(0, 70);
export const isStub = body => !body || /\bTODO\b/.test(body) || !/^\s*[-*] /m.test(body);

// text: the whole CHANGELOG. Returns the new CHANGELOG text with the section for `version` written (or merged).
export function applySection(text, version, groups, { merge = false } = {}) {
  const generated = renderSection(version, groups);
  const hasUnreleased = /^## Unreleased\b/mi.test(text), cur = sectionRe(version).exec(text), unrel = /^## Unreleased\b[^\n]*\n([\s\S]*?)(?=^## |(?![\s\S]))/mi.exec(text);
  const existingBody = cur ? cur[1] : unrel ? unrel[1] : null;
  let section;
  if (existingBody == null || isStub(existingBody)) section = generated;
  else if (!merge) section = `## ${version}\n\n${existingBody.trim()}\n\n`; // somebody wrote it: it is theirs
  else {
    // keep the hand-written text; add only the bullets it does not already mention
    const known = new Set(existingBody.split('\n').filter(l => /^\s*[-*] /.test(l)).map(bulletKey));
    const extra = {};
    for (const g of GROUPS) { const add = (groups[g] || []).filter(l => !known.has(bulletKey(l))); if (add.length) extra[g] = add; }
    let merged = existingBody.replace(/\s+$/, '') + '\n\n';
    for (const g of GROUPS) {
      if (!extra[g]) continue;
      const head = new RegExp(`^\\*\\*${g}\\*\\*[^\\n]*\\n`, 'm'), m = head.exec(merged);
      if (m) { // append to the end of that group's list
        const at = m.index + m[0].length, rest = merged.slice(at), end = rest.search(/\n\s*\n|(?![\s\S])/), cut = at + (end < 0 ? rest.length : end);
        merged = merged.slice(0, cut) + '\n' + extra[g].map(l => `- ${l}`).join('\n') + merged.slice(cut);
      } else merged += `**${g}**\n${extra[g].map(l => `- ${l}`).join('\n')}\n\n`;
    }
    section = `## ${version}\n\n${merged.replace(/^\s+/, '').replace(/\s+$/, '')}\n\n`;
  }
  if (cur) return text.slice(0, cur.index) + section + text.slice(cur.index + cur[0].length);
  if (unrel) return text.replace(/^## Unreleased\b[^\n]*\n[\s\S]*?(?=^## |(?![\s\S]))/mi, () => section);
  const head = /^# Changelog[^\n]*\n+/.exec(text);
  return head ? text.slice(0, head[0].length) + section + text.slice(head[0].length) : `# Changelog\n\n${section}${text}`;
}
/* ---- git ---- */
const git = (...a) => { try { return execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 26 }); } catch { return null; } };
const semverParts = v => (/^v?(\d+)\.(\d+)\.(\d+)(?:-(.+))?$/.exec(v) || []).slice(1);
export function cmpVersion(a, b) {
  const x = semverParts(a), y = semverParts(b); if (x.length < 3 || y.length < 3) return 0;
  for (let i = 0; i < 3; i++) if (+x[i] !== +y[i]) return +x[i] < +y[i] ? -1 : 1;
  if (x[3] && !y[3]) return -1; if (!x[3] && y[3]) return 1; return x[3] === y[3] ? 0 : (x[3] < y[3] ? -1 : 1);
}
// the newest release tag that is older than `version` (null when there is none)
export function previousTag(version) {
  const tags = (git('tag', '--list', 'v[0-9]*') || '').split('\n').map(s => s.trim()).filter(t => semverParts(t).length >= 3 && cmpVersion(t, version) < 0);
  tags.sort(cmpVersion); return tags.pop() || null;
}
export function commitsSince(prev, to = 'HEAD') {
  const range = prev ? `${prev}..${to}` : to, sep = '\x1e', f = '\x1f';
  const raw = git('log', '--no-color', `--format=%H${f}%s${f}%an${f}%b${sep}`, prev ? range : `--max-count=200`, ...(prev ? [] : [to])) || '';
  return raw.split(sep).map(s => s.trim()).filter(Boolean).map(r => { const [sha, subject, author, body] = r.split(f); return { sha, subject: (subject || '').trim(), author: author || '', body: body || '', labels: [] }; });
}
export function tagDate(tag) { const d = git('log', '-1', '--format=%cs', tag); return d ? d.trim() : null; }

export function sectionFor(version, commits, repo) { return renderSection(version, groupCommits(commits, repo)); }

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = n => { const i = process.argv.indexOf('--' + n); return i >= 0 ? process.argv[i + 1] : ''; };
  const version = (arg('version') || JSON.parse(readFileSync(P('package.json'), 'utf8')).version).replace(/^v/, '');
  const repo = process.env.GITHUB_REPOSITORY || 'JebbyCodes/OpenTick';
  const prev = arg('since') || previousTag(version), commits = commitsSince(prev);
  const groups = groupCommits(commits, repo), text = existsSync(P('CHANGELOG.md')) ? readFileSync(P('CHANGELOG.md'), 'utf8') : '# Changelog\n\n';
  const out = applySection(text, version, groups, { merge: process.argv.includes('--merge') });
  console.error(`changelog: ${commits.length} commit(s) since ${prev || 'the beginning'}`);
  if (process.argv.includes('--write')) { if (out !== text) writeFileSync(P('CHANGELOG.md'), out); console.log(out === text ? 'CHANGELOG.md already up to date' : `CHANGELOG.md: wrote the ${version} section`); }
  else { const m = sectionRe(version).exec(out); process.stdout.write(m ? `## ${version}\n${m[1]}` : out); }
}
