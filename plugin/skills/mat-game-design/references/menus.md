# Menus and the captain

For a game that has menus. Two rules always hold: a menu can also be touched (rule 6), and nobody leaves the game by a stray step (rule 7). The rest are defaults for several players at one mat; change them when the game has a better way, and keep the screen saying who can do what. The kits ship a menu module that does the bookkeeping (`kits/webgl/*/src/menu.js`, `kits/godot/starter/project/scripts/menu.gd`); the rules below are what the module implements and what a game built another way must still do.

**Untested starting points.** Every number on this page (100 ms chord window, 2 s hold, 10 s wait, 1.5 s ignore after a captain or page change, 20 s idle, 4 s hint) is a starting point. Nobody has stepped on a real mat with them, and the whole flow has not been played by real people. Keep them as named options, note the ones you change, and tune by watching players.

## The rules

1. **The captain is the one the player app names; when it names nobody, the first seated player to step.** ("The captain the app names", below.) The captain follows the person, not the mat group. Seat numbers do not change: seat 3 who checked in first is "3, captain", not "1".
2. **Only the captain's steps operate a menu** (move, confirm, back). Steps by other seated players get a response only: their character waves, their seat badge hops. They never move the focus. A step on a cell nobody owns (`player: null`) does nothing.
3. **Feet never change the captain, and nothing changes it by itself.** A hand does: in the player app when it names the captain, otherwise with a tap on a seat badge in the game. A captain who goes quiet is not replaced; after 20 s without a step, if someone else steps, show a hint for 4 s that says where to change them: in the app, after a pause, when the app names the captain; else by hand. The module's `idleText` picks the right one.
4. **After a change**, show "Captain is now N" and ignore every step for 1.5 s, so the foot that was about to step does not act on the new captain's menu. A change in the middle of a round leads at once; the kits show it on the next menu, because they run the menu's clock only while a menu is up.
   **After a page change** steps do nothing for 1.5 s either (`pageIgnoreMs`; GDScript `page_ignore_ms`), or feet that are still moving at the end of a round step the results away unread. A touch counts at once. A game that already waits on its own screens turns this off: `timings: { pageIgnoreMs: 0 }` (GDScript: `{ "page_ignore_ms": 0.0 }`, the sixth argument of `MatMenu.new`).
5. **One seated player: no marker.** No crown, no "N is operating"; the hint bar keeps the how-to-step line. That player leads from the first step.
6. **Menus are never mat-only.** Every option can be touched by anyone: a touch selects and confirms. Only gameplay requires the mat.
7. **Leaving the game is destructive**: the captain holds the back cell for 2 s with a visible progress bar; letting go cancels. A tap on the same cell is a plain "back". Never end the session on a single step.
8. Call `MotionPad.setRoute("menu")` when a menu is shown and `setRoute("game")` when play starts (`pause-and-exit.md`).

## The captain the app names

Players choose the captain in the player app, before the game and while it is paused; the game follows it, or the crown on its screen and the one in the app would be on two people.

- `MotionPad.captain` is a **player index** (`players[captain].group` gives the number, colour and shape), or `null`: nobody is named, or one person plays. `captainchange` (`{ player }`) follows every change.
- Look for the member before you subscribe: `if ('captain' in MotionPad)`. Apps already out do not have it, and their runtime throws for an event it does not know. Never write `if (MotionPad.captain)`: player 0 can be the captain. Do not ask for it with `minRuntime` in `game.json` either: those apps would refuse the whole game, so `check` and `export` refuse such a value.
- Follow a change at once, whatever is on the screen: it mostly comes while the game is paused, and it can come in the middle of a round.
- While the app names a captain, a tap on a seat badge in the game does not change it. With `null` or no member, the game's own rule holds: the first to step leads, and a tap on a badge changes it.
- The kits do all of this. To try it, open a preview address for two or more players with `&captain=1` (the seat number); the keys 1 to 8 then change the captain and 0 names nobody. `check` does not name one, so try it yourself.

## How the captain steps: by how many cells their seat has

The rule looks at the captain's seat only, not at the layout's name, so custom layouts work.

| Cells in the captain's seat | Scheme | Previous / next | Confirm | Back |
|---|---|---|---|---|
| 4 or more | `dpad` | `left` / `right` (cells `4` / `6` in `full`) | `front` (cell `2`) | `back` (cell `8`); hold = leave |
| 3 | `three` | the first declared cell / the last | the middle one | none: put a "Back" option in the list |
| 2 | `pair` | the first / the second | both together: the second cell's `down` within 100 ms of the first | none |
| 1 | `tap` | none: **no foot selection** | the one cell confirms the current option only | none |

- A seat with four or more cells that lacks the names above uses its first four declared names as previous, next, confirm, back.
- A game may name which of the seat's position names play which role (`roles: { prev, next, confirm, back, leave }`). Use it when a layout's names say something else, for example a driver seat where the left and right cells already mean steering.
- **One cell.** A single foot cannot choose among options, so the menu does not try. It shows "Tap the screen to choose" and the cell only confirms whatever is highlighted (usually the start button). Choosing is by touch. Do not invent chords, counts or hold patterns for it.
- **Two cells.** A step on one cell moves the focus once the chord window has passed without the other cell, so a chord confirms the option that was focused before the first foot landed. Standing still never confirms. In a `--shots` script, a chord is `{ "cells": [{ "player": 0, "key": "left" }, { "player": 0, "key": "right" }] }`, and a single move needs a pause over 100 ms before the next step.
- Two or more options and a wrap-around: previous on the first option goes to the last.

## What the screen shows

- The focused option has a clear frame and, when the marker is shown (two or more seated players), a **crown and the captain's seat number** in the captain's player colour and shape. The number, colour and shape come from the **mat group** the player stands on (`MotionPad.players[i].group`, falling back to `player` on a host that sends none), not from the order people arrived in: a lone player on the second group is `player 0, group 1` and is drawn as seat 2. The number is always printed: colour alone never says who is who.
- A row of seat badges (number, crown on the captain's) when the marker is shown; a badge hops when that player steps; touching a badge makes that seat captain when the app names none.
- A **fixed hint bar at the bottom**, in the same place in every screen, written from the captain's scheme so it is always true. It shows which tile does what without a cell number (`SKILL.md`, "Telling a player which tile to step"). The module generates the entries (English, Traditional Chinese, Simplified Chinese and Japanese); do not hand-write them. `hintItems` gives one entry per part, `{ key, glyph, word, text }`: `glyph` is the captain's own tiles with the one to step lit (`tileGlyph`; for a custom layout's names it is null and the name is shown as a word, unless the game gives the module the seats its `pad-setup.json` lays out: then it is those tiles as laid out, turned, see `custom-tiles.md`), `word` follows the glyph, and `text` says the same in words alone. The kits draw each entry as its glyph then its word, and put `hint` (the entries' `text` joined) in the bar's `aria-label`. The words (English):

  | Scheme | `hint` (English) |
  |---|---|
  | `dpad` | left = previous · right = next · front = OK · back = back (hold 2 s = leave) |
  | `three` | top = previous · low = next · mid = OK |
  | `pair` | left = previous · right = next · both together = OK |
  | `tap` | Tap the screen to choose · your cell = OK |
  | no captain yet | The first player to step runs the menu |

  On the `full` layout the cells read as directions (cell 4 is "left", cell 2 "front", cell 7 "back-left"), never as numbers.

- The hold progress is shown as a bar (the module exposes it as 0 to 1).
- Seen from two to four metres: the hint bar and option labels follow `mpstudio skill technique-picker techniques/legibility-safe-area.md`; the starters use about 4 % of the screen height for the hint and 5 % for options.

## What the others see

| Who | Choose-one menu | "Everyone ready" page |
|---|---|---|
| Captain | operates it (scheme above) | steps to tick, and later starts for the group |
| Other seated players | their character waves; the focus never moves | step any of their own cells to tick |
| A cell nobody owns | nothing | nothing |
| Anyone with a hand | touches an option: select and confirm | touches start: starts with whoever ticked |

## "Everyone ready" pages (rules, tutorial, "are you ready")

"Which one" is the captain's call. "Shall we start" is everyone's: each seated player steps any cell of their own to tick. When every seated player has ticked, the page is done. If the group stalls, after 10 s the captain's *next* step starts with those who ticked, and the hint says so ("Captain: step again to start with those who are ready"). The page lists ticked players; do not start without the captain's step once someone is still unticked.

## When not to show the marker

- One seated player (rule 5).
- During play. There is no captain in gameplay: every player plays their own part.

## Checklist

- Every menu screen: who can operate it, with which tiles, is on screen in the hint bar, in the same place, shown without a cell number.
- Test with a seat of each size you declare (a custom layout with seats of 3, 3 and 2 cells needs the `three` and the `pair` path), and with one player.
- Steps from a non-captain seat never move the focus (the module's fuzz test does this; a hand-made menu needs its own).
- Every option can be touched.
- One cell per seat: the screen says to tap; no foot choice.
- Leaving needs a held cell, with a bar, or a touch.
- After a captain change nothing happens for 1.5 s, and after a page change no step does.
- A quiet captain keeps the lead.
- With `&captain=2` in the preview address the crown is on seat 2 from the start; another number key moves it at once, in a round too; without it the first to step leads.

## Using the kit module

The same interface in `kits/webgl/starter-3d/src/menu.js` (also in `starter-2d`) and `kits/godot/starter/project/scripts/menu.gd` (`MatMenu`). It has no view, no timers and no clock: you feed it steps and elapsed time, and every call returns the events it caused. Its picture in the WebGL starters is `src/menu-ui.js` plus the `#menu` styles in `public/index.html`; in Godot it is drawn in `board.gd`. Both are meant to be changed.

```js
import { createMenu, followHostCaptain, presetSeats, seatGroups } from './menu.js'
const menu = createMenu({
  seats: presetSeats(MotionPad.layout, MotionPad.players), // or your own: one array of position names per player
  groups: seatGroups(MotionPad.players),                  // the mat group of each player; menu.marker(p) is { number, colour, shape, ring }
  options: ['normal', 'short'],       // ids, in drawing order
  mode: 'choose',                     // or 'ready' for an everyone-ready page
  roles: {},                          // optional { prev, next, confirm, back, leave } position names
  timings: {},                        // optional { chordMs, holdLeaveMs, readyWaitMs, changeIgnoreMs, pageIgnoreMs, idleMs, idleHintMs }
  lang,                               // the language the game shows: 'en', 'zh-TW', 'zh-Hans' or 'ja'; menu.setLang(lang) changes it
})
// the captain the app names, now and at every change; an app without one never calls it
followHostCaptain(MotionPad, (player) => handle(menu.hostCaptain(player)))
MotionPad.on('down', (e) => handle(menu.feed(e)))
MotionPad.on('up', (e) => handle(menu.feed(e)))   // needed for the leave hold
// in the fixed-step loop while a menu is up, with the game clock (it does not run while paused):
handle(menu.tick(stepMs))
// touch: handle(menu.pointer(id)); a tap on a seat badge: handle(menu.setCaptain(player)), which does nothing while the app names one
// next screen: menu.setPage({ options: [...], mode: 'choose' })
```

```gdscript
var menu := MatMenu.new(MatMenu.preset_seats(MP.layout_id(), MP.seated_players(), MP.groups_by_player()), ["normal", "short"])
menu.groups = MP.groups_by_player()   # menu.marker(p) is { number, colour, shape, ring }
_act(menu.host_captain(MP.captain()))   # -1 for nobody; again on MP.captain_changed(player), then queue_redraw(): it comes in a pause
_act(menu.feed({ "type": "down", "player": player, "key": key }))   # and "up"
_act(menu.tick(delta * 1000.0))
_act(menu.pointer("short")); _act(menu.set_captain(1)); menu.set_page([...], "choose")
```

**Events** (dictionaries with a `type`): `move` (`dir` -1 or 1, `focus`), `confirm` (`id`), `back`, `leave`, `wave` (`player`), `ready` (`player`), `allReady` (`players`, `forced`), `captain` (`player`, `changed`).

**State** to draw from: `captain`, `focus` (option id), `scheme` (`dpad`, `three`, `pair`, `tap`), `holdProgress`, `hint`, `hintItems`, `showMarker`, `changed`, `idleHint` (with `idleText`), `ticks`, `seated`, `options`. In GDScript these are properties or methods with snake_case names (`hold_progress()`, `show_marker()`, `hint_items()`).

- The claiming step (the first step of a player when nobody leads yet) only makes them captain; they step again to act. With one seated player there is nothing to claim.
- `createMenu({ captain })` only says who leads from the start; a captain given that way can still be changed on a badge. The app's goes through `hostCaptain`.
- Position names must be the ones the layout declares (`layouts.md`). A custom layout has no preset: write the table from `game.json`, and with a `pad-setup.json` give the module `setup` too (`custom-tiles.md`).
- Test your own screens with the same pattern as the module's tests: feed scripted steps and `tick`, assert the events.
- Languages: the module's words come in English, Traditional Chinese, Simplified Chinese and Japanese. `pickLang(tag)` (GDScript `MatMenu.pick_lang(tag)`) turns a language tag into one of them: `zh-Hant`, `zh-TW`, `zh-HK`, `zh-MO` give Traditional Chinese, other Chinese Simplified, `ja` Japanese, anything else English. Give the menu the language the game itself is showing, or the hint bar speaks another one than the rest of the screen, and only one the game's font has. In Godot the kit's default font has no Chinese or Japanese characters. Choosing and changing the language: `mpstudio skill webgl-game wiring-motionpad.md`, `mpstudio skill godot-game motionpad-autoload.md`.
