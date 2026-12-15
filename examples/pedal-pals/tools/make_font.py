"""Subsets Noto Sans TC (SIL Open Font License 1.1) to the characters the game's scripts use, as one
heavy static weight.

Usage: <python with fonttools and skia-pathops> tools/make_font.py <NotoSansTC-Variable.ttf>
The source is the variable font of the Noto Sans TC family. The web build has no system fonts,
so every glyph on screen has to be in this file; run it again after changing any on-screen text.
A static file rather than the variable font: Godot bakes each glyph into a size-independent
distance field (project/dev/bake_fonts.gd), so nothing is rasterised while the game runs.
"""
import pathlib
import sys

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = pathlib.Path(__file__).resolve().parent.parent
WEIGHT = 800
EXTRA = "×·…—–+-−0123456789%：（）！？，。、「」"


def used_text():
    chars = set(chr(c) for c in range(0x20, 0x7F)) | set(EXTRA)
    for path in sorted((ROOT / "project" / "scripts").rglob("*.gd")):
        chars |= set(path.read_text(encoding="utf-8"))
    return "".join(sorted(c for c in chars if c.isprintable()))


def main():
    text = used_text()
    font = TTFont(sys.argv[1])
    options = subset.Options()
    options.layout_features = ["kern", "palt"]
    options.name_IDs = ["*"]
    options.notdef_outline = True
    sub = subset.Subsetter(options)
    sub.populate(text=text)
    sub.subset(font)
    # Overlapping contours (normal in a variable font) break distance fields: remove them.
    font = instancer.instantiateVariableFont(font, {"wght": WEIGHT}, overlap=instancer.OverlapMode.REMOVE)
    out = ROOT / "project" / "fonts" / "pedalpals-black.ttf"
    font.save(out)
    print(f"{out.relative_to(ROOT)}: {out.stat().st_size} bytes, {len(text)} characters")


if __name__ == "__main__":
    main()
