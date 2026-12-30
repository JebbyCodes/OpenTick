#!/usr/bin/env node
/* `npm test`: every test/*.mjs file and the two generated-file checks, several at a time, each in a process of its own.
     node scripts/ci/run-tests.mjs              all of them
     node scripts/ci/run-tests.mjs draw theme   only those whose path contains one of these words
     -j N        how many at once (default: the CPU count, at most 8)
     --verbose   show every test's output, not only a failed one's (always on in CI, folded per test)
     --retries N run a failed file again, up to N times (default: 1 on GitHub Actions, 0 on your machine; or OPENTICK_TEST_RETRIES)
     --list      print what would run, and exit
   A new test/*.mjs file is picked up by itself; harness.mjs and the *-mock.mjs servers are helpers, not tests.
   A retry is a safety net for a runner that stalled, not a way to make a broken test pass: it runs after all the others, on a quiet
   machine; a file that only passes then is reported as FLAKY (a warning on the run and a line in the summary) so it gets fixed; and when
   more than five files fail, nothing is retried, because that is not flakiness. */
import { spawn } from 'node:child_process';
import { appendFileSync, readdirSync } from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url)), ci = !!process.env.GITHUB_ACTIONS;
const argv = process.argv.slice(2), j = argv.indexOf('-j');
const jobs = Math.max(1, j >= 0 ? Number(argv.splice(j, 2)[1]) || 1 : Math.min(8, os.availableParallelism?.() ?? os.cpus().length));
const r = argv.indexOf('--retries');
const retries = Math.max(0, Number(r >= 0 ? argv.splice(r, 2)[1] : process.env.OPENTICK_TEST_RETRIES ?? (ci ? 1 : 0)) || 0);
const words = argv.filter(a => !a.startsWith('--')), verbose = ci || argv.includes('--verbose');
const LIMIT = 300; // seconds for one file: far beyond the slowest, so only a hang gets there

const all = [
  ...readdirSync(root + 'test').filter(f => f.endsWith('.mjs') && !/^harness\.mjs$|-mock\.mjs$/.test(f)).sort().map(f => ['test/' + f]),
  ['scripts/legal/licenses.mjs', '--check'], ['scripts/legal/privacy.mjs', '--check'],
];
const list = all.filter(t => !words.length || words.some(w => t[0].includes(w)));
if (argv.includes('--list')) { for (const t of list) console.log(t.join(' ')); process.exit(0); }
if (!list.length) { console.error('no test matches ' + words.join(', ')); process.exit(1); }

const run = test => new Promise(done => {
  const t0 = Date.now(), chunks = [], child = spawn(process.execPath, test, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
  let late = false;
  const timer = setTimeout(() => { late = true; child.kill('SIGKILL'); }, LIMIT * 1000);
  child.stdout.on('data', d => chunks.push(d)); child.stderr.on('data', d => chunks.push(d));
  child.on('error', e => chunks.push(Buffer.from(String(e))));
  child.on('close', (code, signal) => {
    clearTimeout(timer);
    done({ name: test.join(' '), ok: code === 0, why: late ? `still running after ${LIMIT} s` : signal ? 'killed by ' + signal : 'exit code ' + code, secs: (Date.now() - t0) / 1000, out: Buffer.concat(chunks).toString('utf8').trimEnd() });
  });
});

console.log(`${list.length} test file(s), ${jobs} at a time, Node ${process.version}`);
const report = (res, tag) => {
  const head = `${tag} ${res.ok ? '✓' : '✗ FAILED'} ${res.name} (${res.secs.toFixed(1)}s)${res.ok ? '' : ': ' + res.why}`;
  if (!res.ok) console.log(`${head}\n${res.out}`);
  else if (ci && res.out) console.log(`::group::${head}\n${res.out}\n::endgroup::`);
  else console.log(verbose && res.out ? `${head}\n${res.out}` : head);
};
const t0 = Date.now(), results = [];
let next = 0;
await Promise.all(Array.from({ length: jobs }, async () => {
  while (next < list.length) {
    const test = list[next++], res = { ...await run(test), test };
    results.push(res);
    report(res, `[${results.length}/${list.length}]`);
  }
}));

const flaky = [], firstFailures = results.filter(x => !x.ok);
if (retries && firstFailures.length > 5) console.log(`\n${firstFailures.length} files failed: that is not flakiness, so nothing is run again.`);
else if (retries) for (const res of firstFailures) {
  for (let n = 1; n <= retries && !res.ok; n++) {
    console.log(`\nRunning ${res.name} again, on its own (retry ${n}/${retries})`);
    const again = await run(res.test);
    report(again, '[retry]');
    if (again.ok) { flaky.push({ name: res.name, why: res.why }); res.ok = true; }
    else res.why = again.why;
  }
}

const failed = results.filter(x => !x.ok), total = ((Date.now() - t0) / 1000).toFixed(1);
if (ci) {
  for (const x of failed) console.log(`::error file=${x.name.split(' ')[0]}::${x.name} failed (${x.why})`);
  for (const x of flaky) console.log(`::warning file=${x.name.split(' ')[0]},title=Flaky test::${x.name} failed once (${x.why}) and passed when run again. Please fix it: its first output is in this log.`);
}
const slowest = [...results].sort((a, b) => b.secs - a.secs).slice(0, 5).map(r => `${r.name} ${r.secs.toFixed(1)}s`).join(', ');
console.log(`\n${results.length - failed.length} passed, ${failed.length} failed in ${total}s. Slowest: ${slowest}`);
if (flaky.length) console.log('FLAKY (failed, then passed when run again):\n' + flaky.map(x => `  ${x.name}: ${x.why}`).join('\n'));
if (failed.length) console.log('Failed:\n' + failed.map(x => `  ${x.name}: ${x.why}    (run it alone: node ${x.name})`).join('\n'));
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Unit tests: ${results.length - failed.length} passed, ${failed.length} failed in ${total}s\n\n`
    + (failed.length ? failed.map(x => `- ✗ \`${x.name}\`: ${x.why}`).join('\n') + '\n\n' : '')
    + (flaky.length ? flaky.map(x => `- ⚠ flaky: \`${x.name}\` (${x.why} the first time)`).join('\n') + '\n\n' : '') + `<details><summary>Slowest</summary>\n\n${slowest}\n\n</details>\n`);
}
process.exitCode = failed.length ? 1 : 0;
