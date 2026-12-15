#!/usr/bin/env python3
"""Pins the bold weight of a variable font and subsets it to the characters the game shows.

Usage: python3 tools/subset-font.py <variable-font.ttf> <out.woff2> [weight]
Needs fonttools and brotli. The characters come from src/strings.js (fontCharacters()).
The source font is Noto Sans TC (SIL Open Font License 1.1), see licenses/.
"""
import subprocess
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

root = Path(__file__).resolve().parent.parent
src, out = Path(sys.argv[1]), Path(sys.argv[2])
weight = float(sys.argv[3]) if len(sys.argv) > 3 else 800
chars = subprocess.run(
    ['node', '-e', "import('./src/strings.js').then(m => process.stdout.write(m.fontCharacters()))"],
    cwd=root, check=True, capture_output=True, text=True).stdout

font = TTFont(src)
font = instancer.instantiateVariableFont(font, {'wght': weight})
options = subset.Options()
options.flavor = 'woff2'
options.layout_features = ['kern', 'locl']
options.name_IDs = [1, 2, 3, 4, 6, 13, 14]
options.notdef_outline = True
sub = subset.Subsetter(options)
sub.populate(text=chars)
sub.subset(font)
out.parent.mkdir(parents=True, exist_ok=True)
subset.save_font(font, out, options)
present = ''.join(sorted(chr(c) for c in TTFont(out).getBestCmap() if c > 31))
(root / 'tools' / 'ui-font-chars.txt').write_text(present, encoding='utf-8')
missing = sorted(set(chars) - set(present))
print(f'{out}: {out.stat().st_size} bytes, {len(present)} characters in the font, missing from the source: {missing}')
