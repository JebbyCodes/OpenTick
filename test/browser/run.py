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
import concurrent.futures as cf, hashlib, json, os, pathlib, re, subprocess, sys, tempfile, threading, time

here = pathlib.Path(__file__).resolve().parent
ROOT = here.parents[1]
CACHE = pathlib.Path(os.environ.get('OPENTICK_TEST_CACHE_FILE') or ROOT / '.cache' / 'browser-tests.json')
args = sys.argv[1:]


def opt(name, default=None):
    if name in args:
        i = args.index(name)
        return args[i + 1] if i + 1 < len(args) else default
    return default


flags_with_value = {'-j', '--shard'}
words, skip = [], False
for i, a in enumerate(args):
    if skip: skip = False; continue
    if a in flags_with_value: skip = True; continue
    if not a.startswith('-'): words.append(a)

stop = '--stop' in args or (bool(os.environ.get('CI')) and '--all' not in args)
use_cache = '--no-cache' not in args and os.environ.get('OPENTICK_TEST_CACHE', '1') != '0'
jobs = int(opt('-j') or os.environ.get('OPENTICK_TEST_JOBS') or max(1, min(4, os.cpu_count() or 1)))
shard = opt('--shard')

# the tests most likely to fail go first (the ones that measure pixels, and what the last release touched), then the rest
FIRST = ['zoom', 'mobile_overflow', 'allsections', 'tooltips', 'matrix', 'timetable', 'selection_bar', 'ctxmenu_mouse', 'task_panel', 'eink', 'print_borders', 'habits', 'v0110_core']
rank = lambda t: next((i for i, w in enumerate(FIRST) if t.name == f'test_{w}.py'), len(FIRST))

# files a test reads besides dist/ and lib.py (paths relative to the repository root; a trailing / means the whole folder)
DEPENDS = {
    'test_libaccount.py': ['test/fixtures/packs/'], 'test_packlib.py': ['test/fixtures/packs/'], 'test_packstats.py': ['test/fixtures/packs/'],
    'test_screenshots.py': ['scripts/screenshots/', 'build-app.mjs', 'package.json', 'src/'], 'test_help_about.py': ['package.json'],
    'test_update.py': ['package.json'], 'test_eink.py': ['build-app.mjs'], 'test_watch.py': ['build-app.mjs'],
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

lock = threading.Lock(); failed = []; done = 0; stopped = threading.Event(); t0 = time.time()
TIMEOUT = int(os.environ.get('OPENTICK_TEST_TIMEOUT', '600'))


def run_one(t):
    global done
    if stopped.is_set(): return None
    s = time.time(); buf = []
    live = jobs == 1
    # every test gets its own temp dir for whatever it writes (downloads, screenshots) so parallel runs cannot touch each other's files
    tmp = tempfile.mkdtemp(prefix='ot-bt-')
    e = dict(os.environ, TMPDIR=tmp, SHOTS=os.environ.get('SHOTS', tmp))
    if live:
        with lock: print(f'\n[{t.name}] …', flush=True)
    p = subprocess.Popen([sys.executable, '-u', str(t)], cwd=here, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, env=e)
    timer = threading.Timer(TIMEOUT, p.kill); timer.start()
    try:
        for line in p.stdout:
            buf.append(line)
            if live:
                with lock: print('    ' + line.rstrip(), flush=True)
        code = p.wait()
    finally:
        timer.cancel()
    dt = time.time() - s
    killed = code in (-9, 137) and dt >= TIMEOUT - 1
    with lock:
        done += 1
        if not live:
            print(f'\n[{t.name}] output:', flush=True)
            for line in buf: print('    ' + line.rstrip(), flush=True)
        if code:
            failed.append(t.name)
            print(f'[{done}/{len(todo)}] ✗ FAILED {t.name} (exit {code}{", timed out after %ds" % TIMEOUT if killed else ""}, {dt:.0f}s)', flush=True)
            if stop: stopped.set()
        else:
            print(f'[{done}/{len(todo)}] ✓ {t.name} ({dt:.0f}s)', flush=True)
            store['time'][t.name] = round(dt, 1)
            if use_cache and t.name not in NEVER_CACHE: store['pass'][t.name] = keys[t.name]
    return code


with cf.ThreadPoolExecutor(max_workers=jobs) as ex:
    list(ex.map(run_one, todo))

if use_cache or todo:
    try:
        CACHE.parent.mkdir(parents=True, exist_ok=True)
        for n in failed: store['pass'].pop(n, None)
        CACHE.write_text(json.dumps(store, indent=1, sort_keys=True))
    except OSError as e: print(f'(could not write the result cache: {e})')
if '--write-timings' in args and not failed:
    new = dict(timings); new.update(store['time']); TIMINGS.write_text(json.dumps({k: new[k] for k in sorted(new) if (here / k).exists()}, indent=1) + '\n')
not_run = len([t for t in todo]) - done
print(f'\n{len(all_tests) - len(failed) - not_run} passed ({len(skipped)} from the cache), {len(failed)} failed' + (f', {not_run} not run after the first failure (use --all to run the rest)' if not_run else '') + f', {time.time() - t0:.0f}s in total' + (': ' + ', '.join(failed) if failed else ''), flush=True)
sys.exit(1 if failed else 0)
