"""Measure the colours of each reference picture: the most used shades with their share of the picture, and the most used
saturated (accent-like) shades on their own, so the palettes in packages/core/src/design/references.ts are measured, not
guessed. Writes samples.json beside the pictures.

Usage: python docs/research/design_references/sample-colours.py <folder> [<folder> ...]
"""
import colorsys
import json
import sys
from collections import Counter
from pathlib import Path

from PIL import Image


def hexof(rgb):
    return '#%02x%02x%02x' % rgb


def measure(path: Path) -> dict:
    image = Image.open(path).convert('RGB')
    width, height = image.size
    small = image.copy()
    small.thumbnail((400, 400))
    data = small.get_flattened_data() if hasattr(small, 'get_flattened_data') else small.getdata()
    # Nearby shades count as one (steps of 6 per channel), so anti-aliasing does not split a colour into many.
    pixels = [(r // 6 * 6, g // 6 * 6, b // 6 * 6) for r, g, b in data]
    total = len(pixels)
    counts = Counter(pixels)
    top = [{'hex': hexof(rgb), 'share': round(n / total * 100, 2)} for rgb, n in counts.most_common(16)]
    # Accent-like: saturated and not too dark or too light.
    vivid = Counter()
    for rgb, n in counts.items():
        h, l, s = colorsys.rgb_to_hls(*(c / 255 for c in rgb))
        if s > 0.35 and 0.18 < l < 0.85:
            vivid[rgb] += n
    accents = [{'hex': hexof(rgb), 'share': round(n / total * 100, 2)} for rgb, n in vivid.most_common(10)]
    return {'size': [width, height], 'top': top, 'vivid': accents}


out = {}
for folder in [Path(f) for f in sys.argv[1:]]:
    for picture in sorted(list(folder.glob('*.png')) + list(folder.glob('*.jpg'))):
        out[f'{folder.name}/{picture.name}'] = measure(picture)
    (folder / 'samples.json').write_text(json.dumps({k: v for k, v in out.items() if k.startswith(folder.name)}, indent=1))
    print(folder, 'measured', sum(1 for k in out if k.startswith(folder.name)))
