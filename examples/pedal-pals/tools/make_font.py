"""Subsets Noto Sans (SIL Open Font License 1.1) to the characters the game can show, as one heavy
static weight per file.

Usage: <python with fonttools and skia-pathops> tools/make_font.py <NotoSansTC[wght].ttf>
       <NotoSansSC[wght].ttf> <NotoSansJP[wght].ttf>
The sources are the variable fonts from the google/fonts repository (ofl/notosanstc, notosanssc,
notosansjp). The characters come from Godot (dev/chars.gd prints Strings.characters for each
language), found as the build finds it: MPSTUDIO_GODOT, else `godot` on the PATH.

The web build has no system fonts, so every glyph on screen has to be in these files; run it again
after changing any on-screen text. Traditional Chinese and English are drawn with
pedalpals-black.ttf, which holds their characters only. Simplified Chinese and Japanese have files
of their own (pedalpals-sc-black, pedalpals-jp-black) that the game puts in front of that one: they
hold the characters the Traditional Chinese file does not have, and those it has but their font
draws differently (punctuation sits differently, some strokes differ); the rest comes from the
Traditional Chinese file. So a player sees each character drawn the way their language draws it,
and nobody's game loads glyphs only another language needs. Static files rather than the variable
font: the build pre-renders every glyph as a size-independent distance field
(project/dev/bake_fonts.gd), so no glyph is rasterised or uploaded while the game runs.
"""
import json
import os
import pathlib
import subprocess
import sys

from fontTools import subset
from fontTools.pens.recordingPen import RecordingPen
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = pathlib.Path(__file__).resolve().parent.parent
WEIGHT = 800
EXTRA = "×·…—–+-−0123456789%：（）！？，。、「」"
# Strings language -> (output file, index of its source font in argv) for the languages with files of their own.
OWN = {"zh-Hans": ("pedalpals-sc-black", 2), "ja": ("pedalpals-jp-black", 3)}


def characters():
    godot = os.environ.get("MPSTUDIO_GODOT") or "godot"
    out = subprocess.run([godot, "--headless", "--path", str(ROOT / "project"), "--script", "res://dev/chars.gd"],
                         capture_output=True, text=True, check=True).stdout
    line = next(l for l in out.splitlines() if l.startswith("CHARS "))
    return json.loads(line[len("CHARS "):])


def instance(path, text, overlap):
    font = TTFont(path)
    options = subset.Options()
    options.layout_features = ["kern", "palt"]
    options.name_IDs = ["*"]
    options.notdef_outline = True
    sub = subset.Subsetter(options)
    sub.populate(text=text)
    sub.subset(font)
    return instancer.instantiateVariableFont(font, {"wght": WEIGHT}, overlap=overlap)


def drawing(font, ch):
    name = font.getBestCmap().get(ord(ch))
    if name is None:
        return None
    glyphs = font.getGlyphSet()
    pen = RecordingPen()
    glyphs[name].draw(pen)
    return glyphs[name].width, tuple(pen.value)


def save(font, name, text):
    out = ROOT / "project" / "fonts" / f"{name}.ttf"
    font.save(out)
    print(f"{out.relative_to(ROOT)}: {out.stat().st_size} bytes, {len(text)} characters")


def main():
    chars = characters()
    base = "".join(sorted(set("".join(chr(c) for c in range(0x20, 0x7F)) + EXTRA + chars["zh-TW"] + chars["en"])))
    # Overlapping contours (normal in a variable font) break distance fields: the files keep none.
    # The comparison reads the outlines as drawn, before that clean-up.
    keep = instancer.OverlapMode.KEEP_AND_SET_FLAGS
    everything = "".join(sorted(set(base + "".join(chars.values()))))
    tc = instance(sys.argv[1], everything, keep)
    for lang, (name, arg) in OWN.items():
        wide = "".join(c for c in chars[lang] if ord(c) > 0x7F)
        own = instance(sys.argv[arg], wide, keep)
        mine = "".join(c for c in wide if c not in base or drawing(tc, c) != drawing(own, c))
        save(instance(sys.argv[arg], mine, instancer.OverlapMode.REMOVE), name, mine)
    save(instance(sys.argv[1], base, instancer.OverlapMode.REMOVE), "pedalpals-black", base)


if __name__ == "__main__":
    main()
