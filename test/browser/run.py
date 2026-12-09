# Runs every test/browser/test_*.py, one after another, and shows what each prints AS IT HAPPENS (not only at the end).
#   python3 test/browser/run.py                 all of them
#   python3 test/browser/run.py matrix packlib  only the tests whose name contains one of these words
#   --stop / --all                              stop at the first failure / keep going whatever fails. Default: stop on GitHub Actions (CI is set), keep going on your own machine.
# The order: the tests most likely to fail first (the ones that measure pixels: zoom, overflow, tooltips, matrix, timetable and so on, and what the last release touched),
# so a red run is red within the first minute or two and nobody waits ten minutes to be told. Everything else follows in alphabetical order.
import subprocess, sys, pathlib, time
here = pathlib.Path(__file__).parent
import os
args = sys.argv[1:]; words = [a for a in args if not a.startswith('--')]
stop = '--stop' in args or (bool(os.environ.get('CI')) and '--all' not in args)
FIRST = ['zoom', 'mobile_overflow', 'allsections', 'tooltips', 'matrix', 'timetable', 'selection_bar', 'ctxmenu_mouse', 'task_panel', 'eink', 'print_borders', 'habits']
rank = lambda t: next((i for i, w in enumerate(FIRST) if t.name == f'test_{w}.py'), len(FIRST))
tests = sorted([t for t in here.glob('test_*.py') if not words or any(w in t.name for w in words)], key=lambda t: (rank(t), t.name))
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
    if code and stop: print(f'\nStopped at the first failure ({len(tests) - i} test file(s) not run). Use --all to run the rest.', flush=True); break
print(f'\n{len(tests) - len(failed)} passed, {len(failed)} failed, {time.time() - t0:.0f}s in total' + (': ' + ', '.join(failed) if failed else ''), flush=True)
sys.exit(1 if failed else 0)
