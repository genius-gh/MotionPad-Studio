# Pedal Pals (踏踏小車隊)

A four-player floor-mat kart race made with Godot 4.7 (GDScript, GL Compatibility, single-threaded web export). It is an example of the Godot kit and of a scene controlled by the mat; read `README.md` for how it plays and `DESIGN-CHOICES.md` for why.

- All rules live in `project/scripts/core/` (no nodes): `track_data.gd`, `race_sim.gd`, `racer.gd`, `item_layout.gd`, `flow.gd`. Views are in `project/scripts/view/`, `project/scripts/game.gd` wires them. `project/scripts/motionpad.gd` is the only input path.
- `mpstudio build .` runs the font checks and the rule tests (`project/test/run.gd`) before the export; `mpstudio check .` and `mpstudio check . --session-audio` must say PASS.
- Sounds are made by `tools/make_audio.py` and never at run time. Every `project/audio/*.wav.import` keeps `compress/mode=0`: the default lossy mode adds content above the ceiling that the session measurement catches.
- Text is in `project/scripts/strings.gd`. After changing any text run `tools/make_font.py` again (the web build has no system fonts).
- Exporting and signing are for the person to run; `tools/export-test.mjs` rehearses it on a copy with a throwaway key.
