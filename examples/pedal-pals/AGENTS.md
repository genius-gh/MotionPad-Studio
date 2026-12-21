# Pedal Pals (踏踏小車隊)

A four-player floor-mat kart race made with Godot 4.7 (GDScript, GL Compatibility, single-threaded web export). It is an example of the Godot kit and of a scene controlled by the mat; read `README.md` for how it plays and `DESIGN-CHOICES.md` for why.

- All rules live in `project/scripts/core/` (no nodes): `track_data.gd`, `race_sim.gd`, `racer.gd`, `item_layout.gd`, `flow.gd`. Views are in `project/scripts/view/`, `project/scripts/game.gd` wires them. `project/scripts/motionpad.gd` is the only input path.
- `mpstudio build .` runs the font checks, the rule tests (`project/test/run.gd`) and the language scene test (`project/test/language_scene.gd`) before the export; `mpstudio check .` and `mpstudio check . --session-audio` must say PASS.
- Sounds are made by `tools/make_audio.py` and never at run time. Every `project/audio/*.wav.import` keeps `compress/mode=0`: the default lossy mode adds content above the ceiling that the session measurement catches.
- Text is in `project/scripts/strings.gd`, in the four languages `game.json` declares; Traditional Chinese is the original and every language has every word (`suite_text`). After changing any text run `tools/make_font.py` again with the three Noto Sans sources (the web build has no system fonts; the build's glyph check fails otherwise).
- Small pictures come from `Art` (`project/scripts/view/art.gd`, one texture painted at the start) and a node redraws only when what it shows changes; a language change is such a change, paused or not. A font once loaded stays loaded (`game.gd`): the glyphs of a freed font show as blocks. On a phone every polygon drawn each frame costs a draw call and new GL buffers; README "Frame cost on phones" has the numbers.
- Exporting and signing are for the person to run; `tools/export-test.mjs` rehearses it on a copy with a throwaway key.
