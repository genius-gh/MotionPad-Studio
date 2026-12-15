extends Node
## Autoload `Save`: the best score survives a restart. The host's MotionPad.storage is used when
## it is there, user:// (browser storage for this game) when not. Nothing waits for it: the game
## starts with the defaults and the menu updates when the stored record arrives.

signal changed

const KEY := "progress"
const FILE := "user://save.cfg"

var record := SaveRecord.defaults()
var improved := false
# JavaScriptBridge frees a callback as soon as GDScript stops referencing it.
var _callbacks: Array[JavaScriptObject] = []


func _ready() -> void:
	var store: Variant = _host_storage()
	if store == null:
		_loaded(SaveRecord.read_file(FILE))
		return
	_promise(store.get(KEY), func(args: Array) -> void: _loaded(SaveRecord.parse(args[0] if args.size() > 0 else null)), func(_args: Array) -> void: _loaded(SaveRecord.read_file(FILE)))


## Call once when a round ends.
func round_finished(score: int) -> void:
	var next := SaveRecord.after_round(record, score)
	improved = next["improved"]
	record = SaveRecord.parse(next)
	if not improved:
		return
	var store: Variant = _host_storage()
	if store == null:
		SaveRecord.write_file(FILE, record)
		return
	_promise(store.set(KEY, SaveRecord.pack(record)), func(_args: Array) -> void: pass, func(_args: Array) -> void: SaveRecord.write_file(FILE, record))


func best() -> int:
	return int(record["best"])


func _loaded(found: Dictionary) -> void:
	if found["best"] > record["best"]:
		record = found
	changed.emit()


func _host_storage() -> Variant:
	if not OS.has_feature("web"):
		return null
	var mp: Variant = JavaScriptBridge.get_interface("MotionPad")
	if mp == null or mp.storage == null or not mp.storage.available:
		return null
	return mp.storage


func _promise(promise: Variant, ok: Callable, failed: Callable) -> void:
	var on_ok := JavaScriptBridge.create_callback(ok)
	var on_fail := JavaScriptBridge.create_callback(failed)
	_callbacks.append(on_ok)
	_callbacks.append(on_fail)
	promise.then(on_ok, on_fail)
