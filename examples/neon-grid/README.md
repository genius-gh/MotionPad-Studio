# Neon Grid (霓虹九宮格)

A one-player rhythm game on the nine cells of the mat. A ring closes on a cell; step on that cell when the ring is smallest. The song runs about a minute in three sections that speed up; two cells that light together are stepped on together. The centre cell is home: step out from it, step back to it, never aim at it.

Tags in `game.json`: `rhythm`, `step` (the list is `mpstudio tags`).

In-game text is Traditional Chinese (zh-TW). Built with three.js, bundled by Studio's core (esbuild), with sound that `tools/synth.mjs` makes offline.

## Play it

```sh
npm install                      # three.js, once
node ../../src/cli/mpstudio.mjs preview .    # or `mpstudio preview .` after `npm link` in the Studio folder
```

Open the printed address. Keys Q W E / A S D / Z X C are cells 1 to 9 (S, the centre, does nothing in play). Step on any cell to start; hold the top-left cell for two seconds on the results screen to leave.

## Build, check, export

```sh
mpstudio build .      # src/ and public/ into dist/ (three.js is bundled into one main.js)
mpstudio check .      # must say PASS
mpstudio export .     # signs a .mpsg with your author key (a page opens if the key has a passphrase)
```

`npm test` runs the rule tests (`test/logic.test.mjs`: chart, judging, scoring, ranks, the exit hold). `npm run synth` re-makes the sounds in `public/assets/`; the track needs `afconvert` (macOS) or `ffmpeg` for the AAC encode, and every file is measured with the core's game-sound rule while it is made. `node tools/shots.mjs <dir>` plays the game with a bot and saves screenshots of each screen (build first).

## What is where

| Path | What |
|---|---|
| `game.json` | the project file: id, size, asset groups, the esbuild entry |
| `src/logic.js` | tempo map, chart, judging, scoring (pure; shared by the game, the synth and the tests) |
| `src/main.js` | flow, clock, input, pause and resume |
| `src/scene.js`, `src/audio.js` | the three.js stage; sound on the Web Audio clock |
| `public/` | page, styles, `assets/` (sounds), cover, `licenses/` |
| `tools/` | `synth.mjs`, `shots.mjs` |
| `DESIGN-CHOICES.md` | which techniques it uses, and which it does not |

The sounds and the cover are committed so a clean clone builds; `tools/synth.mjs` makes them again (the sound effects and the title loop come out byte for byte; the AAC encoder's output for `track.m4a` is not identical between runs, so the committed file is the one that was encoded once).
