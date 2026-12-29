# {{title}}

A mat game made with the 2D starter. The player steps on a 3x3 mat; the game only ever sees `window.MotionPad`.

Commands, run from this folder: `mpstudio build .`, `preview .`, `playtest .`, `check .`, `status .`, `clean .`, `doctor .`. The rules block at the end of this file (written by `mpstudio create` and `mpstudio init`) says which skill to read when; after export, tell the person where the `.mpsg` file is and that they publish it themselves or try it on a phone with `mpstudio pair <file>`.

Skills for this kit (read with `mpstudio skill <name>`): `webgl-game` (layout, package rules, the loop), `mat-game-design`, `technique-picker`, `game-audio`. Want three.js, rules with tests or sound? Start from `mpstudio create --kit webgl-3d` instead.

- `src/main.js` is bundled into `dist/` by `mpstudio build`; files in `public/` are copied as they are.
- `mpstudio preview .` plays it in a browser (keys Q W E / A S D / Z X C are cells 1-9).
- `mpstudio check .` must say PASS before anything is exported.
- The game can show itself with nobody on the mat (`"attract": true` in `game.json`): while `MotionPad.attract` is true, `src/main.js` starts a round at once and another when it ends, and a player in the page steps on what `nextSteps()` names. When you change the game, keep both working, or take `attract` out of `game.json`: `mpstudio skill motionpad-game attract.md`.
- `mpstudio export .` signs a `.mpsg` next to the project; `mpstudio skill export-game` says what to tell the person (back up a new key; publishing is theirs).
- Only relative paths; no network, no inline scripts, no `eval`; sound above 16 kHz is refused.
- If you keep the kit's menu: title and results are run by the captain (the one the player app names, else the first player to step), also touchable: `src/menu.js` holds the rules (no DOM, no timers), `src/menu-ui.js` and the `#menu` styles in `public/index.html` draw it. Read `mpstudio skill mat-game-design menus.md` before adding a screen or a layout.
- `tags` in `game.json` starts empty: as soon as you know what kind of game it is, run `mpstudio tags` and set at least one Genre (`kind`) tag, up to 8 ids in all (at most 3 Mechanics and 2 from each other group). Pick the Genre and Play mode first, then Mechanics, Theme & look and Occasion & mood. `mpstudio check .` fails until there is a Genre tag.
