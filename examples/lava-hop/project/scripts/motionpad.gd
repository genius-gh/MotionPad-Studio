extends Node
## The only input path: window.MotionPad on the web; off the web the keys Q W E / A S D / Z X C
## stand in for cells 1 to 9, the way the runtime's keyboard mode turns them into events. Every
## event carries the runtime's player index and position name (-1 and "" for a cell nobody
## owns, such as the cells of a seat the lobby left empty); the game decides by those, not by the
## cell number. The web build never reads the keyboard.
## JavaScript calls arrive outside the frame; they are queued and emitted at the start of the
## next frame so game code never runs inside a JavaScript callback.

signal cell_down(player: int, key: String, cell: int)
signal cell_up(player: int, key: String, cell: int)
signal host_paused
signal host_resumed
## The host's display language changed (MotionPad's languagechange); tag is BCP 47.
signal language_changed(tag: String)
## The host named another captain (MotionPad's captainchange): a player index, or -1 for nobody.
signal captain_changed(player: int)

const KEYS: Array[Key] = [KEY_Q, KEY_W, KEY_E, KEY_A, KEY_S, KEY_D, KEY_Z, KEY_X, KEY_C]
const HOME := 5
## Off the web only: cell -> [player, position name], the cross2 preset. A seat beyond `--players`
## is empty, so its cells arrive as the runtime sends them, with no player.
const CROSS2 := {
	1: [0, "front"], 7: [0, "left"], 3: [0, "right"], 9: [0, "back"],
	2: [1, "front"], 4: [1, "left"], 6: [1, "right"], 8: [1, "back"],
}

var web := false
var _mp: JavaScriptObject
var _state: JavaScriptObject
# JavaScriptBridge frees a callback once nothing in GDScript references it.
var _callbacks: Array[JavaScriptObject] = []
var _queue: Array = []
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
	var window := JavaScriptBridge.get_interface("window")
	if window != null:
		_state = window.__lavaState
	if _mp == null:
		push_warning("window.MotionPad is missing; no input")
		return
	_listen("down", _on_down)
	_listen("up", _on_up)
	_listen("pause", _on_pause)
	_listen("resume", _on_resume)
	_listen("languagechange", _on_languagechange)
	if _has_captain():
		_listen("captainchange", _on_captainchange)


func _listen(type: String, method: Callable) -> void:
	var cb := JavaScriptBridge.create_callback(method)
	_callbacks.append(cb)
	_mp.on(type, cb)


## True when the runtime has MotionPad.captain. An older one throws for its event's name, and in
## GDScript a member it lacks reads as null, the same as a captain nobody named, so the page's own
## Reflect.has is asked.
func _has_captain() -> bool:
	return bool(JavaScriptBridge.get_interface("Reflect").has(_mp, "captain"))


func _on_down(args: Array) -> void:
	_queue.append(["down", _event(args[0])])


func _on_up(args: Array) -> void:
	_queue.append(["up", _event(args[0])])


## player is -1 and key "" for a cell nobody owns; int(null) is an error, so test for null first.
func _event(e: JavaScriptObject) -> Dictionary:
	var player := -1
	if e.player != null:
		player = int(e.player)
	var key := ""
	if e.key != null:
		key = str(e.key)
	return {"player": player, "key": key, "cell": int(e.cell)}


func _on_pause(_args: Array) -> void:
	_queue.append(["pause", {}])


func _on_resume(_args: Array) -> void:
	_queue.append(["resume", {}])


# Play sends the language with its first message to the page, which can come after the engine
# has read MotionPad.language; the runtime then fires this event with the first value too.
func _on_languagechange(args: Array) -> void:
	_queue.append(["language", {"tag": str(args[0].language)}])


func _on_captainchange(args: Array) -> void:
	_queue.append(["captain", {"player": -1 if args[0].player == null else int(args[0].player)}])


func _process(_delta: float) -> void:
	if not web:
		for i in KEYS.size():
			var down := 1 if Input.is_physical_key_pressed(KEYS[i]) else 0
			if down != _keys_down[i]:
				_keys_down[i] = down
				_queue.append(["down" if down == 1 else "up", _keyboard_event(i + 1)])
	var events := _queue
	_queue = []
	for e in events:
		match e[0]:
			"down":
				if e[1].cell != HOME:
					cell_down.emit(e[1].player, e[1].key, e[1].cell)
			"up":
				if e[1].cell != HOME:
					cell_up.emit(e[1].player, e[1].key, e[1].cell)
			"pause":
				host_paused.emit()
			"resume":
				host_resumed.emit()
			"language":
				language_changed.emit(e[1].tag)
			"captain":
				captain_changed.emit(e[1].player)


func _keyboard_event(cell: int) -> Dictionary:
	var who: Array = CROSS2.get(cell, [-1, ""])
	if who[0] >= seated_players().size():
		who = [-1, ""]
	return {"player": who[0], "key": who[1], "cell": cell}


func _unhandled_key_input(event: InputEvent) -> void:
	# Native iteration only: P pauses, R resumes, the way the host would.
	if web or not (event is InputEventKey) or not event.pressed or event.echo:
		return
	if event.physical_keycode == KEY_P:
		_queue.append(["pause", {}])
	elif event.physical_keycode == KEY_R:
		_queue.append(["resume", {}])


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


## The layout in use: from the player app on the web; off the web the keys stand in for cross2.
func layout_id() -> String:
	if _mp != null:
		return str(_mp.layout)
	return "cross2"


## The indices of the seated players, in order: always 0 for one player and 0, 1 for two, whichever
## groups of the mat they stand on. Off the web the number is `-- --players=N` (default 1).
func seated_players() -> Array[int]:
	var out: Array[int] = []
	if _mp != null:
		var list: Variant = _mp.players
		if list != null:
			for i in int(list.length):
				out.append(int(list.at(i).player))
			if out.size() > 0:
				return out
	var count := 1
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--players="):
			count = clampi(int(arg.substr(10)), 1, 2)
	for p in count:
		out.append(p)
	return out


## The mat group of each seated player, indexed by player: where they stand, which decides their
## number, colour and shape (a lone player on the second cross is player 0 here but group 1). A
## host that sends no `group` gets the player's own index; off the web player and group are the same.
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
			if out.size() > 0:
				return out
	for p in seated_players():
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


## True when a host with a lobby seated the players. `MotionPad.source` is "keyboard" on the bare
## page and in the keyboard preview, which have no lobby, and "mat" or "demo" once the player app
## hosts the game; the seated list alone cannot tell them apart, because the preview's runtime
## also fills `MotionPad.players` from its address. Off the web there is no host.
func host_seated() -> bool:
	return _mp != null and str(_mp.source) != "keyboard"


## True when the host wants the game to show itself with nobody on the mat. An older runtime has no
## such member, which reads as null here.
func attract() -> bool:
	if _mp == null:
		return false
	var on: Variant = _mp.attract
	return on is bool and on


## Tell the player app whether the game is in a menu ("menu") or in play ("game").
func set_route(route: String) -> void:
	if _mp != null:
		_mp.setRoute(route)


func exit_game() -> void:
	if _mp != null:
		_mp.exit()
	else:
		get_tree().quit()


## Mirrors the game state into the object boot.js reads for window.__probe(); only changed
## values cross the bridge.
func publish(values: Dictionary) -> void:
	if _state == null:
		return
	for key in values:
		if _published.get(key) != values[key]:
			_published[key] = values[key]
			_state.set(key, values[key])
