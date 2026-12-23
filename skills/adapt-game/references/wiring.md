# Wiring a game that already runs

The aim is a thin layer: one new file turns steps into the input the game already reads, and the game's own rules stay where they are.

## The project around it

Make a new folder and copy the game into a subfolder of it. `game.json` sits beside that subfolder, never inside it:

```
moved-game/
  game.json
  web/            the game's files, index.html at the top
```

```json
{
  "id": "moved-game",
  "title": "Moved Game",
  "version": "0.1.0",
  "entry": "index.html",
  "dist": "web",
  "tags": ["arcade"],
  "languages": ["en"],
  "players": [1],
  "pad": { "layouts": ["full"], "players": { "min": 1, "max": 1 } }
}
```

- **No `build` field**: the folder in `dist` is used as it is, and Studio never empties it. This is right for plain files, and for a game with its own build: point `dist` at that build's output and run it yourself before `check`.
- `mpstudio init .` adds the rules that bring the next session back to the skills.
- `tags` needs one Genre (`mpstudio tags --group kind`).

## Clearing what the package refuses

| Found | Smallest change |
|---|---|
| a script inside the page | move it unchanged into a file and load it with `<script src="main.js"></script>`. Leave it a plain script: as a module its functions are no longer global, and code that relied on that breaks |
| `onclick="start()"` | `element.addEventListener('click', start)` in a file |
| a web font or a library from a CDN | ask for the file or take it from the package it comes from, put it in the folder, note its licence |
| `/assets/Hero.PNG` | `assets/hero.png`: relative, lower case, and the file renamed to match |
| `confirm()`, `alert()` | a line in the game's own screen, or nothing |

Fix the first error, run `check` again, and expect new ones: code that was blocked now runs.

## The layer

`window.MotionPad` is there before the game's first line; never load a copy of it.

```js
// mat.js, loaded before the game's own script when that script starts its loop at once.
// `keys`, `state`, `startGame` and `ACTION` stand for whatever this game already has.
const ACTION = { 4: 'KeyA', 6: 'KeyD' }
const HOLD_TO_LEAVE = 2000
let leaveFrom = null
let endedAt = -Infinity

MotionPad.on('down', (e) => {
  if (e.cell === 5) return                                  // no sensor there
  if (state === 'play') { if (ACTION[e.cell]) keys[ACTION[e.cell]] = true; return }
  if (e.cell === 8) { leaveFrom = e.t; return }
  if (e.t - endedAt > 1500) { MotionPad.setRoute('game'); startGame() }  // not the step that ended the round
})
MotionPad.on('up', (e) => {
  if (ACTION[e.cell]) keys[ACTION[e.cell]] = false
  if (e.cell === 8) leaveFrom = null
})
MotionPad.on('pause', () => { /* stop the clock and the music */ })
MotionPad.on('resume', () => { /* go on from where it stopped */ })

// Call once per frame.
function matFrame() {
  if (leaveFrom === null) return
  const part = Math.min(1, (MotionPad.now() - leaveFrom) / HOLD_TO_LEAVE)
  drawLeaveBar(part)
  if (part === 1) { leaveFrom = null; MotionPad.exit() }
}

window.__probe = () => ({ state, score })                   // plain values the tools can compare; `next` and `shown`: mpstudio skill playtest-and-check simulated-players.md
MotionPad.setRoute('menu')
requestAnimationFrame(() => MotionPad.ready())
```

- When a round ends, set `endedAt = MotionPad.now()` and `MotionPad.setRoute('menu')`. An app passes touches in menus only, so a start button may stay as a second way.
- **Where a player stands** replaces a cursor or walking: give each tile a place in the game, let the character go there by itself, and act when it arrives. Show at once that the step counted, or the way there feels like lag.
- **Take the old listeners out** once their action has moved. In the preview the keys for tiles are letters, so an old W A S D handler hears the same press and both act.
- A game that waits for a click before it plays sound: start the sound on the first `down`.
- `localStorage` works. Other ways to save: `mpstudio skill motionpad-game saving.md`.

## The page

The game view has the whole screen, from 4:3 to 20:9. For one fixed-size canvas this is enough; anything beside the canvas moves over it, where it hides nothing the player needs:

```css
html, body { margin: 0; height: 100%; overflow: hidden; }
canvas { display: block; width: 100vw; height: 100vh; object-fit: contain; }
```

## Proving it

- One shots file that goes from the title through a round to the end and into the next (`mpstudio skill playtest-and-check`). Run it after every change.
- `playtest` without `--shots` also runs the game as an app does, with no key and no touch. `W_HOST_NO_PROGRESS` or `W_HOST_WAITS_FOR_TAP` there means some input was never moved.
