"""0.12.0: the landscape audit (see test_landscape.py) for the two middle phone sizes (736x414, 844x390)."""
import sys
from test_landscape import *

if __name__ == '__main__':
    sizes = [tuple(map(int, a.split('x'))) for a in sys.argv[1:]] or MID
    allbad = []
    for w, h in sizes:
        print(f'auditing {w}x{h} …', flush=True); allbad += run(w, h)
    if allbad:
        print('\n'.join(allbad)); raise SystemExit(f'{len(allbad)} landscape layout problems')
    print(f'landscape audit passed ({len(sizes)} middle phone sizes with a notch; the same pages, Settings pages, dialogs, help and drawing editor as test_landscape.py)')
