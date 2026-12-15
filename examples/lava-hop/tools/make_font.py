"""Subsets Noto Sans TC (SIL OFL 1.1) to the characters the game's scripts use, as two static
weights: heavy (900) for headings and numbers, bold (700) for everything else.

Usage: <python with fonttools and skia-pathops> tools/make_font.py <NotoSansTC[wght].ttf>
The source is the variable font from the google/fonts repository (ofl/notosanstc). The web
build has no system fonts, so every glyph on screen has to be in these files; run it again
after changing any on-screen text. Static files rather than one variable font: Godot imports
each with every glyph pre-rendered as a size-independent distance field, so no glyph is
rasterised or uploaded while the game runs.
"""
import pathlib
import sys

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = pathlib.Path(__file__).resolve().parent.parent
WEIGHTS = {"heavy": 900, "bold": 700}
EXTRA = "×·…「」、，。！？：（）—–+-−0123456789%"


def used_text():
    chars = set(chr(c) for c in range(0x20, 0x7F)) | set(EXTRA)
    for path in sorted((ROOT / "project").rglob("*")):
        if path.suffix in (".gd", ".tscn") and ".godot" not in path.parts:
            chars |= set(path.read_text(encoding="utf-8"))
    return "".join(sorted(c for c in chars if c.isprintable()))


def main():
    for name, weight in WEIGHTS.items():
        font = TTFont(sys.argv[1])
        options = subset.Options()
        options.layout_features = ["kern", "palt"]
        options.name_IDs = ["*"]
        options.notdef_outline = True
        sub = subset.Subsetter(options)
        sub.populate(text=used_text())
        sub.subset(font)
        # Overlapping contours (normal in a variable font) break distance fields: remove them.
        font = instancer.instantiateVariableFont(font, {"wght": weight}, overlap=instancer.OverlapMode.REMOVE)
        out = ROOT / "project" / "fonts" / f"lavahop-{name}.ttf"
        font.save(out)
        print(f"{out.relative_to(ROOT)}: {out.stat().st_size} bytes, {len(used_text())} characters")


if __name__ == "__main__":
    main()
