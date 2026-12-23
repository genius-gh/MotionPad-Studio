# {{title}}

A mat game made with the Godot starter (Godot 4.7, GDScript, GL Compatibility, single-threaded web export). The player steps on a 3x3 mat; the game only ever sees `window.MotionPad`, through the `MP` autoload.

Commands, run from this folder: `mpstudio build .`, `preview .`, `playtest .`, `check .`, `status .`, `clean .`, `doctor .`. The rules block at the end of this file (written by `mpstudio create` and `mpstudio init`) says which skill to read when; after export, tell the person where the `.mpsg` file is and that they publish it themselves or try it on a phone with `mpstudio pair <file>`.

Skills for this kit (read with `mpstudio skill <name>`): `godot-game` (export settings, the page, the autoload), `mat-game-design`, `technique-picker`, `game-audio`.

- `project/scripts/rules.gd` holds the rules (no nodes); `project/test/run.gd` tests them. `project/scripts/board.gd` draws and wires; `project/scripts/motionpad.gd` is the only input path.
- `project/scripts/save_record.gd` and the `Save` autoload keep the best score (host `MotionPad.storage` when there, `user://` otherwise); `project/test/save_test.gd` tests the record. See `mpstudio skill motionpad-game saving.md`.
- `shell/index.html` and `shell/boot.js` replace the engine's default page (it has an inline script, which the policy blocks). Keep the marker `/*GODOT_CONFIG*/null` in `boot.js`.
- `mpstudio build .` runs the tests in `game.json` `build.tests`, then the headless web export, then assembles `dist/`. It needs Godot 4.7.x and its web export templates on the PATH (or `MPSTUDIO_GODOT`); do not install them yourself, tell the person. The first build takes a minute.
- `mpstudio check .` must say PASS before anything is exported. `mpstudio preview .` plays it (keys Q W E / A S D / Z X C are cells 1-9).
- Sounds: WAV files in `project/audio/`, mono 16-bit PCM at 48 kHz, imported as PCM (`project.godot` already sets `compress/mode` 0 for new files; check a file's `.import` if Godot offers its lossy default). `mpstudio check` cannot read sound inside the `.pck`, so `node tools/measure_audio.mjs` tests each file, and `mpstudio check . --session-audio` is the real test: it measures what the running game plays. A file at another rate passes the first and fails the second (proved), and so can a lossy import (see the `godot-game` skill, gotchas).
- Several players: `MP.player_count()` says how many are seated; off the web `-- --layout=pairs4` (or `cross2`) groups the keys like that layout, `-- --players=N` sets the count.
- `mpstudio export .` signs a `.mpsg` next to the project; `mpstudio skill export-game` says what to tell the person (back up a new key; publishing is theirs).
- No `JavaScriptBridge.eval()`, no network classes, no C#. Sound is prepared files, never generated at run time. The web build has no system fonts: bring a font for any text beyond Latin.
- Languages: `LANGUAGES` in `board.gd` repeats `languages` in `game.json`, which the web build cannot read; the menu speaks one of them. Add a language to both once `PAGES` has its text and the game bundles a font that draws it.
- `public/licenses/third_party.txt` is shipped with the game: keep it true when you add a font, image or sound.
- If you keep the kit's menu: title and results are run by the captain (the one the player app names, else the first player to step), also touchable: `project/scripts/menu.gd` (`MatMenu`) holds the rules, `project/test/menu_test.gd` tests them against `menu_vectors.json`, `board.gd` draws the menu. Read `mpstudio skill mat-game-design menus.md` before adding a screen or a layout. The kit declares `full` and `cross2` in `game.json` `pad`; remove `cross2` for a one-player game.
- `tags` in `game.json` starts empty: as soon as you know what kind of game it is, run `mpstudio tags` and set at least one Genre (`kind`) tag, up to 8 ids in all (at most 3 Mechanics and 2 from each other group). Pick the Genre and Play mode first, then Mechanics, Theme & look and Occasion & mood. `mpstudio check .` fails until there is a Genre tag.
