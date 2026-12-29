# kits/godot

- `starter/`: the Godot kit used by `mpstudio create --kit godot`: Godot 4.7 project (GDScript, GL Compatibility, single-threaded web export), the `MP` autoload that wraps `window.MotionPad`, a board scene, rules with a headless test runner, the export preset, and the page and boot script that replace the engine's default page. `game.json` sets `build.type` "godot"; `mpstudio build` runs the tests, exports and assembles `dist/`. The game reports `next`, the steps that would help, and shows itself with nobody on the mat (`skills/motionpad-game/references/attract.md`).

It needs Godot 4.7.x and its web export templates, installed by the person. The first build takes about a minute.
