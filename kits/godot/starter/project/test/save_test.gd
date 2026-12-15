extends SceneTree
## Save rule tests, run headless: godot --headless --path project --script res://test/save_test.gd
## Autoloads do not exist here, so the record and the file are tested, not save.gd.

var _failures := 0


func _init() -> void:
	var fresh := SaveRecord.defaults()
	_check(fresh["best"] == 0 and fresh["version"] == SaveRecord.VERSION, "defaults start at zero, versioned")

	_check(SaveRecord.parse(null) == fresh, "nothing stored gives the defaults")
	_check(SaveRecord.parse("") == fresh, "empty text gives the defaults")
	_check(SaveRecord.parse("{not json") == fresh, "damaged text gives the defaults")
	_check(SaveRecord.parse("[1, 2]") == fresh, "a value that is not a record gives the defaults")
	_check(SaveRecord.parse({ "version": 1, "best": "lots" }) == fresh, "a best that is not a number gives the defaults")
	_check(SaveRecord.parse({ "version": 1, "best": -5 })["best"] == 0, "a negative best is clamped")
	_check(SaveRecord.parse({ "version": 1, "best": 1e30 })["best"] == SaveRecord.MAX_BEST, "an absurd best is clamped")
	_check(SaveRecord.parse({ "best": 7 })["best"] == 7, "an older record without a version still gives its best")
	var newer := SaveRecord.parse({ "version": 99, "best": 12, "future": true })
	_check(newer["best"] == 12 and newer["version"] == SaveRecord.VERSION and not newer.has("future"), "a newer record keeps what this version knows")

	var packed := SaveRecord.pack({ "version": 1, "best": 9 })
	_check(SaveRecord.parse(packed)["best"] == 9, "a packed record reads back")

	var first := SaveRecord.after_round(fresh, 4)
	_check(first["improved"] and first["best"] == 4, "a first score is a best")
	var worse := SaveRecord.after_round(first, 3)
	_check(not worse["improved"] and worse["best"] == 4, "a lower score keeps the best")
	var tie := SaveRecord.after_round(first, 4)
	_check(not tie["improved"], "an equal score is not a new best")

	var path := "user://save_test.cfg"
	DirAccess.remove_absolute(path)
	_check(SaveRecord.read_file(path) == fresh, "no file gives the defaults")
	_check(SaveRecord.write_file(path, { "version": 1, "best": 21 }), "the file is written")
	_check(SaveRecord.read_file(path)["best"] == 21, "the file reads back")
	var damaged := FileAccess.open(path, FileAccess.WRITE)
	damaged.store_string("[save\nrecord = {oops")
	damaged.close()
	_check(SaveRecord.read_file(path) == fresh, "a damaged file gives the defaults")
	DirAccess.remove_absolute(path)

	if _failures == 0:
		print("save: ok")
	quit(_failures)


func _check(ok: bool, message: String) -> void:
	if not ok:
		_failures += 1
		printerr("FAIL: ", message)
