# Wiring `window.MotionPad`

The runtime is injected before your first script. Never ship your own copy and never assume how it loads.

## Members

| Member | Meaning |
|---|---|
| `MotionPad.on(type, fn)`, `off(type, fn)` | types: `down`, `up`, `status`, `pause`, `resume` |
| `MotionPad.isHeld(cell)` | is physical cell 1 to 9 held now |
| `MotionPad.isHeld(name, player)` | is that player's position held (default player 0) |
| `MotionPad.now()` | milliseconds on the clock all event times use |
| `MotionPad.ready()` | the first screen is up |
| `MotionPad.exit()` | ask the host to leave the game |
| `MotionPad.setRoute("game" or "menu")` | tells the runtime to merge foot chatter in menus |
| `MotionPad.layout`, `MotionPad.players` | layout id, and seats with their physical cells and the mat group they stand on |
| `MotionPad.source` | `mat`, `demo`, or `keyboard` |
| `MotionPad.assets.url(path)`, `load(group, onProgress)`, `release(group)` | package paths and grouped preloading |
| `MotionPad.apiVersion` | integer; use feature detection, not version strings |

## Events

```js
// down: { type, player, key, cell, strength, t, seq }
// up:   { type, player, key, cell, t, seq }
MotionPad.on('down', e => {
  if (e.player === null) return          // a shared or empty-seat cell
  game.step(e.player, e.key, e.t)
})
```

- `player` is the seat (0-based) or `null`; `key` is the position name inside that seat's group or `null`; `cell` is physical.
- A `down` for a held cell is dropped; so is an `up` for a free one. Events arrive in order.
- Before `pause` you receive an `up` for every held cell. After `resume`, ask `isHeld` for the truth.
- The preview and the headless playtest send the same shapes; the keyboard sends `strength` 1.

## Layout-aware code

```js
const seats = MotionPad.players            // [{ player: 0, group: 0, cells: [...] }, ...]; draw seat number, colour and shape by group
const solo = MotionPad.layout === 'full'   // one player on the whole mat
```

Write rules against position names (`left`, `right`, `front`, `back`, `step`) so one game serves several layouts. Declare supported layouts in `game.json` `pad` (`mpstudio skill mat-game-design layouts.md`).

## Hints by input source

```js
const KEYS = ' QWEASDZXC'                          // the preview's key for cells 1 to 9
const keyboard = MotionPad.source === 'keyboard'   // the preview, no host; 'mat' or 'demo' inside an app
label.textContent = keyboard ? `${word} (${KEYS[cell]})` : word   // next to the tile glyph, in both cases
```

Show tiles in every case and add a key only for `keyboard`; never arrow keys or WASD. Fullscreen, pointer lock, `window.open` and dialogs do nothing in an app (`mat-game-design`, "Control hints by input source").

## status

`status` carries a `state`: `needsPermission`, `noPermission`, `off`, `listening`, `muted`. Show a calm hint; never block on it, because on a computer with the keyboard it may stay `off`.

## Pause and exit

See `mpstudio skill mat-game-design pause-and-exit.md`.
