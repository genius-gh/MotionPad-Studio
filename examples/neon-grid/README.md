# Neon Grid (霓虹九宮格)

A one-player rhythm game on the nine cells of the mat. A ring closes on a cell; step on that cell when the ring is smallest. The song runs about a minute in three sections that speed up; two cells that light together are stepped on together. The centre cell, the rest square, is home: step out from it, step back to it, never aim at it.

Tags in `game.json`: `rhythm`, `step` (the list is `mpstudio tags`).

In-game text is in Traditional Chinese, Simplified Chinese, English and Japanese (`src/strings.js`): the game shows the host's language (`MotionPad.language`, and it follows a change), else the first of the browser's languages it has, else English. Built with three.js, bundled by Studio's core (esbuild), with sound that `tools/synth.mjs` makes offline.

## Try it on Plaza

[Try it on Plaza](https://motionpad-plaza.genius-gh.com/games/u3seyx2bmlorwgrglyj7obngev): the game's page on MotionPad Plaza, where it runs in the browser and the keyboard stands in for the mat. To play it on the mat with your feet, use MotionPad Play, the app that plays Plaza's games on a phone ([Google Play](https://play.google.com/store/apps/details?id=com.geniusholdings.motionpad.play), [App Store](https://apps.apple.com/app/id6847628737)).

## Example prompts, rewritten for this README

A game like this can start from one sentence to your agent and grow one request at a time. These are examples of what you could say at each stage, rewritten for this README to match the finished game; they are not a record of what was said while it was made.

| Stage | You could say |
|---|---|
| Start | "Make a one-player rhythm game with three.js: a ring closes on one of the eight outer cells, and the player steps on that cell when the ring is smallest. The centre cell is home and is never a target. About a minute of music in three sections that each get faster." |
| Add a feature | "Add a results screen with a rank from S to D, how many more Perfects would reach the next rank, and whether the Good steps came early or late." |
| Fix a problem | "Steps that land on the beat are judged late. Judge each step by the time it was made, not the time the event arrived, and schedule the sounds on the audio clock." |
| Polish | "Before the song starts, show a short how-to where a foot steps the moves on the board, and give every hit a burst on its cell. Keep the board still so the cells stay readable, and calm the effects when the phone is set to reduce motion." |
| Reach more players | "Put every text in Traditional Chinese, Simplified Chinese, English and Japanese, follow the app's language, and let the menus take a tap as well as a step." |

## Play it

```sh
npm install                      # three.js, once
node ../../src/cli/mpstudio.mjs preview .    # or `mpstudio preview .` after `npm link` in the Studio folder
```

Open the printed address. Keys Q W E / A S D / Z X C are cells 1 to 9 (S, the centre, does nothing in play). Step on any cell to start; on the results screen step on any other cell to play again, or hold the front-left cell (Q) for two seconds to leave. The menus also take a touch or a click: anywhere on the title and the how-to, the two buttons on the results. Play itself takes steps only.

With nobody on the mat the game can show itself (`"attract"` in `game.json`; add `?attract=1` to the preview's address): once everything is loaded it plays the last bars of the second section and the whole third one, and begins again without a title, a how-to or results.

## Build, check, export

```sh
mpstudio build .      # src/ and public/ into dist/ (three.js is bundled into one main.js)
mpstudio check .      # must say PASS
mpstudio export .     # signs a .mpsg with your author key (a page opens if the key has a passphrase)
```

`npm test` runs the rule tests (`test/logic.test.mjs`: chart, judging, scoring, ranks, the exit hold, the steps the probe reports; `test/strings.test.mjs`: every text in all four languages, which results line says what, how a language tag is picked). `npm run synth` re-makes the sounds in `public/assets/`; the track needs `afconvert` (macOS) or `ffmpeg` for the AAC encode, and every file is measured with the core's game-sound rule while it is made. `node tools/shots.mjs <dir> [width height] [--lang <tag>] [--reduced-motion]` plays the game with a bot and saves screenshots of each screen (build first). `node tools/flicker.mjs [--reduced-motion]` plays the song with a bot and prints the worst second of flashes for regions of several sizes. `node tools/cover.mjs` makes `public/cover.webp` from the game's own stage (`tools/cover-scene.js`); `--review <dir>` adds a 112 px thumbnail and the cover as the app's featured cards show it.

## What is where

| Path | What |
|---|---|
| `game.json` | the project file: id, size, languages, asset groups, the esbuild entry |
| `listing.json` | the listing texts in the four languages, packed with the game for a publishing service's form |
| `src/logic.js` | tempo map, chart, judging, scoring (pure; shared by the game, the synth and the tests) |
| `src/strings.js` | every text the player reads, in four languages, how the language is chosen, and the wording of the results lines |
| `src/main.js` | flow, clock, input (steps, and touches in the menus), pause and resume |
| `src/steps.js` | the steps that would help now and the steps the screen asks for now, which `window.__probe()` reports for simulated players (`mpstudio playtest . --play`) |
| `src/scene.js`, `src/audio.js` | the three.js stage; sound on the Web Audio clock |
| `public/` | page, styles, `assets/` (sounds), cover, `licenses/` |
| `tools/` | `synth.mjs`, `shots.mjs`, `flicker.mjs`, `cover.mjs` and `cover-scene.js` |
| `DESIGN-CHOICES.md` | which techniques it uses, and which it does not |

The sounds and the cover are committed so a clean clone builds. `tools/synth.mjs` makes the sounds again (the sound effects and the title loop come out byte for byte; the AAC encoder's output for `track.m4a` is not identical between runs, so the committed file is the one that was encoded once). `tools/cover.mjs` makes the cover again: the scene is seeded, but the title is set in the computer's own fonts and the browser's WebP encoder decides the bytes.
