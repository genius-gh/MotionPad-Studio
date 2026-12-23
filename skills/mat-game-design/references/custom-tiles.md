# Tile pictures of a custom layout

Only for a game with a `pad-setup.json` that uses the kits' menu module (`menus.md`).

A game with a `pad-setup.json` (`layouts.md`, "Set-up steps for a custom layout") can have the hint bar draw a custom layout's seats as players laid them out: `setupSeats(file, layoutId, MotionPad.players, table)` (GDScript `MatMenu.setup_seats(file, layout_id, MP.groups_by_player(), table)`) reads the file's last step for each seated player, and the menu's `setup` takes the result. `tileGlyph(names, key, seat)` (`tile_glyph`) then draws the captain's tiles where they lie, turned by the piece's angle (the glyph carries `turn`; the kits' hint bars draw it). Without a seat, or with one the file cannot place, the picture is the preset's or null, as before.

`table` is the layout as `game.json` declares it, one `{ position name: cell }` per group: copy it from `game.json`. `MotionPad.players[p].cells` lists a player's cells without their names, and in an order of the runtime's own (a name that looks like a number comes first), so the names come from the table, never from that list. The same table gives the menu its seats. `setupSeat(file, layoutId, group, cells)` (`setup_seat`) does it for one group.

The kits do not read the file: the game does, and only a game whose `game.json` names it (`"padSetup": "pad-setup.json"`), because anywhere else the request is a 404, which `check` reports. The package has the file at the top, next to the entry page.

```js
import * as game from '../game.json'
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
// The menu speaks a language game.json declares, as the kits' main.js has it.
const declared = (game.languages ?? ['en']).map((tag) => pickLang(tag))
const asked = pickLang(MP.language ?? navigator.language)
const lang = declared.includes(asked) ? asked : declared[0]
const menu = createMenu({ seats, groups, options: ['normal', 'short'], lang, setup })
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
