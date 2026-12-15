# Pedal Pals (踏踏小車隊)

A kart race for two to four people on one mat. Each player has two cells, one for each foot (the `pairs4` layout). Step left, right, left, right and your little pedal kart rolls; the screen shows the race itself, never a picture of the mat. Three laps, about a minute. Text is Traditional Chinese with an English line under it. Made with Godot 4.7 (GDScript, GL Compatibility), exported with the single-threaded web template and a custom page.

Tags in `game.json`: `race`, `alternate` (the list is `mpstudio tags`).

## How it plays

- **Pedal**: alternate feet. An even beat is worth more than speed, and stepping faster than about two times a second adds nothing. One foot repeated does almost nothing.
- **Change lane**: two quick steps on the same foot move one lane left or right (three lanes).
- **Items**: a yellow zip pad speeds you up, a bubble gives a shield that takes the next jelly puddle, a purple jelly puddle slows you for a moment. The sand track has soft sand strips that slow you outside the clear lane; the ice track makes the kart glide.
- **Catch-up**: the kart behind gets a speed bonus and a runaway leader gives a little back, so a small child can finish near a grown-up. Nobody is out of the race.
- **Players**: each player has a colour and a shape: 1 red circle, 2 yellow square, 3 green triangle, 4 purple diamond, by the mat group the player checked in on (someone alone on the second group is player 2). Two or three players work the same; an empty seat just stays on the grid.
- **Controls by position name**: the game reads each event's `key`, `left` or `right`, never a cell number. The picture on every card is the laid-out pair, a left pad and a right pad (the cell numbers printed on them are only a label).
- **Menus and the captain**: the first player to step is the captain (a crown and the seat number on the focused track card, the corner card and the seat pill). Only the captain's steps run the track choice and the podium: left foot moves to the previous option, right foot to the next, and both feet together (within 0.1 s of each other) confirm the focused one; standing still never confirms. Other players' steps make their pill hop and never move the cursor. The title and the grid warm-up are "everyone ready" pages: each player's own step ticks their card, the karts still roll, and after 10 seconds the captain's next step starts with those who are ready. Every option can also be touched or clicked, and a touch on a seat's pill makes that seat captain. A hint bar at the bottom of every menu shows the captain's own two tiles with the ones to step lit (left, right, then both for OK), the Chinese word over the English one.
- **Screens**: title (a toy: step and the karts roll), track choice (the captain's), warm-up on the grid, countdown, race, finish, podium (race again, or pick another track).

Tracks: Meadow Loop (smooth), Dune Bends (soft sand), Frost Lake (ice).

## What you need

- Godot 4.7.x with its web export templates, on the PATH as `godot` (or set `MPSTUDIO_GODOT`). Studio does not install it.
- Node 24 and Chrome, as for any Studio project.
- Only to make the assets again: Python 3 with numpy and scipy (`tools/make_audio.py`), fontTools with skia-pathops and the Noto Sans TC variable font (`tools/make_font.py`).

## Play it

```sh
mpstudio preview .   # builds first (about a minute), then serves it
```

Keys Q W E / A S D / Z X C are cells 1 to 9. With `pairs4`: player 1 left Q, right W; player 2 left E, right D; player 3 left C, right X; player 4 left Z, right A. Open the address `preview` prints; `players=3` in it gives three seats.

You can also open `project/` in the Godot editor; the same keys work and `-- --players=3` sets the seats.

## Build, check, export

```sh
mpstudio build .                  # fonts, rule tests, Godot export, page and licences into dist/
mpstudio check .                  # must say PASS
mpstudio check . --session-audio  # records the whole session's sound and measures it
mpstudio export .                 # signs a .mpsg with your author key (a page opens if the key has a passphrase)
node tools/export-test.mjs <empty-work-dir>   # the same pipeline on a copy with a throwaway key
```

`dist/` is about 43 MB (almost all the engine's `.wasm`, about 13 MB zipped with the game) and is never committed.

## Tests

```sh
godot --headless --path project --script res://test/run.gd
```

Ten suites (`project/test/suite_*.gd`): tracks, pedalling, steering, items, catch-up, finish order, the order of screens (including pause and an absent player), the menus (captain only, waves, the chord that confirms, standing still that never does, the podium menu, the ready pages, touch, a fuzz of other seats' steps), whole sessions for two, three and four players driven only by scripted events, and a seeded fuzz of random events. `mpstudio build` runs it before exporting.

## What is where

| Path | What |
|---|---|
| `game.json` | the manifest: `pad` with `pairs4`, two to four players, the Godot build settings |
| `project/scripts/core/` | the rules, no nodes: track, race simulation (fixed step 1/60 s, seeded), items, flow of screens and menus |
| `project/scripts/view/` | drawing: track, karts, items, particles, HUD, sound |
| `project/scripts/menu.gd` | `MatMenu`, a copy of the Godot kit's menu module (captain, chord confirm, hint text, waits); the game's own words stay in `strings.gd` |
| `project/scripts/game.gd`, `motionpad.gd` | the scene that connects them, and the `MP` autoload (the only input path; `layout_id()`, `seated_players()` and `set_route()` are copied from the kit) |
| `project/test/` | the headless rule tests |
| `project/dev/` | font baking and glyph check, run by the build, kept out of the export |
| `project/audio/` | the sounds, made by `tools/make_audio.py` (48 kHz WAV, kept as PCM) |
| `project/fonts/` | the font subset (`.ttf`, committed) and its baked distance field (`.res`, made by the build) |
| `shell/` | the page and boot script that start the engine, with the loading screen |
| `public/` | cover and licence texts copied into `dist/` |
| `tools/` | `make_audio.py`, `measure_audio.mjs`, `make_font.py`, `shots.mjs` (screenshots by real key presses), `export-test.mjs` |
| `licenses/` | licence of the font; `public/licenses/` is what ships |
| `DESIGN-CHOICES.md` | which techniques it uses, which it does not, and every parameter |

## Sound

Every sound is a file made offline by `tools/make_audio.py`; nothing is made while the game runs. Effects peak at -3 dBFS, music is -16 LUFS. `mpstudio check` cannot read sounds inside the `.pck`, so `tools/measure_audio.mjs` measures the files before import with the Studio's own rule, and `check --session-audio` measures what is really played. Keep `compress/mode=0` in every `audio/*.wav.import`: the default lossy WAV import adds content above the ceiling.

## Not verified

A real mat, a real phone, the player app's web view, frame rate on a phone, and people (children and grown-ups) playing it. A computer pass is not a phone pass.
