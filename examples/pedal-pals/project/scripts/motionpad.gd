extends Node
## Autoload "MP": the only input path. On the web it listens to window.MotionPad; elsewhere (the
## editor, a desktop run) the keys Q W E / A S D / Z X C stand in for cells 1 to 9 and the pairs4
## layout is applied here. JavaScript delivers events outside the frame, so they are queued and
## emitted at the start of the next frame: game code never runs inside a JavaScript callback.

signal stepped(player: int, key: String, cell: int, t: float, strength: float)
signal released(player: int, key: String, cell: int, t: float)
signal host_paused
signal host_resumed

const KEYS: Array[Key] = [KEY_Q, KEY_W, KEY_E, KEY_A, KEY_S, KEY_D, KEY_Z, KEY_X, KEY_C]

## pairs4 off the web: cell -> [player, position name].
const PAIRS4 := { 1: [0, "left"], 2: [0, "right"], 3: [1, "left"], 6: [1, "right"], 9: [2, "left"], 8: [2, "right"], 7: [3, "left"], 4: [3, "right"] }

var web := false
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


func _listen(type: String, method: Callable) -> void:
	var callback := JavaScriptBridge.create_callback(method)
	_callbacks.append(callback)
	_mp.on(type, callback)


# JavaScript calls arrive with one Array holding the event object.
func _on_down(args: Array) -> void:
	_queue.append(_event("down", args[0]))


func _on_up(args: Array) -> void:
	_queue.append(_event("up", args[0]))


func _on_pause(_args: Array) -> void:
	_queue.append({ "type": "pause" })


func _on_resume(_args: Array) -> void:
	_queue.append({ "type": "resume" })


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


func _poll_keyboard() -> void:
	var t := now_ms()
	for i in KEYS.size():
		var down := 1 if Input.is_physical_key_pressed(KEYS[i]) else 0
		if down != _keys_down[i]:
			_keys_down[i] = down
			var owner: Array = PAIRS4.get(i + 1, [-1, ""])
			_queue.append({ "type": "down" if down == 1 else "up", "player": owner[0], "key": owner[1], "cell": i + 1, "t": t, "strength": 1.0 })


## How many players are seated. The player app seats them before the game starts (the manifest
## asks for check-in by the host); off the web there are four, or `-- --players=N`.
func player_count() -> int:
	if _mp != null:
		var list: Variant = _mp.players
		if list != null:
			return clampi(int(list.length), 1, 4)
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--players="):
			return clampi(int(arg.substr(10)), 1, 4)
	return 4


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


## The layout id in use: from the player app on the web, pairs4 elsewhere (the only layout this game has).
func layout_id() -> String:
	if _mp != null:
		return str(_mp.layout)
	return "pairs4"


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
