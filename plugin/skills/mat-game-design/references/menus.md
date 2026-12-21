# Menus and the captain

Every game follows this for its title, level, difficulty, results and "ready" screens. Gameplay needs the mat; menus do not: a menu can always also be touched. The kits ship a menu module that does the bookkeeping (`kits/webgl/*/src/menu.js`, `kits/godot/starter/project/scripts/menu.gd`); the rules below are what the module implements and what a game built another way must still do.

**Untested starting points.** Every number on this page (100 ms chord window, 2 s hold, 10 s wait, 1.5 s ignore, 20 s idle, 4 s hint) is a starting point. Nobody has stepped on a real mat with them, and the whole flow has not been played by real people. Keep them as named options, show them in `DESIGN-CHOICES.md`, and tune by watching players.

## The rules

1. **The first seated player to step is the captain.** The captain follows the person, not the mat group. Seat numbers do not change: seat 3 who checked in first is "3, captain", not "1".
2. **Only the captain's steps operate a menu** (move, confirm, back). Steps by other seated players get a response only: their character waves, their seat badge hops. They never move the focus. A step on a cell nobody owns (`player: null`) does nothing.
3. **Feet never change the captain, and nothing changes it by itself.** A hand does (a tap on the captain's badge, or the player app when it offers one). A captain who goes quiet is not replaced; after 20 s without a step, if someone else steps, show a hint for 4 s that the captain can be changed by hand.
4. **After a change**, show "Captain is now N" and ignore every step for 1.5 s, so the foot that was about to step does not act on the new captain's menu.
5. **One seated player: no marker.** No crown, no "N is operating"; the hint bar keeps the how-to-step line. That player leads from the first step.
6. **Menus are never mat-only.** Every option can be touched by anyone: a touch selects and confirms. Only gameplay requires the mat.
7. **Leaving the game is destructive**: the captain holds the back cell for 2 s with a visible progress bar; letting go cancels. A tap on the same cell is a plain "back". Never end the session on a single step.
8. Call `MotionPad.setRoute("menu")` when a menu is shown and `setRoute("game")` when play starts (`pause-and-exit.md`).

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
- **Two cells.** A step on one cell moves the focus once the chord window has passed without the other cell, so a chord confirms the option that was focused before the first foot landed. Standing still never confirms. In a `--shots` script, a chord is `{ "cell": 1, "holdMs": 0 }, { "cell": 2 }` (seat 0 of `pairs4`), and a single move needs a pause over 100 ms before the next step.
- Two or more options and a wrap-around: previous on the first option goes to the last.

## What the screen shows

- The focused option has a clear frame and, when the marker is shown (two or more seated players), a **crown and the captain's seat number** in the captain's player colour and shape. The number, colour and shape come from the **mat group** the player stands on (`MotionPad.players[i].group`, falling back to `player` on a host that sends none), not from the order people arrived in: a lone player on the second group is `player 0, group 1` and is drawn as seat 2. The number is always printed: colour alone never says who is who.
- A row of seat badges (number, crown on the captain's) when the marker is shown; a badge hops when that player steps; touching a badge makes that seat captain (a hand change).
- A **fixed hint bar at the bottom**, in the same place in every screen, written from the captain's scheme so it is always true. It shows which tile does what without a cell number (`SKILL.md`, "Telling a player which tile to step"). The module generates the entries (English, Traditional Chinese, Simplified Chinese and Japanese); do not hand-write them. `hintItems` gives one entry per part, `{ key, glyph, word, text }`: `glyph` is the captain's own tiles with the one to step lit (`tileGlyph`; for a custom layout's names it is null and the name is shown as a word, unless the game gives the module the seats its `pad-setup.json` lays out: then it is those tiles as laid out, turned, see "Tile pictures of a custom layout"), `word` follows the glyph, and `text` says the same in words alone. The kits draw each entry as its glyph then its word, and put `hint` (the entries' `text` joined) in the bar's `aria-label`. The words (English):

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
- After a captain change nothing happens for 1.5 s.
- A quiet captain keeps the lead.
- The numbers are listed in `DESIGN-CHOICES.md` as untested starting points.

## Using the kit module

The same interface in `kits/webgl/starter-3d/src/menu.js` (also in `starter-2d`) and `kits/godot/starter/project/scripts/menu.gd` (`MatMenu`). It has no view, no timers and no clock: you feed it steps and elapsed time, and every call returns the events it caused. Its picture in the WebGL starters is `src/menu-ui.js` plus the `#menu` styles in `public/index.html`; in Godot it is drawn in `board.gd`. Both are meant to be changed.

```js
import { createMenu, presetSeats, seatGroups } from './menu.js'
const menu = createMenu({
  seats: presetSeats(MotionPad.layout, MotionPad.players), // or your own: one array of position names per player
  groups: seatGroups(MotionPad.players),                  // the mat group of each player; menu.marker(p) is { number, colour, shape, ring }
  options: ['normal', 'short'],       // ids, in drawing order
  mode: 'choose',                     // or 'ready' for an everyone-ready page
  captain: null,                      // a player index if the host names one; otherwise the first stepper
  roles: {},                          // optional { prev, next, confirm, back, leave } position names
  timings: {},                        // optional { chordMs, holdLeaveMs, readyWaitMs, changeIgnoreMs, idleMs, idleHintMs }
  lang: pickLang(MotionPad.language ?? navigator.language), // 'en', 'zh-TW', 'zh-Hans' or 'ja'
})
MotionPad.on('down', (e) => handle(menu.feed(e)))
MotionPad.on('up', (e) => handle(menu.feed(e)))   // needed for the leave hold
// in the fixed-step loop, with the game clock (it does not run while paused):
handle(menu.tick(stepMs))
// touch: handle(menu.pointer(id)); a hand picking a captain: handle(menu.setCaptain(player))
// next screen: menu.setPage({ options: [...], mode: 'choose' })
```

```gdscript
var menu := MatMenu.new(MatMenu.preset_seats(MP.layout_id(), MP.seated_players(), MP.groups_by_player()), ["normal", "short"])
menu.groups = MP.groups_by_player()   # menu.marker(p) is { number, colour, shape, ring }
_act(menu.feed({ "type": "down", "player": player, "key": key }))   # and "up"
_act(menu.tick(delta * 1000.0))
_act(menu.pointer("short")); _act(menu.set_captain(1)); menu.set_page([...], "choose")
```

### Tile pictures of a custom layout

A game with a `pad-setup.json` (`layouts.md`, "Set-up steps for a custom layout") can have the hint bar draw a custom layout's seats as players laid them out: `setupSeats(file, layoutId, MotionPad.players, table)` (GDScript `MatMenu.setup_seats(file, layout_id, MP.groups_by_player(), table)`) reads the file's last step for each seated player, and the menu's `setup` takes the result. `tileGlyph(names, key, seat)` (`tile_glyph`) then draws the captain's tiles where they lie, turned by the piece's angle (the glyph carries `turn`; the kits' hint bars draw it). Without a seat, or with one the file cannot place, the picture is the preset's or null, as before.

`table` is the layout as `game.json` declares it, one `{ position name: cell }` per group: copy it from `game.json`. `MotionPad.players[p].cells` lists a player's cells without their names, and in an order of the runtime's own (a name that looks like a number comes first), so the names come from the table, never from that list. The same table gives the menu its seats. `setupSeat(file, layoutId, group, cells)` (`setup_seat`) does it for one group.

The kits do not read the file: the game does, and only a game whose `game.json` names it (`"padSetup": "pad-setup.json"`), because anywhere else the request is a 404, which `check` reports. The package has the file at the top, next to the entry page.

```js
import { createMenu, pickLang, presetSeats, seatGroups, setupSeats } from './menu.js'

// The custom layouts as game.json declares them: one { position name: cell } per group.
const CUSTOM = {
  diag2: [
    { 'up-left': 1, 'up-right': 3, 'down-left': 7, 'down-right': 9 },
    { 'up-left': 4, 'up-right': 2, 'down-left': 8, 'down-right': 6 },
  ],
}

// game.json names pad-setup.json ("padSetup"), so the package has it next to the entry page.
async function readPadSetup() {
  try {
    const res = await fetch('pad-setup.json')
    return res.ok ? await res.json() : null
  } catch {
    return null
  }
}

const MP = window.MotionPad
const groups = seatGroups(MP.players)
const table = CUSTOM[MP.layout]
const seats = table ? groups.map((g) => Object.keys(table[g])) : presetSeats(MP.layout, MP.players)
const file = table ? await readPadSetup() : null
const setup = file ? setupSeats(file, MP.layout, MP.players, table) : []
const menu = createMenu({ seats, groups, options: ['normal', 'short'], lang: pickLang(MP.language ?? navigator.language), setup })
```

In Godot the web export reads the file through the page, and the pictures follow once it arrives (in `board.gd`, next to `_menu`):

```gdscript
## The custom layouts as game.json declares them: one { position name: cell } per group.
const CUSTOM := {
	"diag2": [
		{ "up-left": 1, "up-right": 3, "down-left": 7, "down-right": 9 },
		{ "up-left": 4, "up-right": 2, "down-left": 8, "down-right": 6 },
	],
}
# JavaScriptBridge frees a callback as soon as GDScript stops referencing it.
var _fetch_callbacks: Array[JavaScriptObject] = []

# In _ready(), in place of the kit's two lines that make _menu:
	var table: Array = CUSTOM.get(MP.layout_id(), [])
	var seats := MatMenu.preset_seats(MP.layout_id(), MP.seated_players(), MP.groups_by_player())
	if not table.is_empty():
		seats = []
		for group in MP.groups_by_player():
			seats.append(table[group].keys())
	_menu = MatMenu.new(seats, PAGES["title"]["options"])
	_menu.groups = MP.groups_by_player()
	if not table.is_empty():
		_read_pad_setup()


## game.json names pad-setup.json ("padSetup"), so the package has it next to the page.
func _read_pad_setup() -> void:
	if not OS.has_feature("web"):
		return
	var on_text := JavaScriptBridge.create_callback(func(args: Array) -> void:
		var file: Variant = JSON.parse_string(str(args[0]))
		if file is Dictionary:
			_use_pad_setup(file))
	var on_response := JavaScriptBridge.create_callback(func(args: Array) -> void:
		if args[0].ok:
			args[0].text().then(on_text))
	_fetch_callbacks.append_array([on_text, on_response])
	JavaScriptBridge.get_interface("window").fetch("pad-setup.json").then(on_response)


func _use_pad_setup(file: Dictionary) -> void:
	_menu.setup = MatMenu.setup_seats(file, MP.layout_id(), MP.groups_by_player(), CUSTOM[MP.layout_id()])
	queue_redraw()
```

Off the web (the editor, the rule tests) there is no page to read from, so the pictures stay the presets' there. `mpstudio playtest` and `check` serve the project's `pad-setup.json` where the package has it, so a screenshot of a menu shows the turned tiles.

**Events** (dictionaries with a `type`): `move` (`dir` -1 or 1, `focus`), `confirm` (`id`), `back`, `leave`, `wave` (`player`), `ready` (`player`), `allReady` (`players`, `forced`), `captain` (`player`, `changed`).

**State** to draw from: `captain`, `focus` (option id), `scheme` (`dpad`, `three`, `pair`, `tap`), `holdProgress`, `hint`, `hintItems`, `showMarker`, `changed`, `idleHint` (with `idleText`), `ticks`, `seated`, `options`. In GDScript these are properties or methods with snake_case names (`hold_progress()`, `show_marker()`, `hint_items()`).

- The claiming step (the first step of a player when nobody leads yet) only makes them captain; they step again to act. With one seated player there is nothing to claim.
- When the host exposes the captain, pass it as `captain` and call `setCaptain` on a change; it wins over the first stepper.
- Position names must be the ones the layout declares (`layouts.md`). A custom layout has no preset: write the table from `game.json`, and with a `pad-setup.json` give the module `setup` too (below).
- Test your own screens with the same pattern as the module's tests: feed scripted steps and `tick`, assert the events.
- Languages: Declare the languages your game's text is in as `languages` in `game.json` (BCP 47 tags, for example `["en"]` or `["zh-Hant", "en"]`). English is recommended so more players can read the game, but a game need not be multilingual: one language is fine, and `check` only warns. When the host gives `MotionPad.language` (proposed, not yet in the runtime), show the text in that language if the game has it; otherwise fall back to the game's own default language. `pickLang(tag)` (GDScript `MatMenu.pick_lang(tag)`) turns a tag into the menu's words (`zh-Hant`, `zh-TW`, `zh-HK`, `zh-MO` give Traditional Chinese, other Chinese gives Simplified, `ja` Japanese, anything else English). Use the menu language only if the game's own text and font have it too. In Godot the kit's default font has no Chinese or Japanese glyphs, so the starter stays English until the game bundles a font that has them.
