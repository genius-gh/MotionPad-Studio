extends SceneTree
## Menu rule tests, run headless: godot --headless --path project --script res://test/menu_test.gd
## The cases in menu_vectors.json are the same ones the JavaScript menu tests run; the log each
## one must produce is written there, line for line.

const CROSS := [["front", "left", "right", "back"], ["front", "left", "right", "back"]]

var _failures := 0


func _init() -> void:
	_vectors()
	_direct()
	if _failures == 0:
		print("menu: ok")
	quit(_failures)


func _vectors() -> void:
	var file := FileAccess.open("res://test/menu_vectors.json", FileAccess.READ)
	_check(file != null, "the shared vector file opens")
	if file == null:
		return
	var parsed: Dictionary = JSON.parse_string(file.get_as_text())
	var count := 0
	for c in parsed["cases"]:
		var got := _run_case(c)
		var want: Array = c["expect"]
		var same := got.size() == want.size()
		for i in mini(got.size(), want.size()):
			if got[i] != want[i]:
				same = false
				printerr("  line %d\n    got:  %s\n    want: %s" % [i, got[i], want[i]])
				break
		_check(same, "vector: " + str(c["name"]))
		count += 1
	_check(count > 0, "the vector file has cases")


func _run_case(c: Dictionary) -> Array[String]:
	var menu := MatMenu.new(c["seats"], c["options"], c.get("mode", "choose"), int(c.get("captain", -1)), c.get("roles", {}), c.get("timings", {}), c.get("lang", "en"))
	var log: Array[String] = []
	for step in c["steps"]:
		var op: String = step[0]
		var events: Array[Dictionary] = []
		match op:
			"down", "up":
				events = menu.feed({ "type": op, "player": int(step[1]), "key": step[2] })
			"tick":
				events = menu.tick(float(step[1]))
			"pointer":
				events = menu.pointer(step[1])
			"captain":
				events = menu.set_captain(int(step[1]))
			"page":
				menu.set_page(step[1], step[2])
			"snap":
				log.append(_snapshot(menu))
			_:
				_check(false, "unknown step " + op)
		for e in events:
			log.append(_event_line(e))
	return log


func _fmt(v: Variant) -> String:
	if v is Array:
		var parts: Array[String] = []
		for x in v:
			parts.append(str(x))
		return "[" + ",".join(parts) + "]"
	return str(v)


func _event_line(e: Dictionary) -> String:
	var keys := e.keys()
	keys.sort()
	var parts: Array[String] = []
	for k in keys:
		parts.append("%s=%s" % [k, _fmt(e[k])])
	return "event " + " ".join(parts)


func _snapshot(m: MatMenu) -> String:
	var parts: Array[String] = [
		"snap",
		"captain=" + ("none" if m.captain < 0 else str(m.captain)),
		"focus=" + ("none" if m.focus() == "" else m.focus()),
		"scheme=" + ("none" if m.scheme == "" else m.scheme),
		"hold=%.3f" % m.hold_progress(),
		"marker=" + str(m.show_marker()),
		"changed=" + str(m.changed()),
		"idle=" + str(m.idle_hint()),
		"ticks=" + _fmt(m.ticks()),
		"hint=" + m.hint(),
	]
	return " | ".join(parts)


func _down(p: int, key: String) -> Dictionary:
	return { "type": "down", "player": p, "key": key }


func _markers() -> void:
	# One person on the second cross of cross2 is player 0, group 1, and is drawn as seat 2.
	var m := MatMenu.new(CROSS, ["a", "b"])
	m.groups = [1]
	var lone := m.marker(0)
	_check(lone["number"] == 2 and lone["shape"] == "square" and lone["colour"] == MatMenu.SEAT_FILLS[1] and not lone["ring"], "a seat marker follows the mat group")
	_check(m.group_of(1) == 1, "a player without a group stands for themselves")
	var players: Array[int] = [0]
	var player_groups: Array[int] = [1]
	_check(MatMenu.preset_seats("cross2", players, player_groups) == [CROSS[0]], "preset seats by group")
	var fifth := MatMenu.seat_marker(4)
	_check(fifth["number"] == 5 and fifth["shape"] == "circle" and fifth["ring"], "groups 5 to 8 repeat shapes and add a ring")


## The same pairs as the JavaScript test of pickLang.
const PICKS := [
	["zh-TW", "zh-TW"], ["zh-Hant", "zh-TW"], ["zh-HK", "zh-TW"], ["zh_MO", "zh-TW"], ["zh-Hant-CN", "zh-TW"],
	["zh", "zh-Hans"], ["zh-CN", "zh-Hans"], ["zh_SG", "zh-Hans"], ["zh-Hans", "zh-Hans"], ["zh-Hans-TW", "zh-Hans"],
	["ja", "ja"], ["ja-JP", "ja"], ["JA_jp", "ja"], ["en-US", "en"], ["fr", "en"], ["jav", "en"], ["", "en"],
]


func _languages() -> void:
	for pair in PICKS:
		_check(MatMenu.pick_lang(pair[0]) == pair[1], "pick_lang(%s) is %s" % pair)
	_check(MatMenu.pick_lang(null) == "en", "no tag is English")
	var keys: Array = MatMenu.WORDS["en"].keys()
	for lang in MatMenu.WORDS:
		var w: Dictionary = MatMenu.WORDS[lang]
		_check(w.keys() == keys, lang + " has every key, in the same order")
		_check(w["cells"].size() == 8, lang + " names all eight cells")
		var idle := MatMenu.new(CROSS, ["a"], "choose", 0, {}, {}, lang)
		_check(idle.idle_text() != "", lang + " has an idle text")


func _direct() -> void:
	_markers()
	_languages()
	var m := MatMenu.new(CROSS, ["a", "b", "c"])
	_check(m.captain == -1 and not m.show_marker(), "nobody leads before the first step")
	var events := m.feed(_down(1, "right"))
	_check(m.captain == 1 and events[0]["type"] == "captain" and m.focus() == "a", "the first seated stepper leads, and that step only claims")
	events = m.feed(_down(0, "right"))
	_check(events.size() == 1 and events[0]["type"] == "wave" and m.focus() == "a", "another player's step only waves")
	events = m.feed({ "type": "down", "player": -1, "key": "left" })
	_check(events.is_empty(), "a cell nobody owns does nothing")

	var rng := RandomNumberGenerator.new()
	rng.seed = 7
	var moved := false
	for i in 300:
		var e := m.feed(_down(0, ["front", "left", "right", "back"][rng.randi_range(0, 3)]))
		m.tick(rng.randf_range(0.0, 500.0))
		for x in e:
			moved = moved or x["type"] != "wave"
	_check(not moved and m.focus() == "a", "fuzz: steps by a player who is not the captain never move or confirm")

	var one := MatMenu.new([["step"], ["step"]], ["a", "b"])
	one.feed(_down(0, "step"))
	one.feed(_down(0, "step"))
	_check(one.scheme == "tap" and one.focus() == "a" and "Tap the screen" in one.hint(), "one cell never moves the focus and tells the player to tap")
	_check(one.pointer("b")[0]["id"] == "b" and one.focus() == "b", "a touch selects and confirms")

	var full := MatMenu.new([["1", "2", "3", "4", "6", "7", "8", "9"]], ["a"])
	_check(full.hint() == "left = previous · right = next · front = OK · back = back (hold 2 s = leave)", "digit names read as directions in the hint, never as numbers")
	var glyph := MatMenu.tile_glyph(["1", "2", "3", "4", "6", "7", "8", "9"], "7")
	_check(glyph["cols"] == 3 and glyph["rows"] == 3 and glyph["home"] == Vector2i(1, 1) and glyph["tiles"][5] == { "x": 0, "y": 2, "lit": true }, "a full-mat glyph lights the stepped cell where it lies")
	var pair := MatMenu.tile_glyph(["left", "right"], "right")
	_check(pair["cols"] == 3 and pair["rows"] == 1 and pair["home"] == Vector2i(1, 0) and pair["tiles"][1]["lit"], "a pairs4 glyph is a left and a right tile round the home spot")
	_check(MatMenu.tile_glyph(["top", "mid"], "top").is_empty(), "names it cannot place get no glyph")
	var both := MatMenu.tile_glyph(["left", "right"], ["left", "right"])
	_check(both["tiles"][0]["lit"] and both["tiles"][1]["lit"], "a chord glyph lights both tiles")
	var duo := MatMenu.new([["left", "right"]], ["a", "b"])
	var chord: Dictionary = duo.hint_items()[2]
	_check(duo.hint() == "left = previous · right = next · both together = OK" and chord["key"] == ["left", "right"], "the two-cell hint names the chord")
	var lit := 0
	for t in full.hint_items()[0]["glyph"]["tiles"]:
		lit += 1 if t["lit"] else 0
	_check(full.hint_items()[0]["key"] == "4" and lit == 1, "the captain's hint entry lights the one tile to step")
	var seats := MatMenu.preset_seats("pairs4", [2] as Array[int])
	_check(seats.size() == 3 and seats[0].is_empty() and seats[2] == ["left", "right"], "preset seats are indexed by player")

	var solo := MatMenu.new([CROSS[0], null], ["a", "b"])
	_check(solo.captain == 0 and not solo.show_marker(), "a single seated player leads with no marker")


func _check(ok: bool, message: String) -> void:
	if not ok:
		_failures += 1
		printerr("FAIL: ", message)
