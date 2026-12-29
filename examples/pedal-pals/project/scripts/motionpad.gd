extends Node
## Autoload "MP": the only input path. On the web it listens to window.MotionPad; elsewhere (the
## editor, a desktop run) the keys Q W E / A S D / Z X C stand in for cells 1 to 9, grouped like
## the pairs4 layout (see KEYBOARD_LAYOUTS). JavaScript delivers events outside the frame, so they
## are queued and emitted at the start of the next frame: game code never runs inside a
## JavaScript callback.

signal stepped(player: int, key: String, cell: int, t: float, strength: float)
signal released(player: int, key: String, cell: int, t: float)
signal host_paused
signal host_resumed
## The host's display language changed (MotionPad's languagechange); tag is BCP 47.
signal language_changed(tag: String)
## The host named another captain (MotionPad's captainchange): a player index, or -1 for nobody.
signal captain_changed(player: int)

const KEYS: Array[Key] = [KEY_Q, KEY_W, KEY_E, KEY_A, KEY_S, KEY_D, KEY_Z, KEY_X, KEY_C]

## Off the web only: cell -> [player, position name] for each layout the game declares in game.json
## `pad.layouts`. `full` is every cell as player 0. A cell in no group (5) is player -1, key "".
const KEYBOARD_LAYOUTS := {
	"pairs4": {
		1: [0, "left"], 2: [0, "right"], 3: [1, "left"], 6: [1, "right"],
		9: [2, "left"], 8: [2, "right"], 7: [3, "left"], 4: [3, "right"],
	},
}

var web := false
## "full" or "pairs4"; set by `-- --layout=<id>` off the web. This game has pairs4 only, so the
## keys start grouped like it.
var keyboard_layout := "pairs4"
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
			if arg.begins_with("--layout=") and (KEYBOARD_LAYOUTS.has(arg.substr(9)) or arg.substr(9) == "full"):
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
	_listen("languagechange", _on_languagechange)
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


# Play sends its language with its first message to the page, which can come after the game has
# read MotionPad.language; the runtime then fires this event with that first value too.
func _on_languagechange(args: Array) -> void:
	_queue.append({ "type": "language", "tag": str(args[0].language) })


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
			"language":
				language_changed.emit(e["tag"])
			"captain":
				captain_changed.emit(e["player"])


func _poll_keyboard() -> void:
	var t := now_ms()
	for i in KEYS.size():
		var down := 1 if Input.is_physical_key_pressed(KEYS[i]) else 0
		if down != _keys_down[i]:
			_keys_down[i] = down
			var seat: Array = [0, str(i + 1)]
			if keyboard_layout != "full":
				seat = KEYBOARD_LAYOUTS[keyboard_layout].get(i + 1, [-1, ""])
			_queue.append({ "type": "down" if down == 1 else "up", "player": seat[0], "key": seat[1], "cell": i + 1, "t": t, "strength": 1.0 })


## How many players are seated, 1 to 4: pairs4 has four pairs, and there are four colours and
## shapes (game.json `pad.players.max`). The player app seats them before the game starts when
## game.json `pad.checkin` is "host" (the default); off the web it is the number of groups of the
## keyboard layout, or `-- --players=N`.
func player_count() -> int:
	if _mp != null:
		var list: Variant = _mp.players
		if list != null:
			return clampi(int(list.length), 1, 4)
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--players="):
			return clampi(int(arg.substr(10)), 1, 4)
	match keyboard_layout:
		"pairs4":
			return 4
	return 1


## The host's display language as a BCP 47 tag (MotionPad.language; null from a host that sends
## none), else the browser's or system's locale (OS.get_locale(), for example "zh_TW").
## Off the web `-- --lang=<tag>` stands in for the host.
func language() -> String:
	if _mp != null:
		var tag: Variant = _mp.language
		if tag is String and tag != "":
			return tag
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--lang="):
			return arg.substr(7)
	return OS.get_locale()


## The layout id in use: from the player app on the web, the keyboard layout elsewhere.
func layout_id() -> String:
	if _mp != null:
		return str(_mp.layout)
	return keyboard_layout


## The indices of the seated players, in order (players are numbered by seat, not by arrival).
func seated_players() -> Array[int]:
	var out: Array[int] = []
	if _mp != null:
		var list: Variant = _mp.players
		if list != null:
			for i in int(list.length):
				out.append(int(list.at(i).player))
			return out
	for p in player_count():
		out.append(p)
	return out


## The mat group of each seated player, indexed by player: where they stand, which decides their
## number, colour and shape (a player's own index is not that when someone else holds the first
## group). A host that sends no `group` gets the player's own index; off the web player and
## group are the same.
func groups_by_player() -> Array[int]:
	var out: Array[int] = []
	if _mp != null:
		var list: Variant = _mp.players
		if list != null:
			for i in int(list.length):
				var entry: Variant = list.at(i)
				var player := int(entry.player)
				while out.size() <= player:
					out.append(out.size())
				out[player] = int(entry.group) if entry.group != null else player
			return out
	for p in player_count():
		out.append(p)
	return out


## The captain the host names, as a player index, or -1: it names nobody, or its runtime is older than
## the captain. The first player to step leads then. captain_changed says when it changes.
func captain() -> int:
	if _mp != null:
		var player: Variant = _mp.captain
		if player != null:
			return int(player)
	return -1


## True when the host wants the game to show itself with nobody on the mat. An older runtime has no
## such member, which reads as null here.
func attract() -> bool:
	if _mp == null:
		return false
	var on: Variant = _mp.attract
	return on is bool and on


## Tell the player app whether the game is in a menu ("menu") or in play ("game"): in a menu it
## merges the chatter of a foot on a worn mat.
func set_route(route: String) -> void:
	if _mp != null:
		_mp.setRoute(route)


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
