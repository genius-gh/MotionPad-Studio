# Lava Hop (熔岩跳格)

A game for one or two players on the `cross2` preset layout. Each player has four tiles (front, left, right, back) that act as a D-pad: one step hops the character one slab. After the mat is taken apart each player's group is a plus (front ahead, back behind, left and right beside) and the on-screen legend is drawn that way; the actions follow those position names. A step belongs to the player index and position name the runtime puts on the event, never to a cell number: one person alone is always player 0 (red circle) whichever cross of the mat they stand on, and their panel, legend and character follow the cells they stand on. On the 3x3 mat the first cross is cells 1 (front), 7 (left), 3 (right), 9 (back) and the second cross 2, 4, 6, 8, which is how the keyboard stand-in numbers them; the game never reads those numbers except for a step with no player in the unhosted preview. The board is 4x4, 6x6 or 8x8 slabs over lava (three difficulties). Slabs crack with a warning, break, fall into the lava and come back later; the generator always leaves a reachable safe slab, which `project/dev/test_fair.gd` proves over many seeds, sizes and player counts. Gems give points; a burn costs a heart and respawns you, and a player with no hearts is a ghost for a few seconds, never out of the game. A round lasts 60 to 90 seconds. The difficulty select and the results are menus run by the captain (left and right move, front confirms, back goes back, holding back for 2 seconds leaves): the player the app names (`MotionPad.captain`; a change there holds at once, also while the game is paused or in a round), else the first seated player to step, or whoever's badge is touched after that; the other player's steps only wave, and a second player who joins by stepping never takes the crown. With one player there is no crown. When the player app hosts the game, the players its lobby checked in are final for the session: nobody joins by stepping, and nothing is drawn or heard for an unseated player (no panel, legend, prompt, character or result row); with one seated player every step with no player is ignored. Only without a host (the bare page, the keyboard preview) can the other player still join, by stepping a cell of the empty seat; the game tells the two apart by `MotionPad.source`, which is `keyboard` without a host. Anyone can also touch a card or an option. The results offer Play again, Change difficulty and Leave. P1 is a red circle, P2 a yellow square, so colour is never the only cue.

Tags in `game.json`: `arcade`, `dodge`, `reflex` (the list is `mpstudio tags`).

In-game text is in Traditional Chinese, Simplified Chinese, English and Japanese (`project/scripts/text.gd`): the host's display language (`MotionPad.language`, also when it changes during play), else the browser's; any other language shows English. Made with Godot 4.7 (GDScript, GL Compatibility), exported with the single-threaded web template and a custom page; sounds are made offline by `tools/make_audio.py`.

## Try it on Plaza

[Try it on Plaza](https://motionpad-plaza.genius-gh.com/games/giejvqlskhm6tqgxl2up2bwxbt): the game's page on MotionPad Plaza, where it runs in the browser and the keyboard stands in for the mat. To play it on the mat with your feet, use MotionPad Play, the app that plays Plaza's games on a phone ([Google Play](https://play.google.com/store/apps/details?id=com.geniusholdings.motionpad.play), [App Store](https://apps.apple.com/app/id6847628737)).

## Example prompts, rewritten for this README

A game like this can start from one sentence to your agent and grow one request at a time. These are examples of what you could say at each stage, rewritten for this README to match the finished game; they are not a record of what was said while it was made.

| Stage | You could say |
|---|---|
| Start | "Make a hopping game in Godot 4 for one or two players on the cross2 layout: each player's four tiles are a D-pad that hops a character one slab across a board over lava. Slabs crack with a warning, break, fall into the lava and come back later." |
| Add a feature | "Add three difficulties, a 4x4 board for 60 seconds, 6x6 for 75 and 8x8 for 90, chosen in a menu the first player to step runs with their feet, and gems for points." |
| Fix a problem | "Sometimes no safe slab can be reached. Make the generator always leave one within reach, and add a test that proves it over many seeds, board sizes and player counts." |
| Fix a problem | "The whole-session sound check hears a click when the game is paused. Ramp the music and effects down before they stop, and the music back up on resume." |
| Polish | "Make the warning easy to read without colour: a zig-zag crack, an emptying ring and a '!', then a white-hot blink just before the slab breaks. Give every hop a squash on landing and a puff of dust." |

## What you need

- Godot 4.7.x with its web export templates, on the PATH as `godot` (or set `MPSTUDIO_GODOT` to its path). Studio does not install it for you.
- Node 24 and Chrome, as for any Studio project.
- Optional, only to re-make assets: Python 3 with numpy and scipy (`tools/make_audio.py`), fontTools with skia-pathops (`tools/make_font.py`, which also runs Godot to read the game's words).

## Play it

```sh
mpstudio preview .      # builds first (about a minute), then serves it; keys Q W E / A S D / Z X C are cells 1-9; the preview needs the cross2 layout and the number of players
```

You can also open `project/` in the Godot editor; there the same keys work and P / R stand in for the host's pause and resume.

## Build, check, export

```sh
mpstudio build .      # the Godot headless export, then the page in shell/ and public/ into dist/
mpstudio check .      # must say PASS
mpstudio export .     # signs a .mpsg with your author key (a page opens if the key has a passphrase)
```

How the build works is in `game.json` (`build.type` "godot"): import, bake the fonts and check the glyphs (`prepare`), run the tests (`tests`: `dev/run_tests.gd`, which fails when a suite does not parse, does not reach its `OK <name> <n> checks` line, or fails a check, and `dev/test_language.gd`, which plays the real scene headless and changes the language on the title, while paused and on the results, and `dev/test_steps.gd`, which checks on every screen the two lists that `window.__probe()` reports to the simulated players of `mpstudio playtest . --play`: `next`, the steps that help, and `shown`, the steps the screen asks for), export the Web preset, then put `shell/index.html` and `shell/boot.js` in place of the engine's page (that page has an inline script, which the package policy blocks), copy `public/` (cover, licence texts) and write the engine's licence text. `dist/` is about 50 MB, almost all of it the engine's `.wasm`; it is never committed.

## Sound

All sounds are mono 16-bit PCM at 48 kHz and imported as PCM (`compress/mode=0` in each `.wav.import`). The rate is what failed this game: written at half the rate, the files passed the per-file measurement and failed the session measurement (content above the 16 kHz game-sound ceiling), and the same sounds at 48 kHz passed. One sound (`brink`) also had Godot's default lossy import; that alone did not fail the session measurement here (it passed in five runs with it, with less margin), but it adds content above the ceiling in an isolated capture and failed a sibling game, so it is PCM like the rest. `mpstudio check . --session-audio` (which `mpstudio export` runs) measures what the running game plays and is the real test; `tools/measure_audio.mjs` is the quick per-file test and also refuses a wrong rate or import.

A hard stop of the music or an effect is a click too: on the host's pause the game ramps them down over 0.25 s before stopping them, and the music ramps back up on resume; without that the session measurement of the fixed key session read between -55 and -59 dB against the -60 dB limit, depending on where in the music the pause fell.

Godot's web runtime copies a sound's whole buffer each time it starts (the music on every loop); on phones that garbage grew the page steadily while the game played. `mpstudio build` removes the copy from the exported runtime, so every start plays the one decoded buffer.

## Drawing cost on phones

On a phone the main thread spent much of each frame waiting on WebGL (about a third of it in `getParameter`, called when the engine hands the frame over and waits for the GPU side), so the game sends as little drawing work a frame as it can. What moves every frame is drawn with shapes that batch and build no buffers (`disc.gd`: one shared disc texture, nine-patches of one rounded-rectangle texture, filled triangles and quads); a cracking slab's warning marks are drawn by the slab's shader; the menus' frames are panels that never change, the focus pulse being a white frame that fades in and out; pictures, labels, tags and the hint bar are drawn again only when they change. Measured in headless Chrome, a two-player normal round went from about 6,550 WebGL calls and 70 new vertex arrays a frame to about 3,050 and almost none, and the difficulty select from about 8,950 calls to about 2,000.

On a Galaxy A35 (Android, the game played by a script): the game before this work, built with this Studio, ran at about 48.7 frames a second with 18.5 ms of work a frame (10 minutes); this version runs at 59.8 with 9.5 ms (30 minutes). That gain is the game's; 60 is the screen's ceiling, so the time a frame shows it better than the frame rate. Memory stays flat in both, and that is mainly the build's: `mpstudio build` makes Godot's web runtime reuse the numbers of deleted WebGL objects, which it otherwise counts up from one number that never goes back, with tables behind them that grow while the game runs. Built without that change, the game before this work grew about 9 MiB a minute; with it, between -0.3 and +1.5 MiB a minute (10 minutes); this version, -0.1 MiB a minute over 30 minutes.

With nobody on the mat the game can show itself (`"attract"` in `game.json`; add `?attract=1` to the preview's address): one player hops through one round of the 6x6 board after another, without title, menus or results.

## What is where

| Path | What |
|---|---|
| `game.json` | the project file and the Godot build settings |
| `project/` | the Godot project: `scripts/` (rules in `config.gd`, `rules.gd`, `director.gd`, `session.gd`; the menu module `menu.gd`; every on-screen word in `text.gd`; views in `game.gd`, `tile.gd`, `hopper.gd`, `gem.gd`, `pad_glyph.gd`, `heart.gd`, `hint_bar.gd`, with the shared shapes in `disc.gd`; the `MP` autoload `motionpad.gd`), `shaders/`, `audio/`, `fonts/`, `dev/` (tests, `run_tests.gd` and font tools, kept out of the export) |
| `shell/` | the page and boot script that start the engine, with the loading screen |
| `public/` | cover and `licenses/` (copied into `dist/`) |
| `tools/` | `make_audio.py`, `measure_audio.mjs` (the core's sound rule on the `.wav` files, which sit inside the `.pck` where `check` cannot read them, plus the rate and import checks), `export-test.mjs` (the whole export pipeline on a copy with a throwaway key), `make_font.py`, `shots.mjs` (plays a round by keyboard and saves screenshots: `--level`, `--players`, `--policy`, `--pointer`, `--fps`, `--lang`, `--relang`) |
| `DESIGN-CHOICES.md` | which techniques it uses, and which it does not |

The sounds (`project/audio/*.wav`, 2.5 MB) and the six font files (`project/fonts/*.ttf`, about 230 KB) are committed; `tools/make_audio.py` and `tools/make_font.py` make them again. The fonts' baked `.res` files (about 10.2 MB) are made by the build and are not committed; `project.godot` has them saved with zstd at level 19, which unpacks to the same bytes as the default level and is about 1.4 MB smaller, and each texture is only as tall as its glyphs need. The fonts are Noto Sans TC, SC and JP (SIL Open Font License 1.1, text in `public/licenses/`): Traditional Chinese and English use the TC subset; Simplified Chinese and Japanese each put a subset of their own in front of it, holding the characters it lacks and those their font draws differently, so each language's characters look the way its readers expect; the fonts of a language that is not on screen are not loaded, except that after a change of language the previous language's fonts stay loaded until the game closes.
