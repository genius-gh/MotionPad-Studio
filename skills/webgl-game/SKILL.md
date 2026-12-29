---
name: webgl-game
description: Build a floor-mat game with plain canvas, WebGL 2, or three.js inside Studio's package rules (no eval, no inline script, same-origin only). Load when scaffolding or changing a WebGL or canvas game, wiring window.MotionPad, or fixing a security-policy failure.
---

# Building with WebGL, canvas, or three.js

Where to go instead: a game the person already has: `mpstudio skill adapt-game`; no concept or layout yet: `mpstudio skill mat-game-design`; `check` or `playtest` fails: `mpstudio skill playtest-and-check`; a sound is refused: `mpstudio skill game-audio`; Godot instead: `mpstudio skill godot-game`. Lost, or starting a game: `mpstudio skill motionpad-game`.

Use `mat-game-design` and `technique-picker` first. This skill is the how: project layout, the rules the package imposes, the main loop, and wiring `window.MotionPad`.

## Project layout

`create` scaffolds a starter: `--kit webgl-2d` (the default; canvas and WebGL 2) or `--kit webgl-3d` (three.js; also has `package.json`, `src/rules.js` with a test, `src/scene.js`, `src/sound.js`, `tools/synth.mjs`, `public/assets/` and runs `npm install`). Both pass `check` as soon as `game.json` has a Genre tag (`mpstudio tags --group kind`): change the game, keep the wiring. The 2D layout:

```
game.json          id, title, version, entry, players, orientation, logicalSize, dist, build, pad, assets, cover, tags, languages
src/main.js        the game's entry; bundled into dist/
public/index.html  copied to dist/ as is
dist/              build output; never edit
```

`build` bundles every file in `build.entries` (ES modules, packages from `node_modules` resolved) and copies `build.static` unchanged. Output is several files, not one. `status` prints the resolved configuration. The 2D scaffold has no `package.json`; when you add a dependency or tests there, create one first (`npm init -y`, then set `"type": "module"`); the 3D kit has one already. Keep rules in a module with no DOM so tests can run them (`mpstudio skill technique-picker scripted-events.md`).

Text: declare the languages the game's text is in as `languages` in `game.json` (BCP 47 tags, for example `["en"]` or `["zh-Hant", "en"]`). One language is fine; English is recommended so more players can read it, and `check` only warns. Following the app's language, and where to load and save progress: `references/wiring-motionpad.md`.

## The package rules (they fail `check`, not just warn)

- No `eval`, no `new Function`, no string timers, no inline `<script>`. Scripts come from files in the package. Styles may be inline.
- Same origin only: relative paths and `MotionPad.assets.url(path)`. No CDN, no analytics, no fonts from the web, no WebSocket, no `fetch` to another host.
- Images: files or `blob:`; `data:` images are blocked. Do not inline images with a bundler's data-URL loader.
- Workers: module or classic worker files from the package; no `blob:` workers.
- No popups, downloads, file pickers, Service Workers, permission requests (camera, location, device features). No navigation away.
- Lowercase file names with letters, digits, `-`, `_`, `.`, `/`. Allowed extensions: html, js, css, json, wasm, pck, png, jpg, webp, svg, m4a, mp3, wav, woff2, txt.
- Details and library notes: `references/csp-and-bundling.md`.

## Minimal wiring

```js
// src/main.js
import { createRules } from './rules.js'   // pure module: feed(e), tick(t), state()

const canvas = document.getElementById('stage')
const MP = window.MotionPad           // exists before the first script runs; never load your own copy

const rules = createRules()           // effectsFor(e) and draw(canvas, state) are the game's own
let paused = false
let clock = 0
let last = null

MP.on('down', e => { effectsFor(e); rules.feed(e) })   // react first, judge after
MP.on('up', e => rules.feed(e))
MP.on('pause', () => { paused = true })
MP.on('resume', () => { paused = false; last = null })

function frame(now) {
  if (last !== null && !paused) { clock += now - last; rules.tick(clock) }
  last = now
  draw(canvas, rules.state())
  requestAnimationFrame(frame)
}

window.__probe = () => ({ state: rules.state().mode, score: rules.state().score })
requestAnimationFrame(now => { frame(now); MP.ready() })
```

Notes:

- `MP.ready()` once, after the first screen is drawn. Without it `check` fails after ten seconds.
- `window.__probe()` returns `{ state, score }`; `check` and `playtest` read it before and after the scripted steps to see that the game reacts. With `next` and `shown` in it simulated players can play the game: `mpstudio skill playtest-and-check simulated-players.md`. With `next` the game can also show itself with nobody on the mat, as both kits do: `mpstudio skill motionpad-game attract.md`.
- Judge steps with `e.t` (on the `MP.now()` clock), not the frame time.
- Events, layouts, language and saving: `references/wiring-motionpad.md`.

## Screen size and orientation

- `game.json` holds `logicalSize` (for example 1920 by 1080) and `orientation`. Draw in logical coordinates, scale the canvas to fit with bars, and cap the pixel ratio at 2.
- Read the screen from two to four metres: `mpstudio skill technique-picker techniques/legibility-safe-area.md`.
- Recipe and scaling code: `references/two-d-loop.md`.

## three.js

- Start from `--kit webgl-3d` (three.js is in its `package.json`); otherwise `npm install three` in the project. Import what you use from `'three'`; the bundler tree-shakes. Use one `WebGLRenderer`, cap pixel ratio, avoid shadows and post-processing by default, warm up materials before `ready()`.
- See `references/three-notes.md`.

## Assets and sound

- Groups of files are declared in `game.json` under `assets.groups` and loaded with `await MP.assets.load('stage', p => drawProgress(p))`. Sizes, formats, and fonts: `references/assets.md`.
- Sound formats and the high-frequency rule: `game-audio`. Never rely on `AudioContext` oscillators for the final game; `check` measures the whole session and fails if the sound contains high-frequency content.

## Build loop

1. Edit. 2. `build`. 3. `preview` (open the printed address; keys Q W E / A S D / Z X C are cells 1 to 9; for several layouts `preview` prints one address per layout with `?layout=<id>&players=<n>`). 4. Look at it. 5. `playtest` and read the screenshots. 6. `check` until PASS.

In a one-shot or headless run (such as `claude -p` or `codex exec`), do not leave a preview running: stop it before you finish with `mpstudio preview <dir> --stop` (MCP: the `preview` tool with `action: "stop"`). A preview left running keeps the run from ending. `playtest` and `check` need no preview.

## Common failures

| Symptom | Cause |
|---|---|
| CSP violation naming `script-src` or `eval` | a library or your code uses `eval` or `new Function`; swap the library or its no-eval build |
| `img-src` violation | a `data:` image; use a file |
| request outside the game's origin | an absolute URL, a CDN link, or a font from the web |
| `MotionPad.ready()` was not called | call it after the first draw, and make sure the script ran |
| many `URL` warnings from a bundled library | three.js and similar libraries contain links in comments and strings; they are warnings, not errors |
| black canvas on a phone, works on the computer | the phone does not support a feature you used (try WebGL 2 with a canvas 2D fallback, as the starter does) |

## Not in this skill

- game design and layouts: `mpstudio skill mat-game-design`
- which techniques to add: `mpstudio skill technique-picker`
- reading `check` findings: `mpstudio skill playtest-and-check`
- making sound files: `mpstudio skill game-audio`
- exporting: `mpstudio skill export-game`
