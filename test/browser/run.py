# Runs every test/browser/test_*.py against the built app (dist/) and shows what each prints.
#
#   python3 test/browser/run.py                  all of them, a few at a time (-j defaults to the CPU count, at most 4)
#   python3 test/browser/run.py matrix packlib   only the tests whose name contains one of these words
#   -j N                                         run N test files at once (1 = one after another, output streamed live)
#   --shard 2/3                                  run only the second of three balanced parts (CI runs the parts on separate machines)
#   --stop / --all                               stop at the first failure / keep going whatever fails. Default: stop on GitHub Actions (CI is set), keep going on your own machine
#   --no-cache                                   run everything even if it already passed for exactly these inputs
#   --list                                       print what would run (and what the cache would skip) and exit
#   --partition-only                             print the names of the test files this run (or shard) would cover, one per line, and exit (a test uses it to prove the shards cover everything once)
#   --retries N                                  run a failed test again, up to N times (default: 1 on CI, 0 on your own machine; or OPENTICK_TEST_RETRIES)
#   --write-timings                              after a run, record how long each test took in test/browser/timings.json (what the shards are balanced by; commit it now and then)
#
# Why it is faster than it was, without testing less:
#   * parallel: the tests do not share anything (each one starts its own browser profile and its own local server on a free port), so N of them run at once;
#   * a result cache: a test that PASSED is not run again while everything it depends on is byte-for-byte the same, namely the built app (dist/, ignoring the
#     build date), lib.py, the test file itself, the extra files listed in DEPENDS below, the day (tests use "today"), and the Python / Playwright / browser versions.
#     Change one line of the app and nothing is skipped; re-run an unchanged tree (a retried CI job, a docs-only change) and nothing is run. A FAILED test is never cached.
#     The cache is one small JSON file (.cache/browser-tests.json, git-ignored; CI keeps it with actions/cache). Delete it, or pass --no-cache, to run everything.
#   * balanced shards: tests are dealt out by how long they took (test/browser/timings.json, committed, so every machine deals the same way), the slowest first;
#   * the slowest and most likely to fail run first, so a red run is red within the first minute or two.
#
# Flaky runs: a real browser on a shared machine can stall (a slow start, a late frame). With retries on, a failed test is run again after all the
# others, alone, on a quiet machine. A test that only passes then does not fail the run, but it is reported as FLAKY (a warning on the run and a
# line in the job summary), its first output stays in the log, and its result is not cached. More than MAX_RETRIED failures is not flakiness:
# nothing is run again (and on CI the run stops there).
import concurrent.futures as cf, hashlib, json, os, pathlib, re, signal, subprocess, sys, tempfile, threading, time

here = pathlib.Path(__file__).resolve().parent
ROOT = here.parents[1]
CACHE = pathlib.Path(os.environ.get('OPENTICK_TEST_CACHE_FILE') or ROOT / '.cache' / 'browser-tests.json')
args = sys.argv[1:]


def opt(name, default=None):
    if name in args:
        i = args.index(name)
        return args[i + 1] if i + 1 < len(args) else default
    return default


flags_with_value = {'-j', '--shard', '--retries'}
words, skip = [], False
for i, a in enumerate(args):
    if skip: skip = False; continue
    if a in flags_with_value: skip = True; continue
    if not a.startswith('-'): words.append(a)

stop = '--stop' in args or (bool(os.environ.get('CI')) and '--all' not in args)
use_cache = '--no-cache' not in args and os.environ.get('OPENTICK_TEST_CACHE', '1') != '0'
jobs = int(opt('-j') or os.environ.get('OPENTICK_TEST_JOBS') or max(1, min(4, os.cpu_count() or 1)))
shard = opt('--shard')
actions = bool(os.environ.get('GITHUB_ACTIONS'))
retries = max(0, int(opt('--retries') or os.environ.get('OPENTICK_TEST_RETRIES') or (1 if os.environ.get('CI') else 0)))
MAX_RETRIED = 5

# the tests most likely to fail go first (the ones that measure pixels, and what the last release touched), then the rest
FIRST = ['zoom', 'mobile_overflow', 'allsections', 'tooltips', 'matrix', 'timetable', 'selection_bar', 'ctxmenu_mouse', 'task_panel', 'eink', 'print_borders', 'habits', 'v0110_core']
rank = lambda t: next((i for i, w in enumerate(FIRST) if t.name == f'test_{w}.py'), len(FIRST))

# files a test reads besides dist/ and lib.py (paths relative to the repository root; a trailing / means the whole folder)
DEPENDS = {
    'test_libaccount.py': ['test/fixtures/packs/'], 'test_packlib.py': ['test/fixtures/packs/'], 'test_packstats.py': ['test/fixtures/packs/'],
    'test_screenshots.py': ['scripts/screenshots/', 'build-app.mjs', 'package.json', 'src/'], 'test_help_about.py': ['package.json'],
    'test_update.py': ['package.json'], 'test_eink.py': ['build-app.mjs'], 'test_watch.py': ['build-app.mjs'],
    'test_landscape_mid.py': ['test/browser/test_landscape.py'], 'test_landscape_wide.py': ['test/browser/test_landscape.py'],  # they import it
    'test_background.py': ['scripts/screenshots/pngio.py'], 'test_print_borders.py': ['scripts/screenshots/pngio.py'],  # they read pixels with it
}
# tests that talk to the network or the machine, or that must never be skipped
NEVER_CACHE = {'test_sync_live.py'}


def sha(*parts):
    h = hashlib.sha256()
    for p in parts: h.update(p if isinstance(p, bytes) else str(p).encode()); h.update(b'\0')
    return h.hexdigest()


def tree(path):
    p = ROOT / path
    if p.is_file(): return [p]
    return sorted(f for f in p.rglob('*') if f.is_file() and '__pycache__' not in f.parts and 'node_modules' not in f.parts) if p.exists() else []


def dist_key():
    dist = pathlib.Path(os.environ.get('DIST') or ROOT / 'dist' / 'index.html').parent
    h = hashlib.sha256()
    for f in sorted(f for f in dist.rglob('*') if f.is_file()):
        b = f.read_bytes()
        if f.suffix in ('.html', '.js', '.webmanifest'): b = re.sub(rb'"built":"\d{4}-\d{2}-\d{2}"', b'"built":"-"', b)  # the build date changes every day; nothing else does
        h.update(str(f.relative_to(dist)).encode() + b'\0' + hashlib.sha256(b).digest())
    return h.hexdigest()


def versions():
    out = []
    try:
        import playwright; out.append('playwright ' + getattr(playwright, '__version__', '?'))
    except Exception: out.append('playwright ?')
    try:
        from playwright.sync_api import sync_playwright
        with sync_playwright() as p:
            b = p.chromium.launch(); out.append('chromium ' + b.version); b.close()
    except Exception as e: out.append('chromium ? ' + type(e).__name__)
    out.append('python ' + sys.version.split()[0])
    return ' | '.join(out)


all_tests = sorted([t for t in here.glob('test_*.py') if not words or any(w in t.name for w in words)], key=lambda t: (rank(t), t.name))
store = {}
if CACHE.exists():
    try: store = json.loads(CACHE.read_text())
    except Exception: store = {}
store.setdefault('pass', {}); store.setdefault('time', {})

# shards: deal the tests out by last-known duration (slowest first, always to the lightest shard), so every shard finishes at about the same time
TIMINGS = here / 'timings.json'
timings = json.loads(TIMINGS.read_text()) if TIMINGS.exists() else {}
if shard:
    m = re.fullmatch(r'(\d+)/(\d+)', shard)
    if not m or not (1 <= int(m.group(1)) <= int(m.group(2))): sys.exit(f'--shard must look like 2/3, not {shard!r}')
    k, n = int(m.group(1)), int(m.group(2))
    weight = lambda t: timings.get(t.name) or max(5, t.stat().st_size / 400)  # no timing recorded yet: the file size is a fair guess. Only committed data, never the local cache: every shard must deal the same way
    load = [0.0] * n; mine = []
    for t in sorted(all_tests, key=lambda t: (-weight(t), t.name)):
        i = load.index(min(load)); load[i] += weight(t)
        if i == k - 1: mine.append(t)
    all_tests = sorted(mine, key=lambda t: (rank(t), t.name))

if '--partition-only' in args:
    for t in all_tests: print(t.name)
    sys.exit(0)

keys = {}
if use_cache:
    d, lib = dist_key(), sha((here / 'lib.py').read_bytes())
    day = time.strftime('%Y-%m-%d', time.gmtime())
    for t in all_tests:
        extra = [sha(f.read_bytes(), str(f.relative_to(ROOT))) for path in DEPENDS.get(t.name, []) for f in tree(path)]
        keys[t.name] = sha(d, lib, t.read_bytes(), day, *extra)
    # a new Chromium, Playwright or Python means nothing that passed before can be trusted
    env_text = versions()
    if store.get('env_text') != env_text: store['pass'] = {}
    store['env_text'] = env_text

todo, skipped = [], []
for t in all_tests:
    if use_cache and t.name not in NEVER_CACHE and store['pass'].get(t.name) == keys.get(t.name): skipped.append(t)
    else: todo.append(t)

if '--list' in args:
    for t in all_tests: print(('cached   ' if t in skipped else 'will run ') + t.name)
    sys.exit(0)

print(f'{len(all_tests)} browser test file(s)' + (f' (shard {shard})' if shard else '') + f': {len(todo)} to run, {len(skipped)} already passed for these exact inputs (use --no-cache to run them anyway); {jobs} at a time.', flush=True)
for t in skipped: print(f'  ✓ {t.name} (cached)', flush=True)

lock = threading.Lock(); failed = []; again = []; flaky = []; done = 0; stopped = threading.Event(); t0 = time.time()
running = {}  # test file name -> when it started, for the "still running" lines
processes = set()  # the running tests
# seconds for one test file: about twice what the slowest needs on a busy two-core machine, so only a hang gets there, and a hang plus its retry
# still fits in the CI job's time limit
TIMEOUT = int(os.environ.get('OPENTICK_TEST_TIMEOUT', '480'))


def kill(p):
    try:
        if os.name == 'posix': os.killpg(p.pid, signal.SIGKILL)  # the test and Playwright's driver: the browser exits when the driver is gone
        else: p.kill()
    except OSError: pass


def interrupted(number, _frame):
    # the tests are in process groups of their own (so that a hang can be killed with everything it started), so Ctrl+C does not reach them by itself
    for p in list(processes): kill(p)
    print('\nInterrupted: the running tests were stopped.', flush=True)
    os._exit(128 + number)


for name in ('SIGINT', 'SIGTERM'):
    if hasattr(signal, name): signal.signal(getattr(signal, name), interrupted)


def execute(t, live):
    """Runs one test file. Returns (exit code, seconds, output lines, timed out)."""
    s = time.time(); buf = []
    # every test gets its own temp dir for whatever it writes (downloads, screenshots) so parallel runs cannot touch each other's files
    tmp = tempfile.mkdtemp(prefix='ot-bt-')
    e = dict(os.environ, TMPDIR=tmp, SHOTS=os.environ.get('SHOTS', tmp))
    with lock:
        running[t.name] = s
        print(f'\n[{t.name}] …' if live else f'  → started {t.name}', flush=True)
    p = subprocess.Popen([sys.executable, '-u', str(t)], cwd=here, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors='replace', env=e, start_new_session=True)
    processes.add(p)
    late = threading.Event()
    timer = threading.Timer(TIMEOUT, lambda: (late.set(), kill(p))); timer.start()
    try:
        for line in p.stdout:
            buf.append(line)
            if live:
                with lock: print('    ' + line.rstrip(), flush=True)
        code = p.wait()
    finally:
        timer.cancel()
        if p.poll() is None: kill(p)
        processes.discard(p)
        with lock: running.pop(t.name, None)
    return code, time.time() - s, buf, late.is_set()


def report(t, label, code, dt, buf, late, live):
    """Prints one result (call with the lock held). A passing test's output is folded away on GitHub; a failing one's is always open."""
    ok = f'{label} ✓ {t.name} ({dt:.0f}s)'
    bad = f'{label} ✗ FAILED {t.name} (exit {code}{", timed out after %ds" % TIMEOUT if late else ""}, {dt:.0f}s)'
    if not live:
        if actions and not code: print(f'::group::{ok}', flush=True)
        else: print(f'\n[{t.name}] output:', flush=True)
        for line in buf: print('    ' + line.rstrip(), flush=True)
        if actions and not code: print('::endgroup::', flush=True)
    if code or live or not actions: print(bad if code else ok, flush=True)  # (on GitHub the folded group's title already is the line for a pass)


def reason(code, late):
    return f'timed out after {TIMEOUT}s' if late else f'exit code {code}'


def passed(t, dt, cacheable=True):
    store['time'][t.name] = round(dt, 1)
    if cacheable and use_cache and t.name not in NEVER_CACHE: store['pass'][t.name] = keys[t.name]


first_failures = []


def run_one(t):
    global done
    if stopped.is_set(): return
    live = jobs == 1
    code, dt, buf, late = execute(t, live)
    with lock:
        done += 1
        report(t, f'[{done}/{len(todo)}]', code, dt, buf, late, live)
        if not code: passed(t, dt)
        else:
            first_failures.append((t, reason(code, late)))
            # with retries, one failure is not the verdict yet, so the others carry on; without them, --stop ends the run here
            if stop and (not retries or len(first_failures) > MAX_RETRIED): stopped.set()


def heartbeat(finished):
    while not finished.wait(60):
        with lock:
            now = time.time()
            if running: print(f'  … {done}/{len(todo)} done after {now - t0:.0f}s; still running: ' + ', '.join(f'{n} ({now - a:.0f}s)' for n, a in sorted(running.items())), flush=True)


finished = threading.Event()
threading.Thread(target=heartbeat, args=(finished,), daemon=True).start()
with cf.ThreadPoolExecutor(max_workers=jobs) as ex:
    list(ex.map(run_one, todo))

if retries and len(first_failures) > MAX_RETRIED:
    print(f'\n{len(first_failures)} tests failed: that is not flakiness, so nothing is run again.', flush=True)
for t, why in first_failures:
    if not retries or len(first_failures) > MAX_RETRIED:
        failed.append((t.name, why)); continue
    for n in range(1, retries + 1):
        print(f'\nRunning {t.name} again, on its own (retry {n}/{retries})', flush=True)
        code, dt, buf, late = execute(t, False)
        with lock: report(t, '[retry]', code, dt, buf, late, False)
        if not code:
            flaky.append((t.name, why)); passed(t, dt, cacheable=False); break
        why = reason(code, late)
    else:
        failed.append((t.name, why))
finished.set()

if use_cache or todo:
    try:
        CACHE.parent.mkdir(parents=True, exist_ok=True)
        for n, _ in failed + flaky: store['pass'].pop(n, None)
        CACHE.write_text(json.dumps(store, indent=1, sort_keys=True))
    except OSError as e: print(f'(could not write the result cache: {e})')
if '--write-timings' in args and not failed and not flaky:
    new = dict(timings); new.update(store['time']); TIMINGS.write_text(json.dumps({k: new[k] for k in sorted(new) if (here / k).exists()}, indent=1) + '\n')
not_run = len(todo) - done
ok = len(all_tests) - len(failed) - not_run
summary = f'{ok} passed ({len(skipped)} from the cache), {len(failed)} failed' + (f', {not_run} not run after the failures (use --all to run the rest)' if not_run else '') + f', {time.time() - t0:.0f}s in total'
slowest = ', '.join(f'{n} {d:.0f}s' for n, d in sorted(((t.name, store['time'].get(t.name, 0)) for t in todo), key=lambda x: -x[1])[:5])
print('\n' + summary + (': ' + ', '.join(n for n, _ in failed) if failed else ''), flush=True)
if slowest: print('Slowest: ' + slowest)
for n, why in flaky: print(f'FLAKY: {n} failed once ({why}) and passed when run again')
for n, why in failed: print(f'FAILED: {n} ({why})    (run it alone: python3 test/browser/{n})')
if actions:
    for n, why in failed: print(f'::error file=test/browser/{n}::{n} failed ({why})')
    for n, why in flaky: print(f'::warning file=test/browser/{n},title=Flaky browser test::{n} failed once ({why}) and passed when run again. Please fix it: its first output is in this log.')
if os.environ.get('GITHUB_STEP_SUMMARY'):
    with open(os.environ['GITHUB_STEP_SUMMARY'], 'a', encoding='utf-8') as f:
        f.write(f'### Browser tests{f" (shard {shard})" if shard else ""}: {summary}\n\n')
        for n, why in failed: f.write(f'- ✗ `{n}`: {why}\n')
        for n, why in flaky: f.write(f'- ⚠ flaky: `{n}` ({why} the first time)\n')
        if slowest: f.write(f'\n<details><summary>Slowest</summary>\n\n{slowest}\n\n</details>\n')
sys.exit(1 if failed else 0)
