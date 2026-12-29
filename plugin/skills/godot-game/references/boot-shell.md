# The page, the boot script, and the export script

The Godot kit (`mpstudio create --kit godot`) already contains these files and `mpstudio build` does the job of the export script below; this file explains them, and is what to follow if you must assemble the output by hand.

The engine's default page starts the game from an inline script, which the package's policy blocks. Replace it with a page that loads `index.js` and a `boot.js` of your own. Three files do the job. All three were exercised end to end: exported with Godot 4.7.2, loaded in preview, and accepted by `check`.

## `shell/index.html`

```html
<!-- shell/index.html -->
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, user-scalable=no, viewport-fit=cover">
<title>Mat Game</title>
<style>
  html, body { margin: 0; height: 100%; background: #000; overflow: hidden; touch-action: none; user-select: none; -webkit-user-select: none; }
  canvas { display: block; outline: none; }
  #loading { position: fixed; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; color: #fff; font: 600 4vh sans-serif; }
  #bar { width: 50vw; height: 1.5vh; margin-top: 3vh; border-radius: 1vh; background: #222; overflow: hidden; }
  #fill { width: 0; height: 100%; background: #4cc9f0; }
</style>
</head>
<body>
<canvas id="canvas"></canvas>
<div id="loading"><div id="note">Loading</div><div id="bar"><div id="fill"></div></div></div>
<script src="index.js"></script>
<script src="boot.js"></script>
</body>
</html>
```

## `shell/boot.js`

It caps the device pixel ratio, defines `window.__probe`, shows a loading bar, and starts the engine. `CONFIG` is filled by the export script. The game calls `MotionPad.ready()` itself (`motionpad-autoload.md`).

```js
// shell/boot.js
// Starts the Godot engine without inline script, because the host's policy allows none.
// The export step puts the configuration Godot generated where CONFIG is assigned.
(function () {
  'use strict'
  var CONFIG = /*GODOT_CONFIG*/null
  var loading = document.getElementById('loading')
  var note = document.getElementById('note')
  var fill = document.getElementById('fill')

  // Godot sizes its canvas from devicePixelRatio. On a screen read from a few metres a finer
  // canvas only costs GPU time, so cap the ratio before the engine starts.
  var original = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio') || Object.getOwnPropertyDescriptor(Window.prototype, 'devicePixelRatio')
  if (original && original.get && original.configurable !== false) {
    Object.defineProperty(window, 'devicePixelRatio', {
      configurable: true,
      get: function () {
        var real = original.get.call(window) || 1
        return Math.max(1, Math.min(real, 2, 1080 / Math.max(1, window.innerHeight)))
      },
    })
  }

  // GDScript writes the values window.__probe() reports (see MP.publish).
  var state = { state: 'loading', score: 0 }
  Object.defineProperty(window, '__gameState', { value: state })
  Object.defineProperty(window, '__probe', {
    value: function () { return { state: state.state, score: state.score } },
  })

  // The game calls MotionPad.ready() itself once its first screen is drawn; hide the loading
  // cover when the first state other than "loading" arrives.
  var shown = 'loading'
  Object.defineProperty(state, 'state', {
    enumerable: true,
    get: function () { return shown },
    set: function (value) {
      shown = value
      if (value !== 'loading' && loading) { loading.remove(); loading = null }
    },
  })

  function fail(error) {
    note.textContent = 'The game could not start'
    console.error(error)
  }

  if (typeof Engine !== 'function') return fail(new Error('index.js did not load'))
  // The export is single-threaded: no cross-origin isolation is needed or available.
  var missing = Engine.getMissingFeatures({ threads: false })
  if (missing.length) return fail(new Error('missing browser features: ' + missing.join(', ')))
  var engine = new Engine(CONFIG)
  engine.startGame({
    onProgress: function (current, total) {
      if (total > 0) fill.style.width = Math.round(100 * current / total) + '%'
    },
  }).then(null, fail)
})()
```

## `tools/export-web.mjs`

```js
// tools/export-web.mjs
// tools/export-web.mjs: export the Godot project and assemble dist/ with the custom page.
// Usage: node tools/export-web.mjs   (godot 4.7 with web export templates must be on PATH)
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const project = join(root, 'project')
const dist = join(root, 'dist')
const KEEP = new Set(['index.js', 'index.wasm', 'index.pck', 'index.audio.worklet.js', 'index.audio.position.worklet.js'])

const godot = (...args) => execFileSync('godot', ['--headless', '--path', project, ...args], { stdio: 'inherit' })

rmSync(dist, { recursive: true, force: true })
mkdirSync(dist, { recursive: true })
godot('--import')
godot('--export-release', 'Web', join(dist, 'index.html'))

const exported = readFileSync(join(dist, 'index.html'), 'utf8')
const match = exported.match(/const GODOT_CONFIG = (\{.*?\});/s)
if (!match) throw new Error('GODOT_CONFIG not found in the exported page')

for (const name of readdirSync(dist)) if (!KEEP.has(name)) rmSync(join(dist, name), { force: true, recursive: true })
copyFileSync(join(root, 'shell', 'index.html'), join(dist, 'index.html'))
const boot = readFileSync(join(root, 'shell', 'boot.js'), 'utf8')
writeFileSync(join(dist, 'boot.js'), boot.replace('/*GODOT_CONFIG*/null', () => match[1]))
console.log(readdirSync(dist).join('\n'))
```

Run `node tools/export-web.mjs`. It exports, reads the `GODOT_CONFIG` Godot generated, writes it into `dist/boot.js`, copies your page over the engine's, and deletes files that are not needed. `playtest` and `check` then work on `dist/`.

## Notes

- The kit's `boot.js` also reports the captain and `next`, the steps that would help (`mpstudio skill playtest-and-check simulated-players.md`).
- If the engine fails to start, the loading text changes and the error goes to the console, which `check` reports as a failure.
- Keep styles in the page `<style>` or set them from `boot.js`; inline style is allowed, inline script is not.
- `Engine.getMissingFeatures({ threads: false })` lists what the browser lacks; on a phone with a very old web view it names the missing piece.
- A longer loading screen (phases for download, compile, start) is worth adding once the game is bigger: the compile step has no progress signal, so ease the bar toward its end.
- A title or loading cover from the page itself shows before any game code runs; do not put the game's logo only inside the engine.
