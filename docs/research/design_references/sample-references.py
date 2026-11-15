"""Read the main colours of each reference picture, to replace the "~" colours in packages/core/src/design/references.ts
with measured ones. Usage: python docs/research/design_references/sample-references.py [folder]"""
import sys
from collections import Counter
from pathlib import Path

from PIL import Image

folder = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).parent / 'dashboards-2026-11-15'


def palette(path: Path, count: int = 8) -> list[str]:
    image = Image.open(path).convert('RGB')
    image.thumbnail((320, 320))
    # Nearby shades count as one: rounded to steps of 8 per channel.
    pixels = [(r // 8 * 8, g // 8 * 8, b // 8 * 8) for r, g, b in image.get_flattened_data()] if hasattr(image, 'get_flattened_data') else [(r // 8 * 8, g // 8 * 8, b // 8 * 8) for r, g, b in image.getdata()]
    return ['#%02x%02x%02x' % rgb for rgb, _ in Counter(pixels).most_common(count)]


for picture in sorted(folder.glob('*.png')) + sorted(folder.glob('*.jpg')):
    print(f'{picture.name}: {", ".join(palette(picture))}')
