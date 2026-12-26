"""0.12.0: the landscape audit (see test_landscape.py) for the three larger phone sizes (844x390, 915x412, 932x430). Split off so that each file fits the runner's time limit."""
import sys
from test_landscape import *

if __name__ == '__main__':
    sizes = [tuple(map(int, a.split('x'))) for a in sys.argv[1:]] or WIDE
    allbad = []
    for w, h in sizes: allbad += run(w, h)
    if allbad:
        print('\n'.join(allbad)); raise SystemExit(f'{len(allbad)} landscape layout problems')
    print(f'landscape audit passed ({len(sizes)} larger phone sizes with a notch; the same pages, Settings pages, dialogs, help and drawing editor as test_landscape.py)')
