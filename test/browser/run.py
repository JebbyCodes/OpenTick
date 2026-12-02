# Runs every test/browser/test_*.py, one after another, and shows what each prints AS IT HAPPENS (not only at the end).
#   python3 test/browser/run.py                 all of them
#   python3 test/browser/run.py matrix packlib  only the tests whose name contains one of these words
import subprocess, sys, pathlib, time
here = pathlib.Path(__file__).parent
words = sys.argv[1:]
tests = [t for t in sorted(here.glob('test_*.py')) if not words or any(w in t.name for w in words)]
failed, t0 = [], time.time()
print(f'Running {len(tests)} browser test file(s)…', flush=True)
for i, t in enumerate(tests, 1):
    print(f'\n[{i}/{len(tests)}] {t.name} …', flush=True); s = time.time()
    p = subprocess.Popen([sys.executable, '-u', str(t)], cwd=here, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    tail = []
    for line in p.stdout:  # every line shows up the moment the test prints it
        print('    ' + line.rstrip(), flush=True); tail.append(line)
    code = p.wait(); dt = time.time() - s
    if code: failed.append(t.name); print(f'[{i}/{len(tests)}] ✗ FAILED {t.name} (exit {code}, {dt:.0f}s)', flush=True)
    else: print(f'[{i}/{len(tests)}] ✓ {t.name} ({dt:.0f}s)', flush=True)
print(f'\n{len(tests) - len(failed)} passed, {len(failed)} failed, {time.time() - t0:.0f}s in total' + (': ' + ', '.join(failed) if failed else ''), flush=True)
sys.exit(1 if failed else 0)
