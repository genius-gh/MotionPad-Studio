# Pedal Pals (踏踏小車隊)

A kart race for two to four people on one mat. Each player has two cells, one for each foot (the `pairs4` layout). Step left, right, left, right and your little pedal kart rolls; the screen shows the race itself, never a picture of the mat. Three laps, about a minute. The text is in Traditional Chinese, Simplified Chinese, English and Japanese, one language at a time: the player app's language (`MotionPad.language`), else the browser's. Made with Godot 4.7 (GDScript, GL Compatibility), exported with the single-threaded web template and a custom page.

Tags in `game.json`: `race`, `alternate` (the list is `mpstudio tags`).

## Try it on Plaza

[Try it on Plaza](https://motionpad-plaza.genius-gh.com/games/pco6avod7u3rh23cehju5rpi2b): the game's page on MotionPad Plaza, where it runs in the browser and the keyboard stands in for the mat. To play it on the mat with your feet, use MotionPad Play, the app that plays Plaza's games on a phone ([Google Play](https://play.google.com/store/apps/details?id=com.geniusholdings.motionpad.play), [App Store](https://apps.apple.com/app/id6847628737)).

## How it plays

- **Pedal**: alternate feet. An even beat is worth more than speed, and stepping faster than about two times a second adds nothing. One foot repeated does almost nothing.
- **Change lane**: two quick steps on the same foot move one lane left or right (three lanes).
- **Items**: a yellow zip pad speeds you up, a bubble gives a shield that takes the next jelly puddle, a purple jelly puddle slows you for a moment. The sand track has soft sand strips that slow you outside the clear lane; the ice track makes the kart glide.
- **Catch-up**: the kart behind gets a speed bonus and a runaway leader gives a little back, so a slower rider finishes near a faster one. Nobody is out of the race.
- **Players**: each player has a colour and a shape: 1 red circle, 2 yellow square, 3 green triangle, 4 purple diamond, by the mat group the player checked in on (someone alone on the second group is player 2). Two or three players work the same; an empty seat just stays on the grid.
- **Controls by position name**: the game reads each event's `key`, `left` or `right`, never a cell number, and shows none. The picture on every card is the laid-out pair, a left pad and a right pad.
- **Menus and the captain**: one player is the captain, the one the player app names (`MotionPad.captain`; a change there holds at once, also while the game is paused or in a race), else the first player to step (a crown and the seat number on the focused track card, the corner card and the seat pill). Only the captain's steps run the track choice and the podium: left foot moves to the previous option, right foot to the next, and both feet together (within 0.1 s of each other) confirm the focused one; standing still never confirms. Other players' steps make their pill hop and never move the cursor. The title and the grid warm-up are "everyone ready" pages: each player's own step ticks their card, the karts still roll, and after 10 seconds the captain's next step starts with those who are ready. Every option can also be touched or clicked, and a touch on a seat's pill makes that seat captain when the app names none. A hint bar at the bottom of every menu shows the captain's own two tiles with the ones to step lit (left, right, then both for OK), with the word beside them.
- **Screens**: title (a toy: step and the karts roll), track choice (the captain's), warm-up on the grid, countdown, race, finish, podium (race again, or pick another track). The place badges over the karts appear when the race starts.
- **Languages**: Traditional Chinese (the original), Simplified Chinese, English, Japanese. The language follows the player app while the game runs (`languagechange`), the loading screen included.

Tracks: Meadow Loop (smooth), Dune Bends (soft sand), Frost Lake (ice).

## Example prompts, rewritten for this README

A game like this can start from one sentence to your agent and grow one request at a time. These are examples of what you could say at each stage, rewritten for this README to match the finished game; they are not a record of what was said while it was made.

| Stage | You could say |
|---|---|
| Start | "Make a kart race in Godot 4 for two to four players on the pairs4 layout: each player has a left and a right tile, and stepping left, right, left, right pedals their kart. Three laps round one track, about a minute, and nobody is out of the race." |
| Add a feature | "Add two quick steps on the same foot to change lane, three tracks (a smooth meadow, dunes with soft sand outside the clear lane, and a frozen lake where the kart glides), and items: a zip pad, a bubble shield and a jelly puddle that slows you." |
| Fix a problem | "Stamping one foot fast is as good as pedalling. Count a stroke only when the foot changes, make an even beat worth more than speed, and add nothing past about two steps a second." |
| Polish | "Keep the race close: the kart behind gets a speed bonus and a runaway leader gives a little back. Let the first player to step run the track choice: left foot for the previous track, right foot for the next, both feet together to choose it." |

## What you need

- Godot 4.7.x with its web export templates, on the PATH as `godot` (or set `MPSTUDIO_GODOT`). Studio does not install it.
- Node 24 and Chrome, as for any Studio project.
- Only to make the assets again: Python 3 with numpy and scipy (`tools/make_audio.py`); fontTools with skia-pathops, Godot (`MPSTUDIO_GODOT`, else `godot` on the PATH) and the Noto Sans TC, SC and JP variable fonts (`tools/make_font.py`).

## Play it

```sh
mpstudio preview .   # builds first (about a minute), then serves it
```

Keys Q W E / A S D / Z X C are cells 1 to 9. With `pairs4`: player 1 left Q, right W; player 2 left E, right D; player 3 left C, right X; player 4 left Z, right A. Open the address `preview` prints; `players=3` in it gives three seats.

You can also open `project/` in the Godot editor; the same keys work, `-- --players=3` sets the seats and `-- --lang=ja` the language (`zh-TW`, `zh-Hans`, `en`, `ja`).

With nobody on the mat the game can show itself (`"attract"` in `game.json`; add `?attract=1` to the preview's address): two riders race on the frost track over and over, without title, menus, warm-up or podium.

## Build, check, export

```sh
mpstudio build .                  # fonts, rule tests, Godot export, page and licences into dist/
mpstudio check .                  # must say PASS
mpstudio check . --session-audio  # records the whole session's sound and measures it
mpstudio export .                 # signs a .mpsg with your author key (a page opens if the key has a passphrase)
node tools/export-test.mjs <empty-work-dir>   # the same pipeline on a copy with a throwaway key
```

`dist/` is about 55 MB as files and 25 MB packed (`check` prints both): the engine's `.wasm` is 40 MB (10 MB packed), the `.pck` 15 MB, of which the sounds are 10 MB of PCM and the fonts' baked distance fields 5.0 MB (saved with zstd at level 19, set in `project.godot`). It is never committed.

## Tests

```sh
godot --headless --path project --script res://test/run.gd
godot --headless --path project --script res://test/language_scene.gd
node --test test/audio-worklets.test.mjs
```

Thirteen suites (`project/test/suite_*.gd`): tracks, pedalling, steering, items, catch-up, finish order, the order of screens (including pause and an absent player), the menus (captain only, the captain the host names and its changes, waves, the chord that confirms, standing still that never does, the podium menu, the ready pages, touch, a fuzz of other seats' steps, the hint in each language), the steps that help and the steps the screen asks for (what `window.__probe()` reports as `next` and `shown` to the simulated players of `mpstudio playtest . --play`), the words (every language has every word, with the same numbers to fill in; the number the captain wears), whole sessions for two, three and four players driven only by scripted events, the game showing itself, and a seeded fuzz of random events. `language_scene.gd` runs the real scene: it changes the language on the title, the track choice and in the race, while playing and while paused, and checks that every word on screen is then in the new language, drawn by its fonts, and that no font drawn with before was freed; it also checks that the two lists of steps are empty while the game is paused. `mpstudio build` runs both before exporting.

## What is where

| Path | What |
|---|---|
| `game.json` | the manifest: `pad` with `pairs4`, two to four players, the Godot build settings |
| `project/scripts/core/` | the rules, no nodes: track, race simulation (fixed step 1/60 s, seeded), items, flow of screens and menus |
| `project/scripts/view/` | drawing: track (drawn into a texture when a race is set up, `track_bake.gd`), karts, items, particles, HUD and its words (`overlay.gd`), sound; `art.gd` paints every small picture into one texture at the start |
| `project/scripts/menu.gd` | `MatMenu`, a copy of the Godot kit's menu module (captain, chord confirm, hint text, waits); the game's own words, in four languages, stay in `strings.gd` |
| `project/scripts/game.gd`, `motionpad.gd` | the scene that connects them, and the `MP` autoload (the only input path; `layout_id()`, `seated_players()`, `groups_by_player()`, `language()` and `set_route()` are copied from the kit; `language_changed` is the host's `languagechange`) |
| `project/test/` | the headless rule tests and the language scene test |
| `test/` | the tests of those two files |
| `project/dev/` | the glyph check and the font baking, run by the build, and the character list `tools/make_font.py` reads; kept out of the export |
| `project/audio/` | the sounds, made by `tools/make_audio.py` (48 kHz WAV, kept as PCM) |
| `project/fonts/` | the font subsets (`.ttf`, committed): `pedalpals-black` for Traditional Chinese and English, `pedalpals-sc-black` and `pedalpals-jp-black` with the characters Simplified Chinese and Japanese draw differently or the first lacks; their baked distance fields (`.res`, made by the build, not committed) |
| `shell/` | the page and boot script that start the engine, with the loading screen |
| `public/` | cover and licence texts copied into `dist/`, and `index.audio.worklet.js` and `index.audio.position.worklet.js`, which take the place of the engine's files of those names (see "Memory on an iPhone") |
| `tools/` | `make_audio.py`, `measure_audio.mjs`, `make_font.py`, `shots.mjs` (screenshots by real key presses; `--lang` sets the browser's language, `--switch` has the host change it), `export-test.mjs` |
| `licenses/` | licences of the fonts and of the engine code those two files are derived from; `public/licenses/` is what ships |
| `DESIGN-CHOICES.md` | which techniques it uses, which it does not, and every parameter |

## Sound

Every sound is a file made offline by `tools/make_audio.py`; nothing is made while the game runs. Effects peak at -3 dBFS, music is -16 LUFS. `mpstudio check` cannot read sounds inside the `.pck`, so `tools/measure_audio.mjs` measures the files before import with the Studio's own rule, and `check --session-audio` measures what is really played. Keep `compress/mode=0` in every `audio/*.wav.import`: the default lossy WAV import adds content above the ceiling.

## Frame cost on phones

On a phone the engine's frame mostly waits on WebGL. In the player app on a mid-range Android phone, 45 percent of the page's main thread went to `getParameter` while the game drew its pictures as shapes: the web runtime calls it when it hands each frame over, and it waits until the GPU side has taken that frame's commands, so the cost of a frame follows the number of commands in it. The game therefore sends as little drawing work a frame as it can:

- The track and its scenery are drawn into a texture (`track_bake.gd`) when a race is set up (the title's, then each race's), and again only when the window grows enough to need a finer one. That one frame is long on a phone: the run below has a frame of 0.1 to 0.17 s at about each of those moments.
- Every small picture (karts, markers, items, particles, the HUD's plates) is painted into one texture when the game starts (`art.gd`). Each frame draws rectangles from it with one shared material, which the engine batches and builds no buffers for. A marker is drawn again only when what it shows changes, the particles only while some live.
- The HUD's words are a layer of their own above its pictures (`overlay.gd`), from the font's pre-baked distance field.

Drawing the same pictures as shapes each frame, as the game did before, cost about 33,500 WebGL calls, 840 draw calls and 320 new vertex arrays a frame of the race (headless Chrome, 844 x 390, four players on the meadow track). Now, in Traditional Chinese and in English, a frame of the race, the title or the podium takes about 310 calls and 6 draw calls and makes no vertex array or buffer. Japanese and Simplified Chinese draw their words from two font textures, their own glyphs and the shared ones, and each change between the two is a draw call of its own:

| a frame (calls / draw calls) | title | track choice | race | podium |
|---|---|---|---|---|
| Traditional Chinese, English | 310 / 6 | 270 / 5 | 310 / 6 | 310 / 6 |
| Japanese | 1,309 / 33 | 788 / 19 | 384 / 8 | 754 / 18 |
| Simplified Chinese | 1,679 / 43 | 1,417 / 36 | 458 / 10 | 1,013 / 25 |

None of these makes a vertex array or a buffer; the arc that closes the warm-up (at most its last three seconds) makes three of each a frame. On that phone, in the player app with its on-screen pad for 30 minutes, the game held about 60 frames a second instead of about 19, and the page's memory rose about 0.4 MiB a minute (352 MiB at the start, 363 at the end, 380 at most). Most of the growth this game had before was stopped by the two changes `mpstudio build` makes to the engine's runtime (see `mpstudio skill godot-game web-export.md`); the frame rate comes from this drawing, and `getParameter` now takes 13 percent of the main thread, which is idle for 39 percent.

## Memory on an iPhone

On an iPhone the page grew from 418 to 571 MiB in 30 minutes of play, while on Android it stayed level. Two things add up:

- The first time a track's music plays, the engine keeps it decoded, 8 to 11 MB each: about 37 MB once all four have played, and no more after that.
- The engine's two sound worklets send the page a message for every audio block, about 375 a second each. WebKit keeps a small record for every message that reaches the page's script, and gives the memory back only in a full collection. In the iPhone simulator that came about 15 minutes apart, and until then the records grew by about 2.3 MB a minute.

The two worklets in `public/` do the same work with far fewer messages: ten position reports a second (the game never asks for a position) and one report every fourth block from the mixer, which only plays silence here, because every sound of the game is a sample. The build copies `public/` over the engine's files, so nothing else changes. With them the records stay level in the simulator. Not measured on an iPhone yet: Lava Hop has the engine's own worklets and the same growing records in the simulator, yet stayed level on the phone, so the phone may not collect as the simulator does. Another Godot version may change what the page and its worklets say to each other: compare the two files with the export's own when you change it.

## Not verified

A real mat (the player app listening to it, which also gives the game the whole screen), an iPhone, and people playing it. The phone run above used the player app's on-screen pad, which leaves the game a smaller canvas; a computer pass is not a phone pass.
