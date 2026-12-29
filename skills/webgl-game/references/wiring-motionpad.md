# Wiring `window.MotionPad`

The runtime is injected before your first script. Never ship your own copy and never assume how it loads.

## Members

| Member | Meaning |
|---|---|
| `MotionPad.on(type, fn)`, `off(type, fn)` | types: `down`, `up`, `status`, `pause`, `resume`, `languagechange`, `captainchange` |
| `MotionPad.isHeld(cell)` | is physical cell 1 to 9 held now |
| `MotionPad.isHeld(name, player)` | is that player's position held (default player 0) |
| `MotionPad.now()` | milliseconds on the clock all event times use |
| `MotionPad.ready()` | the first screen is up |
| `MotionPad.exit()` | ask the host to leave the game |
| `MotionPad.setRoute("game" or "menu")` | tells the runtime to merge foot chatter in menus |
| `MotionPad.layout`, `MotionPad.players` | layout id, and seats with their physical cells and the mat group they stand on |
| `MotionPad.source` | `mat`, `demo`, or `keyboard` |
| `MotionPad.assets.url(path)`, `load(group, onProgress)`, `release(group)` | package paths and grouped preloading |
| `MotionPad.language` | the app's display language as a BCP 47 tag, or `null` ("Language" below) |
| `MotionPad.captain` | the captain the app names, a player index (0 is one) or `null`; apps already out lack it ("The captain" below) |
| `MotionPad.storage` | saved data ("Saving" below) |
| `MotionPad.attract` | `true` while the game shows itself with nobody on the mat; apps already out lack it, so ask `MotionPad.attract === true` (`mpstudio skill motionpad-game attract.md`) |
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

## The captain

```js
// The member is looked for first: an older app has none, and its runtime throws on an event it does not know.
if ('captain' in MotionPad) {
  setCaptain(MotionPad.captain)               // a player index, or null: nobody is named
  MotionPad.on('captainchange', e => setCaptain(e.player))   // at once, also in a pause
}
```

The kits' `followHostCaptain(MotionPad, take)` is these lines. What a menu does with it, and with an app that names nobody: `mpstudio skill mat-game-design menus.md`.

## Language

A game with one language needs none of this. With several, keep every text in one table per language and choose the table once, for the game and its menu alike:

```js
import * as game from '../game.json'
import { pickLang } from './menu.js'          // the menu's words for a tag: English, Chinese (two scripts) or Japanese

const TEXT = {                                // one entry per language in game.json, under the tag written there
  en: { start: 'Start', paused: 'Paused' },
  'zh-Hant': { start: '開始', paused: '暫停中' },
  ko: { start: '시작', paused: '일시 정지' },
}
const declared = game.languages ?? ['en']     // the first is the fallback
const base = tag => tag.toLowerCase().split('-')[0]
const choose = tag => declared.find(l => l.toLowerCase() === tag.toLowerCase())
  ?? declared.find(l => base(l) === base(tag) && pickLang(l) === pickLang(tag))   // ko-KR finds ko, zh-TW finds zh-Hant and never zh-Hans
  ?? declared[0]
let lang = choose(MotionPad.language ?? navigator.language)
menu.setLang(pickLang(lang))                  // the menu takes pickLang's key, not the game's tag; the same in createMenu({ lang })

function setLanguage(tag) {
  const next = choose(tag)
  if (next === lang) return
  lang = next
  document.documentElement.lang = lang        // Chinese and Japanese draw some characters differently
  menu.setLang(pickLang(lang))                // or the hint bar speaks another language than the game
  redrawTexts()                               // the game's own: labels, and words baked into a canvas or a texture
}
// The app may send its language just after the first screen, and may change it while the game is paused.
// An older app has no `language`, and its runtime throws on an event it does not know.
if ('language' in MotionPad) MotionPad.on('languagechange', e => setLanguage(e.language))
```

The game speaks only the languages `game.json` declares: add one to `languages` when `TEXT` has it, never before. Any language will do. The menu module has words in four; for another, `pickLang` gives English, so write its entry in `WORDS` in `menu.js` and give the menu that key. Look at one screenshot per language: words get longer, and a font without the characters shows boxes.

## Saving

The code, its fallback and what to keep: `mpstudio skill motionpad-game saving.md`. Where to call it:

- `load()` once at the start. Do not wait for it: show the title with the defaults, and put the record in when it arrives.
- `save(record)` at the end of a round or a part, when a setting changes, and on `pause`, because a closed app may not come back. Not on every step.

## status

`status` carries a `state`: `needsPermission`, `noPermission`, `off`, `listening`, `muted`. Show a calm hint; never block on it, because on a computer with the keyboard it may stay `off`.

## Pause and exit

See `mpstudio skill mat-game-design pause-and-exit.md`.
