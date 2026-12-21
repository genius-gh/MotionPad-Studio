#!/usr/bin/env python3
"""Pins the bold weight of a variable font and subsets it to the characters one of the game's fonts shows.

Usage: python3 tools/subset-font.py <tc|sc|jp> <variable-font.ttf>
  tc  Noto Sans TC: Traditional Chinese, English, the digits and the signs -> public/fonts/ui.woff2
  sc  Noto Sans SC: Simplified Chinese -> public/fonts/ui-sc.woff2
  jp  Noto Sans JP: Japanese -> public/fonts/ui-jp.woff2
Needs fonttools and brotli. The characters, the output file and the list of what the subset holds
come from FONTS and fontCharacters() in src/strings.js. The three source fonts are under the SIL
Open Font License 1.1, see licenses/.
"""
import json
import subprocess
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

WEIGHT = 800  # the weight every @font-face in public/style.css declares

if len(sys.argv) != 3 or sys.argv[1] not in ('tc', 'sc', 'jp'):
    sys.exit(__doc__)
root = Path(__file__).resolve().parent.parent
font_id, src = sys.argv[1], Path(sys.argv[2])
script = ("import('./src/strings.js').then(m => process.stdout.write(JSON.stringify("
          f"{{ font: m.FONTS['{font_id}'], chars: m.fontCharacters('{font_id}') }})))")
info = json.loads(subprocess.run(['node', '-e', script], cwd=root, check=True, capture_output=True, text=True).stdout)
chars = info['chars']
out = root / 'public' / info['font']['file']

font = TTFont(src)
font = instancer.instantiateVariableFont(font, {'wght': WEIGHT})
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
(root / info['font']['chars']).write_text(present, encoding='utf-8')
missing = sorted(set(chars) - set(present))
print(f'{out.name}: {out.stat().st_size} bytes, {len(present)} characters in the font, missing from the source: {missing}')
