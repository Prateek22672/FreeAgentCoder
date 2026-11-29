"""Merge the extracted design systems (one JSON array per batch) into references-2026-11-30.json, with every measured
colour snapped to the exact colour the picture uses most near it: the first sampling rounded shades down in steps of 6,
which made whites #fcfcfc and pages a little dark. Roles the extraction marked "estimated" are snapped only when an exact
match is close and common; the rest are kept as read.

Usage: python docs/research/design_references/merge-refs.py <batch.json> [<batch.json> ...]
"""
import json
import sys
from collections import Counter
from pathlib import Path

from PIL import Image

here = Path(__file__).parent
ROLES = ['page', 'surface', 'surface2', 'line', 'ink', 'muted', 'accent', 'onAccent', 'detail', 'positive', 'negative', 'warning', 'sidebar']


def rgb(hex_):
    h = hex_.lstrip('#')
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def hexof(c):
    return '#%02x%02x%02x' % c


def snapper(path: Path):
    image = Image.open(path).convert('RGB')
    data = image.get_flattened_data() if hasattr(image, 'get_flattened_data') else image.getdata()
    counts = Counter(data)
    total = sum(counts.values())
    common = [(c, n) for c, n in counts.most_common(6000) if n >= 8]

    def snap(hex_, min_share):
        if not isinstance(hex_, str) or not hex_.startswith('#') or len(hex_) != 7:
            return hex_
        want = rgb(hex_)
        # The sampler rounded each channel down to a step of 6, so the real colour is 0 to 5 above it in every channel:
        # only those are candidates (a wider reach let a white card snap to the grey page beside it).
        near = [(c, n) for c, n in common if all(0 <= a - b <= 5 for a, b in zip(c, want)) and n / total >= min_share]
        return hexof(max(near, key=lambda cn: cn[1])[0]) if near else hex_

    return snap


merged = []
for batch in sys.argv[1:]:
    merged.extend(json.loads(Path(batch).read_text(encoding='utf8')))

changed = 0
for ref in merged:
    snap = snapper(here / ref['file'])
    estimated = set(ref.get('estimated') or [])
    pal = ref['palette']
    for role in ROLES:
        if pal.get(role):
            before = pal[role]
            # Measured: the exact colour inside the rounded bucket. Estimated (read from pixels by hand): kept as read.
            pal[role] = snap(before, 0.0004) if role not in estimated else before
            changed += pal[role] != before
    pal['chart'] = [snap(c, 0.0003) for c in pal.get('chart') or []] if 'chart' not in estimated else pal.get('chart') or []

ids = [r['id'] for r in merged]
assert len(ids) == len(set(ids)), 'ids repeat'
(here / 'references-2026-11-30.json').write_text(json.dumps(merged, indent=1, ensure_ascii=False), encoding='utf8')
print(f'merged {len(merged)} references, {changed} colours snapped to the picture')
