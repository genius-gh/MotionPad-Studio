# The autoload and a first scene

Register the autoload in `project.godot` (`MP="*res://scripts/motionpad.gd"`) so every script can say `MP.stepped.connect(...)`. The files below exported, loaded, and received simulated steps in a `check` run (the probe's score rose with each step).

## `scripts/motionpad.gd`

```gdscript
# scripts/motionpad.gd
extends Node
## Autoload "MP": the only input path. On the web it listens to window.MotionPad; elsewhere (the
## editor, a desktop run) the keys Q W E / A S D / Z X C stand in for cells 1 to 9; with
## `-- --layout=cross2` or `-- --layout=pairs4` the keys are grouped like that layout (see
## KEYBOARD_LAYOUTS). JavaScript delivers events outside the frame, so they are queued and emitted
## at the start of the next frame: game code never runs inside a JavaScript callback.

signal stepped(player: int, key: String, cell: int, t: float, strength: float)
signal released(player: int, key: String, cell: int, t: float)
signal host_paused
signal host_resumed
## The host named another captain (MotionPad's captainchange): a player index, or -1 for nobody.
signal captain_changed(player: int)

const KEYS: Array[Key] = [KEY_Q, KEY_W, KEY_E, KEY_A, KEY_S, KEY_D, KEY_Z, KEY_X, KEY_C]

## Off the web only: cell -> [player, position name] for each layout the game declares in game.json
## `pad.layouts`. `full` is every cell as player 0. A cell in no group (5) is player -1, key "".
const KEYBOARD_LAYOUTS := {
	"cross2": {
		1: [0, "front"], 7: [0, "left"], 3: [0, "right"], 9: [0, "back"],
		2: [1, "front"], 4: [1, "left"], 6: [1, "right"], 8: [1, "back"],
	},
	"pairs4": {
		1: [0, "left"], 2: [0, "right"], 3: [1, "left"], 6: [1, "right"],
		9: [2, "left"], 8: [2, "right"], 7: [3, "left"], 4: [3, "right"],
	},
}

var web := false
## "full", "cross2" or "pairs4"; set by `-- --layout=<id>` off the web.
var keyboard_layout := "full"
var _mp: JavaScriptObject
var _state: JavaScriptObject
# JavaScriptBridge frees a callback as soon as GDScript stops referencing it.
var _callbacks: Array[JavaScriptObject] = []
var _queue: Array[Dictionary] = []
var _keys_down := PackedByteArray()
var _published := {}


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	process_priority = -100
	_keys_down.resize(KEYS.size())
	web = OS.has_feature("web")
	if not web:
		for arg in OS.get_cmdline_user_args():
			if arg.begins_with("--layout=") and KEYBOARD_LAYOUTS.has(arg.substr(9)):
				keyboard_layout = arg.substr(9)
		return
	_mp = JavaScriptBridge.get_interface("MotionPad")
	_state = JavaScriptBridge.get_interface("__gameState")
	if _mp == null:
		push_warning("window.MotionPad is missing; the game gets no input")
		return
	_listen("down", _on_down)
	_listen("up", _on_up)
	_listen("pause", _on_pause)
	_listen("resume", _on_resume)
	if _has_captain():
		_listen("captainchange", _on_captainchange)


func _listen(type: String, method: Callable) -> void:
	var callback := JavaScriptBridge.create_callback(method)
	_callbacks.append(callback)
	_mp.on(type, callback)


## True when the runtime has MotionPad.captain. An older one throws for its event's name, and in
## GDScript a member it lacks reads as null, the same as a captain nobody named, so the page's own
## Reflect.has is asked.
func _has_captain() -> bool:
	return bool(JavaScriptBridge.get_interface("Reflect").has(_mp, "captain"))


# JavaScript calls arrive with one Array holding the event object.
func _on_down(args: Array) -> void:
	_queue.append(_event("down", args[0]))


func _on_up(args: Array) -> void:
	_queue.append(_event("up", args[0]))


func _on_pause(_args: Array) -> void:
	_queue.append({ "type": "pause" })


func _on_resume(_args: Array) -> void:
	_queue.append({ "type": "resume" })


func _on_captainchange(args: Array) -> void:
	_queue.append({ "type": "captain", "player": -1 if args[0].player == null else int(args[0].player) })


# player is -1 for a cell nobody owns; int(null) is an error, so test for null first.
func _event(kind: String, e: JavaScriptObject) -> Dictionary:
	var player := -1
	if e.player != null:
		player = int(e.player)
	var key := ""
	if e.key != null:
		key = str(e.key)
	var strength := 0.0
	if kind == "down":
		strength = float(e.strength)
	return { "type": kind, "player": player, "key": key, "cell": int(e.cell), "t": float(e.t), "strength": strength }


func _process(_delta: float) -> void:
	if not web:
		_poll_keyboard()
	var events := _queue
	_queue = []
	for e in events:
		match e["type"]:
			"down":
				stepped.emit(e["player"], e["key"], e["cell"], e["t"], e["strength"])
			"up":
				released.emit(e["player"], e["key"], e["cell"], e["t"])
			"pause":
				host_paused.emit()
			"resume":
				host_resumed.emit()
			"captain":
				captain_changed.emit(e["player"])


func _poll_keyboard() -> void:
	var t := now_ms()
	for i in KEYS.size():
		var down := 1 if Input.is_physical_key_pressed(KEYS[i]) else 0
		if down != _keys_down[i]:
			_keys_down[i] = down
			var owner: Array = [0, str(i + 1)]
			if keyboard_layout != "full":
				owner = KEYBOARD_LAYOUTS[keyboard_layout].get(i + 1, [-1, ""])
			_queue.append({ "type": "down" if down == 1 else "up", "player": owner[0], "key": owner[1], "cell": i + 1, "t": t, "strength": 1.0 })


## How many players are seated, 1 to 8. The player app seats them before the game starts when
## game.json `pad.checkin` is "host" (the default); off the web it is the number of groups of the
## keyboard layout, or `-- --players=N`.
func player_count() -> int:
	if _mp != null:
		var list: Variant = _mp.players
		if list != null:
			return clampi(int(list.length), 1, 8)
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--players="):
			return clampi(int(arg.substr(10)), 1, 8)
	match keyboard_layout:
		"cross2":
			return 2
		"pairs4":
			return 4
	return 1


## The captain the host names, as a player index, or -1: it names nobody, or its runtime is older than
## the captain. The first player to step leads then. captain_changed says when it changes.
func captain() -> int:
	if _mp != null:
		var player: Variant = _mp.captain
		if player != null:
			return int(player)
	return -1


## MotionPad.now() on the web, which is the clock event times are on; the engine clock elsewhere.
func now_ms() -> float:
	if _mp != null:
		return float(_mp.now())
	return Time.get_ticks_usec() / 1000.0


func is_held(cell: int) -> bool:
	if _mp != null:
		return bool(_mp.isHeld(cell))
	return _keys_down[cell - 1] == 1


## Tell the host the first screen is drawn. Call once.
func ready_to_play() -> void:
	if _mp != null:
		_mp.ready()


func exit_game() -> void:
	if _mp != null:
		_mp.exit()
	else:
		get_tree().quit()


## Mirrors values into window.__gameState, which window.__probe() reads; only changes cross.
func publish(values: Dictionary) -> void:
	if _state == null:
		return
	for k in values:
		if _published.get(k) != values[k]:
			_published[k] = values[k]
			_state.set(k, values[k])
```

Why it looks like this:

- JavaScript calls arrive outside the frame. The autoload queues them and emits signals at the start of the next `_process` (its priority is -100, so it runs before game nodes). Game code never runs inside a JavaScript callback.
- `create_callback` objects are kept in an array; otherwise they are freed and stop firing.
- Event objects are read property by property. A `null` property (`player`, `key` for a shared cell) must be tested before converting.
- A member an older app lacks reads as `null` in GDScript, the same as `null`, and `_mp.on` with an event it does not know prints an error that `check` refuses: ask `Reflect.has` first, as `_has_captain()` does. A captain change mostly comes while the tree is paused, so the node that draws the crown calls `queue_redraw()` in its handler (`mat-game-design`, `menus.md`).
- `now_ms()` uses `MotionPad.now()`, the clock event times are on.
- On native runs (editor, desktop) the autoload falls back to the keyboard keys, so you can iterate in the editor.
- `publish` mirrors values to `window.__gameState`, which the page's `__probe` reads. Only plain values cross, so the lists for simulated players go as JSON text (`mpstudio skill playtest-and-check simulated-players.md`).

## Which events to trust

- Use the signal parameters; do not poll `Input` on the web.
- Ask `MP.is_held(cell)` after a resume if you need the truth about what is down.
- Cell 5 never arrives from a real mat. The editor keyboard still sends it; ignore it in rules.

## `scripts/board.gd`: a first scene

```gdscript
# scripts/board.gd
extends Node2D
## A 3x3 board that lights the cell under each step. Replace the drawing and the rules.

const SIZE := 220.0
const GAP := 24.0

var _lit: Dictionary = {}
var _score := 0
var _announced := false
var _draw_until := 0


func _ready() -> void:
	MP.stepped.connect(_on_stepped)


func _on_stepped(_player: int, _key: String, cell: int, _t: float, _strength: float) -> void:
	_lit[cell] = Time.get_ticks_msec()
	_score += 1
	_draw_until = Time.get_ticks_msec() + 600  # a little longer than the glow, so its last frame is drawn


func _process(_delta: float) -> void:
	if Time.get_ticks_msec() < _draw_until:
		queue_redraw()
	MP.publish({ "state": "play" if _score > 0 else "title", "score": _score })
	if not _announced:
		_announced = true
		MP.ready_to_play()


func _draw() -> void:
	var origin := (get_viewport_rect().size - Vector2(3 * SIZE + 2 * GAP, 3 * SIZE + 2 * GAP)) / 2.0
	for cell in range(1, 10):
		var pos := origin + Vector2(float((cell - 1) % 3), float(floori((cell - 1) / 3.0))) * (SIZE + GAP)
		var glow := clampf(1.0 - float(Time.get_ticks_msec() - int(_lit.get(cell, -100000))) / 400.0, 0.0, 1.0)
		draw_rect(Rect2(pos, Vector2(SIZE, SIZE)), Color(0.16 + 0.7 * glow, 0.2 + 0.5 * glow, 0.26 + 0.1 * glow))
```

`main.tscn` is one `Node2D` with this script attached. Replace the drawing and the rules; keep the shape: connect to `MP.stepped`, publish state, call `MP.ready_to_play()` after the first frame.

## Language

A game with one language needs none of this. The kit's autoload has `MP.language()`: the app's language as a BCP 47 tag, else the system's. The app may send it just after the first screen, and may change it while the game is paused, so also listen (in `scripts/motionpad.gd`):

```gdscript
signal language_changed(tag: String)

# in _ready(), after the other _listen lines
	_listen("languagechange", _on_languagechange)

func _on_languagechange(args: Array) -> void:
	_queue.append({ "type": "language", "tag": str(args[0].language) })

# in _process(), one more branch of the match
			"language":
				language_changed.emit(e["tag"])
```

An older app refuses the listener; the game then keeps the language it started with. In the game, keep one table of texts with the tags of `game.json` as its keys (`LANGUAGES` in `board.gd` is that list), and look the tag up in it:

```gdscript
## The language of LANGUAGES a tag asks for: ko-KR finds ko, zh-TW finds zh-Hant and never zh-Hans; else the first.
func choose_language(tag: String) -> String:
	var want := tag.replace("_", "-").to_lower()  # the system writes zh_TW
	for l: String in LANGUAGES:
		if l.to_lower() == want:
			return l
	for l: String in LANGUAGES:
		if l.to_lower().get_slice("-", 0) == want.get_slice("-", 0) and MatMenu.pick_lang(l) == MatMenu.pick_lang(want):
			return l
	return LANGUAGES[0]
```

Then write every label again and call `queue_redraw()` on every node that draws words (`gotchas.md`, "Drawing"). The menu module has words in four languages: give it `MatMenu.pick_lang(...)` of the language chosen (`_menu.lang`), which is English for any it does not have. The language must be in the game's own font. Where to load and save progress: the kit's `Save` autoload and `mpstudio skill motionpad-game saving.md`.

## A game that shows itself

`MP.attract()` is `true` while the game plays with nobody on the mat (`mpstudio skill motionpad-game attract.md` says what the game does then, and why). In `scripts/motionpad.gd`:

```gdscript
## An older runtime has no such member, which reads as null.
func attract() -> bool:
	return _mp != null and _mp.attract == true
```

The kit asks it in two scripts: `board.gd` starts a round instead of the title, and the next one instead of the results; `save.gd` neither reads nor writes, because `user://` is the browser's own storage, which stays open. `save.gd` asks `window.MotionPad` itself, as it does for the storage. The player in the page steps on what `next` names: `MP.publish({ "next": JSON.stringify(steps) })`, and `shell/boot.js` returns `next: state.next` in `__probe`. The engine loads after the page's load event and the first `next` has to come within 20 seconds of it: keep the first scene light.

## Layouts

`player` is the seat (0-based) or -1; `key` is the position name. For a game that supports several layouts, write the rules against `key` (`left`, `right`, `front`, `back`, `step`) and declare the layouts in `game.json` `pad` (`mpstudio skill mat-game-design layouts.md`). Use `MP.player_count()` (it reads `MotionPad.players.length`) when you need one avatar per seat; `MP.groups_by_player()` gives the mat group each player stands on, indexed by player: draw the seat number, colour and shape by that group, not by the player index (a lone player on the second group is player 0, group 1, seat 2); off the web it is 1 for the `full` layout, 2 for `cross2`, 4 for `pairs4`, or what `-- --players=N` says. Off the web `-- --layout=cross2` or `-- --layout=pairs4` groups the keys like that layout (`KEYBOARD_LAYOUTS` in the autoload); a cell in no group has `player` -1.
