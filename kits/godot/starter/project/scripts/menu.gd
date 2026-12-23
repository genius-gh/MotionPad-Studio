class_name MatMenu
extends RefCounted
## Menu control for a floor-mat game, with no nodes and no clock of its own: the game feeds in steps
## (feed) and elapsed time (tick), and each call returns the events it caused as Dictionaries.
## The captain is the one the host names (host_captain), else the first seated player to step, and the
## only one whose steps move the menu.
## Every timing below is an untested starting point: nobody has stepped on a real mat with it.
## Same interface and the same event sequences as menu.js in the WebGL kits.

const DEFAULT_TIMINGS := {
	"chord_ms": 100.0, # two-cell captain: the second cell's down within this long of the first confirms
	"hold_leave_ms": 2000.0, # hold the leave cell this long to leave
	"ready_wait_ms": 10000.0, # an all-ready page: after this the captain may start with those who ticked
	"change_ignore_ms": 1500.0, # after a captain change, steps are ignored for this long
	"page_ignore_ms": 1500.0, # and after set_page: feet still moving would step a results page away unread
	"idle_ms": 20000.0, # captain quiet this long, and someone else steps: show the idle hint
	"idle_hint_ms": 4000.0,
}

const WORDS := {
	"en": {
		"names": {},
		"cells": { "1": "front-left", "2": "front", "3": "front-right", "4": "left", "6": "right", "7": "back-left", "8": "back", "9": "back-right" },
		"prev": "previous", "next": "next", "confirm": "OK", "back": "back",
		"both": "both together",
		"leave": "hold %s s = leave",
		"tap": "Tap the screen to choose",
		"yours": "your cell",
		"no_captain": "The first player to step runs the menu",
		"ready": "Everyone: step on one of your own cells when ready",
		"force_start": "Captain: step again to start with those who are ready",
		"idle": "Captain idle - change it by hand",
		"idle_host": "Captain idle - pause to change the captain in the app",
		"eq": "%s = %s",
	},
	"zh-TW": {
		"names": { "front": "前", "back": "後", "left": "左", "right": "右" },
		"cells": { "1": "左前", "2": "前", "3": "右前", "4": "左", "6": "右", "7": "左後", "8": "後", "9": "右後" },
		"prev": "上一個", "next": "下一個", "confirm": "確定", "back": "返回",
		"both": "兩格一起踩",
		"leave": "按住 %s 秒＝離開",
		"tap": "用手點畫面來選",
		"yours": "踩你的格",
		"no_captain": "第一個踩的人操作選單",
		"ready": "大家準備好就踩自己的任一格",
		"force_start": "隊長再踩一次，帶已準備好的人先開始",
		"idle": "隊長沒動？可以用手換隊長",
		"idle_host": "隊長沒動？暫停後在 App 換隊長",
		"eq": "%s＝%s",
	},
	"zh-Hans": {
		"names": { "front": "前", "back": "后", "left": "左", "right": "右" },
		"cells": { "1": "左前", "2": "前", "3": "右前", "4": "左", "6": "右", "7": "左后", "8": "后", "9": "右后" },
		"prev": "上一个", "next": "下一个", "confirm": "确定", "back": "返回",
		"both": "两格一起踩",
		"leave": "按住 %s 秒＝离开",
		"tap": "用手点屏幕来选",
		"yours": "踩你的格",
		"no_captain": "第一个踩的人操作菜单",
		"ready": "大家准备好就踩自己的任意一格",
		"force_start": "队长再踩一次，带已准备好的人先开始",
		"idle": "队长没动？可以用手换队长",
		"idle_host": "队长没动？暂停后在 App 换队长",
		"eq": "%s＝%s",
	},
	"ja": {
		"names": { "front": "前", "back": "後ろ", "left": "左", "right": "右" },
		"cells": { "1": "左前", "2": "前", "3": "右前", "4": "左", "6": "右", "7": "左後ろ", "8": "後ろ", "9": "右後ろ" },
		"prev": "前の項目", "next": "次の項目", "confirm": "決定", "back": "戻る",
		"both": "両方同時に踏む",
		"leave": "%s秒踏み続ける＝終了",
		"tap": "画面をタップして選ぶ",
		"yours": "自分のマスを踏む",
		"no_captain": "最初に踏んだ人がメニューを操作します",
		"ready": "準備ができたら、自分のマスのどれかを踏んでください",
		"force_start": "キャプテン：もう一度踏むと、準備ができた人だけで始めます",
		"idle": "キャプテンが動かない？手で交代できます",
		"idle_host": "キャプテンが動かない？一時停止してアプリでキャプテンを変更",
		"eq": "%s＝%s",
	},
}

const CROSS_NAMES := ["front", "left", "right", "back"]
const PRESETS := {
	"full": [["1", "2", "3", "4", "6", "7", "8", "9"]],
	"cross2": [CROSS_NAMES, CROSS_NAMES],
	"pairs4": [["left", "right"], ["left", "right"], ["left", "right"], ["left", "right"]],
	"solo8": [["step"], ["step"], ["step"], ["step"], ["step"], ["step"], ["step"], ["step"]],
}

const ROLES: Array[String] = ["prev", "next", "confirm", "back"]

## Where each position name lies in its laid-out group (column, row), the player's home spot in
## the middle. Cells 1 to 9 lie as on the whole mat.
const SPOTS := { "front": Vector2i(1, 0), "left": Vector2i(0, 1), "right": Vector2i(2, 1), "back": Vector2i(1, 2) }

## A player's number, colour and shape follow the mat group they stand on, never the order they
## arrived in. Groups 5 to 8 repeat the colours and shapes of 1 to 4 and add a ring.
const SEAT_FILLS: Array[Color] = [Color("#d32f36"), Color("#f2b300"), Color("#2fa37a"), Color("#6a4fd6")]
const SEAT_SHAPES: Array[String] = ["circle", "square", "triangle", "diamond"]

var captain := -1 ## -1 until someone leads
var mode := "choose" ## "choose" or "ready"
var scheme := "" ## "dpad", "three", "pair" or "tap"; "" while there is no captain
var focus_index := 0
## The mat group of each player (MP.groups_by_player()); a player past the end stands for themselves.
var groups: Array[int] = []
var lang := "en"
## setup_seats of a game with a pad-setup.json, indexed by player; the hint bar's pictures then
## show each seat as that file lays it out. Empty: the pictures of the presets.
var setup: Array = []

## The captain the host named, or -1.
var _host := -1
var _seats: Array
var _options: Array = []
var _timings: Dictionary
var _overrides: Dictionary
var _roles: Dictionary = {}
var _leave := ""
var _clock := 0.0
var _ignore_until := -1.0
var _changed_until := -1.0
var _idle_until := -1.0
var _last_captain_step := 0.0
var _page_start := 0.0
## The first cell of a possible chord, its move not yet made: { key, dir, at }, empty when none.
var _half: Dictionary = {}
var _hold_key := ""
var _hold_since := 0.0
var _hold_done := false
var _ticked: Array[int] = []
var _done := false


## seats: one Array of position names per player, in the order the layout declares them; an empty
## entry is a player who is not seated. options: option ids (Strings) in the order they are drawn.
## captain_hint: a player index who leads from the start, else -1 (first seated stepper). The captain
## a host names goes through host_captain.
## role_overrides: { "prev", "next", "confirm", "back", "leave" } -> position name, to override the defaults.
func _init(seat_names: Array, option_ids: Array, start_mode := "choose", captain_hint := -1, role_overrides := {}, timing_overrides := {}, language := "en") -> void:
	_seats = seat_names
	_options = option_ids.duplicate()
	mode = start_mode
	_overrides = role_overrides
	_timings = DEFAULT_TIMINGS.duplicate()
	_timings.merge(timing_overrides, true)
	lang = language
	if captain_hint >= 0 and seated().has(captain_hint):
		_assign(captain_hint)
	elif seated().size() == 1:
		_assign(seated()[0])


## The WORDS key for a BCP 47 language tag (MotionPad.language when the host gives it, else the
## browser's or system's locale): "en", "zh-TW" (Traditional Chinese), "zh-Hans" or "ja". Case and
## the separator (- or _) do not matter. For Chinese a script subtag decides, then the region (TW,
## HK and MO are Traditional, every other region Simplified). Anything else is English.
## Every character the menu can show in these languages (BCP 47 tags, read as pick_lang reads
## them). A game that bundles a font subset checks it against the languages in its game.json.
static func characters(tags: Array) -> String:
	var out := {}
	for tag in tags:
		_collect_chars(WORDS[pick_lang(tag)], out)
	var chars := out.keys()
	chars.sort()
	return "".join(chars)


static func _collect_chars(value: Variant, out: Dictionary) -> void:
	if value is String:
		for i in value.length():
			out[value[i]] = true
	elif value is Dictionary:
		for item in value.values():
			_collect_chars(item, out)


static func pick_lang(tag: Variant) -> String:
	if not (tag is String or tag is StringName):
		return "en"
	var parts := str(tag).to_lower().replace("_", "-").split("-")
	if parts[0] == "ja":
		return "ja"
	if parts[0] != "zh":
		return "en"
	var script := parts[1] if parts.size() > 1 and parts[1].length() == 4 else ""
	if script == "hant":
		return "zh-TW"
	if script == "hans":
		return "zh-Hans"
	var at := 2 if script != "" else 1
	var region := parts[at] if parts.size() > at else ""
	return "zh-TW" if region in ["tw", "hk", "mo"] else "zh-Hans"


## Which role each of a seat's position names plays, from how many cells the seat has. Returns
## { "scheme", "roles": { role -> name }, "leave": name or "" }.
static func resolve_roles(names: Array, overrides := {}) -> Dictionary:
	var plan_scheme := ""
	var roles := {}
	if names.size() >= 4:
		plan_scheme = "dpad"
		if names.has("left") and names.has("right") and names.has("front") and names.has("back"):
			roles = { "prev": "left", "next": "right", "confirm": "front", "back": "back" }
		elif names.has("4") and names.has("6") and names.has("2") and names.has("8"):
			roles = { "prev": "4", "next": "6", "confirm": "2", "back": "8" }
		else:
			roles = { "prev": names[0], "next": names[1], "confirm": names[2], "back": names[3] }
	elif names.size() == 3:
		plan_scheme = "three"
		roles = { "prev": names[0], "confirm": names[1], "next": names[2] }
	elif names.size() == 2:
		plan_scheme = "pair"
		roles = { "prev": names[0], "next": names[1] }
	else:
		plan_scheme = "tap"
		if names.size() == 1:
			roles = { "confirm": names[0] }
	var leave := ""
	if plan_scheme != "tap":
		for role in ROLES:
			if not overrides.has(role) or not names.has(overrides[role]):
				continue
			for other in roles.keys():
				if roles[other] == overrides[role]:
					roles.erase(other)
			roles[role] = overrides[role]
		var wanted: String = overrides["leave"] if overrides.has("leave") else str(roles.get("back", ""))
		var taken := false
		for role in ["prev", "next", "confirm"]:
			if roles.get(role, "") == wanted:
				taken = true
		if wanted != "" and names.has(wanted) and not taken:
			leave = wanted
	return { "scheme": plan_scheme, "roles": roles, "leave": leave }


## Position names for a preset layout, indexed by player, for the given seated players. `groups`
## player_groups is the mat group of each player (MP.groups_by_player()); without it a player's own index stands
## in. A custom layout has no preset: write its table from game.json.
static func preset_seats(layout: String, players: Array[int], player_groups: Array[int] = []) -> Array:
	var names: Array = PRESETS.get(layout, [])
	var seats: Array = []
	for p in players:
		while seats.size() <= p:
			seats.append([])
		var g := player_groups[p] if p < player_groups.size() else p
		seats[p] = names[g] if g < names.size() else []
	return seats


## { "number", "colour", "shape", "ring" } of a mat group (0-based). The number is always drawn too.
static func seat_marker(group: int) -> Dictionary:
	return { "number": group + 1, "colour": SEAT_FILLS[group % 4], "shape": SEAT_SHAPES[group % 4], "ring": group >= 4 }


## The mat group a player stands on, which decides their number, colour and shape.
func group_of(p: int) -> int:
	return groups[p] if p >= 0 and p < groups.size() else p


func marker(p: int) -> Dictionary:
	return seat_marker(group_of(p))


func seated() -> Array[int]:
	var out: Array[int] = []
	for p in _seats.size():
		if _seats[p] != null and _seats[p].size() > 0:
			out.append(p)
	return out


func focus() -> String:
	return str(_options[focus_index]) if focus_index < _options.size() else ""


func options() -> Array:
	return _options.duplicate()


func roles() -> Dictionary:
	var out := _roles.duplicate()
	out["leave"] = _leave
	return out


## A MotionPad down or up event: player, key, and "type". Returns what it caused.
func feed(e: Dictionary) -> Array[Dictionary]:
	var out: Array[Dictionary] = []
	var p: int = e.get("player", -1)
	if p < 0 or p >= _seats.size() or _seats[p] == null or _seats[p].size() == 0:
		return out
	if e["type"] == "up":
		if _hold_key != "" and p == captain and _hold_key == e["key"]:
			var was_tap: bool = not _hold_done and _roles.get("back", "") == _hold_key
			_hold_key = ""
			if was_tap:
				out.append({ "type": "back" })
		return out
	if e["type"] != "down" or _done or _clock < _ignore_until:
		return out
	if captain < 0:
		_assign(p)
		out.append({ "type": "captain", "player": p, "changed": false })
		if mode == "ready":
			out.append_array(_tick_ready(p))
		return out
	if p != captain:
		if _clock - _last_captain_step >= float(_timings["idle_ms"]):
			_idle_until = _clock + float(_timings["idle_hint_ms"])
		if mode == "ready":
			return _tick_ready(p)
		out.append({ "type": "wave", "player": p })
		return out
	if mode == "ready":
		_last_captain_step = _clock
		if not _ticked.has(p):
			return _tick_ready(p)
		if _clock - _page_start >= float(_timings["ready_wait_ms"]):
			out.append(_finish_ready(true))
		return out
	return _captain_down(str(e["key"]))


## Elapsed milliseconds since the last tick: the game clock, which does not run while paused.
func tick(dt_ms: float) -> Array[Dictionary]:
	_clock += dt_ms
	var out: Array[Dictionary] = []
	if _hold_key != "" and not _hold_done and _clock - _hold_since >= float(_timings["hold_leave_ms"]):
		_hold_done = true
		out.append({ "type": "leave" })
	if not _half.is_empty() and _clock - float(_half["at"]) > float(_timings["chord_ms"]):
		out.append_array(_move(int(_half["dir"])))
		_half = {}
	return out


## A touch or click on an option, from anyone: select it and confirm it.
func pointer(id: String) -> Array[Dictionary]:
	var out: Array[Dictionary] = []
	if mode == "ready":
		if not _done:
			out.append(_finish_ready(true))
		return out
	var i := _options.find(id)
	if i < 0:
		return out
	focus_index = i
	_last_captain_step = _clock
	_half = {}
	out.append({ "type": "confirm", "id": id })
	return out


## Select an option without confirming it (a touch that only highlights).
func focus_on(id: String) -> void:
	var i := _options.find(id)
	if i >= 0:
		focus_index = i


## A hand in the game picked a captain (a touch on a seat badge; -1 clears it). A change announces
## itself and ignores steps for a moment. It does nothing while the host names one: that captain is
## changed in the host, or the two would disagree.
func set_captain(p: int) -> Array[Dictionary]:
	if _host >= 0:
		return []
	return _lead(p)


## The host named a captain (a player index), or nobody (-1): then the first to step leads. It holds
## at once, on any page, in play and in a pause.
func host_captain(p: int) -> Array[Dictionary]:
	var named := p if seated().has(p) else -1
	if named == _host:
		return []
	_host = named
	return _lead(named)


func _lead(p: int) -> Array[Dictionary]:
	var out: Array[Dictionary] = []
	if p < 0:
		captain = -1
		scheme = ""
		_roles = {}
		_leave = ""
		_changed_until = -1.0
		_cancel_pending()
		return out
	if not seated().has(p) or p == captain:
		return out
	var replaced := captain >= 0
	_assign(p)
	if replaced:
		_ignore_until = _clock + float(_timings["change_ignore_ms"])
		_changed_until = _ignore_until
		_idle_until = -1.0
	out.append({ "type": "captain", "player": p, "changed": replaced })
	return out


## Start another page (title, results, an all-ready page). The captain stays; steps count again
## after page_ignore_ms, a touch at once.
func set_page(next_options: Array, next_mode := "choose", at := 0) -> void:
	_options = next_options.duplicate()
	mode = next_mode
	focus_index = clampi(at, 0, maxi(_options.size() - 1, 0))
	_ticked = []
	_done = false
	_page_start = _clock
	_last_captain_step = _clock
	_ignore_until = _clock + float(_timings["page_ignore_ms"])
	_cancel_pending()


func hold_progress() -> float:
	if _hold_key == "":
		return 0.0
	return 1.0 if _hold_done else minf(1.0, (_clock - _hold_since) / float(_timings["hold_leave_ms"]))


func show_marker() -> bool:
	return captain >= 0 and seated().size() >= 2


func changed() -> bool:
	return _clock < _changed_until


func idle_hint() -> bool:
	return _clock < _idle_until


func ticks() -> Array[int]:
	var sorted := _ticked.duplicate()
	sorted.sort()
	var out: Array[int] = []
	out.append_array(sorted)
	return out


## What the idle hint says: a captain the host named is changed in the host, which has the game paused then.
func idle_text() -> String:
	return str(WORDS[lang]["idle" if _host < 0 else "idle_host"])


## The fixed hint bar as entries, written from the captain's own input scheme. Each entry is
## { key, glyph, word, text }: key is the position name to step ("" for plain text), glyph is
## tile_glyph of the captain's seat for that key (with its setup), word follows the glyph, and text says the same
## in words alone, for a bar drawn as text.
func hint_items() -> Array[Dictionary]:
	var w: Dictionary = WORDS.get(lang, WORDS["en"])
	var items: Array[Dictionary] = []
	if captain < 0:
		items.append(_plain(w["no_captain"]))
		return items
	if mode == "ready":
		var waited := _clock - _page_start >= float(_timings["ready_wait_ms"])
		items.append(_plain(w["force_start"] if waited and _ticked.has(captain) and _ticked.size() < seated().size() else w["ready"]))
		return items
	if scheme == "tap":
		items.append(_plain(w["tap"]))
		if _roles.has("confirm"):
			items.append(_item(_roles["confirm"], w["confirm"], str(w["eq"]) % [w["yours"], w["confirm"]]))
		return items
	for role in ["prev", "next"]:
		if _roles.has(role):
			items.append(_part(w, role))
	if scheme == "pair" and not _roles.has("confirm") and _roles.has("prev") and _roles.has("next"):
		items.append(_item([_roles["prev"], _roles["next"]], w["confirm"], str(w["eq"]) % [w["both"], w["confirm"]]))
	elif _roles.has("confirm"):
		items.append(_part(w, "confirm"))
	var leave_text := str(w["leave"]) % _seconds(float(_timings["hold_leave_ms"]))
	if _roles.has("back") and _leave == _roles["back"]:
		var back := _part(w, "back")
		back["word"] = "%s (%s)" % [back["word"], leave_text]
		back["text"] = "%s (%s)" % [back["text"], leave_text]
		items.append(back)
	else:
		if _roles.has("back"):
			items.append(_part(w, "back"))
		if _leave != "":
			items.append(_item(_leave, leave_text, "%s: %s" % [_label(w, _leave), leave_text]))
	return items


## The hint bar as one line of words.
func hint() -> String:
	var texts: Array[String] = []
	for item in hint_items():
		texts.append(str(item["text"]))
	return " · ".join(texts)


## Where a seat's tiles lie once the mat is laid out as the last step of the layout's
## pad-setup.json leaves it, for tile_glyph: { turn, home: Vector2, spots: { name: Vector2 } }, the
## centres in tiles (y grows away from the phone), home where the player's feet are and turn the
## angle the seat's piece is turned by. file is the parsed pad-setup.json of a game whose game.json
## names one ("padSetup"; the package has it at the top, next to the entry page), group the seat's
## mat group and cells that group's { position name: cell }, as game.json declares the layout.
## Empty when the file gives the layout no steps or does not place every cell of the seat.
static func setup_seat(file: Dictionary, layout_id: String, group: int, cells: Dictionary) -> Dictionary:
	var layouts: Variant = file.get("layouts")
	if not layouts is Dictionary or not layouts.has(layout_id) or not layouts[layout_id] is Dictionary:
		return {}
	var steps: Variant = layouts[layout_id].get("steps")
	if not steps is Array or steps.is_empty() or not steps[-1] is Dictionary:
		return {}
	var last: Dictionary = steps[-1]
	var pieces: Variant = last.get("pieces")
	var feet: Variant = null
	for f in last.get("feet", []):
		if f is Array and f.size() == 3 and int(f[2]) == group:
			feet = f
	if feet == null or not pieces is Array or cells.is_empty():
		return {}
	var turn: Variant = null
	var spots := {}
	for name in cells:
		var cell := str(int(cells[name]))
		var piece: Dictionary = {}
		for p in pieces:
			if p is Dictionary and p.get("tiles") is Dictionary and p["tiles"].has(cell):
				piece = p
				break
		if piece.is_empty():
			return {}
		# A group is laid in one piece, so every tile of a seat turns by the same angle.
		var t := float(piece.get("turn", 0.0))
		if turn != null and t != turn:
			return {}
		turn = t
		var d: Array = piece["tiles"][cell]
		var a := deg_to_rad(t)
		spots[name] = Vector2(float(piece["at"][0]) + float(d[0]) * cos(a) - float(d[1]) * sin(a), float(piece["at"][1]) + float(d[0]) * sin(a) + float(d[1]) * cos(a))
	return { "turn": turn, "home": Vector2(float(feet[0]), float(feet[1])), "spots": spots }


## setup_seat of each player, indexed by player (empty for a seat it cannot place).
## player_groups is the mat group of each player (MP.groups_by_player()) and table the layout as
## game.json declares it: one { position name: cell } per group. MotionPad.players gives each
## player's cells without their names, so the names come from the table, never from the order of
## those cells.
static func setup_seats(file: Dictionary, layout_id: String, player_groups: Array, table: Array) -> Array:
	var out: Array = []
	for group in player_groups:
		var g := int(group)
		var cells: Variant = table[g] if g >= 0 and g < table.size() else null
		out.append(setup_seat(file, layout_id, g, cells) if cells is Dictionary else {})
	return out


static func _round4(v: float) -> float:
	return roundf(v * 10000.0) / 10000.0 + 0.0


# A glyph from setup_seat: the seat's tiles round the player's feet, as the laid-out mat has them.
static func _seat_glyph(names: Array, keys: Array, seat: Dictionary) -> Dictionary:
	var spots: Dictionary = seat["spots"]
	for n in names:
		if not spots.has(n):
			return {}
	var a := deg_to_rad(float(seat["turn"]))
	var half := 0.5 * (absf(cos(a)) + absf(sin(a)))
	var centres: Array[Vector2] = []
	if names.size() > 1:
		centres.append(seat["home"])
	for n in names:
		centres.append(spots[n])
	var least := centres[0]
	var most := centres[0]
	for c in centres:
		least = least.min(c)
		most = most.max(c)
	var origin := least - Vector2(half, half)
	var tiles: Array[Dictionary] = []
	for n in names:
		var at: Vector2 = spots[n]
		tiles.append({ "x": _round4(at.x - 0.5 - origin.x), "y": _round4(at.y - 0.5 - origin.y), "lit": keys.has(n) })
	var home: Variant = null
	if names.size() > 1:
		var h: Vector2 = seat["home"]
		home = Vector2(_round4(h.x - 0.5 - origin.x), _round4(h.y - 0.5 - origin.y))
	return { "cols": _round4(most.x + half - origin.x), "rows": _round4(most.y + half - origin.y), "turn": seat["turn"], "home": home, "tiles": tiles }


## A small picture of a seat's own tiles with the ones to step lit, so a player sees which tile to
## step without reading a cell number: { cols, rows, home, tiles: [{ x, y, lit }] }, home being
## the faded spot the player stands on (a Vector2i, or null). key is one position name, or an
## Array of them for tiles stepped together. Empty for names it cannot place (a custom layout):
## show the name instead.
## With seat (setup_seat of a game with a pad-setup.json) the picture is the seat as that file lays
## it out, any custom layout included, and carries turn: each tile (and the home spot, then a
## Vector2) is the box at x, y turned by turn degrees about its middle, and x, y, cols and rows may
## be fractions.
static func tile_glyph(names: Array, key: Variant, seat := {}) -> Dictionary:
	var keys: Array = key if key is Array else [key]
	if keys.is_empty():
		return {}
	for k in keys:
		if not names.has(k):
			return {}
	if not seat.is_empty():
		return _seat_glyph(names, keys, seat)
	if names.size() == 1:
		return { "cols": 1, "rows": 1, "home": null, "tiles": [{ "x": 0, "y": 0, "lit": true }] }
	var spots: Array[Vector2i] = []
	var words := true
	for n in names:
		words = words and SPOTS.has(n)
	for n in names:
		var name := str(n)
		if words:
			spots.append(SPOTS[name])
		elif name.length() == 1 and name.is_valid_int() and name != "0" and name != "5":
			spots.append(Vector2i((int(name) - 1) % 3, (int(name) - 1) / 3))
		else:
			return {}
	var lo := Vector2i(1, 1)
	var hi := Vector2i(1, 1)
	for s in spots:
		lo = lo.min(s)
		hi = hi.max(s)
	var tiles: Array[Dictionary] = []
	for i in names.size():
		tiles.append({ "x": spots[i].x - lo.x, "y": spots[i].y - lo.y, "lit": keys.has(names[i]) })
	return { "cols": hi.x - lo.x + 1, "rows": hi.y - lo.y + 1, "home": Vector2i(1, 1) - lo, "tiles": tiles }


func _label(w: Dictionary, name: String) -> String:
	if w["names"].has(name):
		return str(w["names"][name])
	return str(w["cells"].get(name, name))


func _plain(text: String) -> Dictionary:
	return { "key": "", "glyph": {}, "word": text, "text": text }


func _item(key: Variant, word: String, text: String) -> Dictionary:
	var seat: Dictionary = setup[captain] if captain < setup.size() and setup[captain] is Dictionary else {}
	return { "key": key, "glyph": tile_glyph(_seats[captain], key, seat), "word": word, "text": text }


func _part(w: Dictionary, role: String) -> Dictionary:
	return _item(_roles[role], w[role], str(w["eq"]) % [_label(w, _roles[role]), w[role]])


func _seconds(ms: float) -> String:
	var s := ms / 1000.0
	return str(int(round(s))) if is_equal_approx(s, round(s)) else str(snappedf(s, 0.1))


func _assign(p: int) -> void:
	captain = p
	var plan := resolve_roles(_seats[p], _overrides)
	scheme = plan["scheme"]
	_roles = plan["roles"]
	_leave = plan["leave"]
	_cancel_pending()
	_last_captain_step = _clock


# What was under way ends with the page, and with a captain who no longer leads.
func _cancel_pending() -> void:
	_half = {}
	_hold_key = ""
	_hold_done = false
	_idle_until = -1.0


func _move(dir: int) -> Array[Dictionary]:
	var out: Array[Dictionary] = []
	if _options.size() < 2:
		return out
	focus_index = posmod(focus_index + dir, _options.size())
	out.append({ "type": "move", "dir": dir, "focus": focus() })
	return out


func _captain_down(key: String) -> Array[Dictionary]:
	var out: Array[Dictionary] = []
	_last_captain_step = _clock
	var role := ""
	for r in _roles.keys():
		if _roles[r] == key:
			role = r
	# Two cells: a step waits one chord window before it moves, so a chord confirms the option
	# that was focused before the first foot landed.
	if scheme == "pair" and _roles.has("prev") and _roles.has("next") and (role == "prev" or role == "next"):
		if not _half.is_empty() and str(_half["key"]) != key and _clock - float(_half["at"]) <= float(_timings["chord_ms"]):
			_half = {}
			if _options.size() > 0:
				out.append({ "type": "confirm", "id": focus() })
			return out
		if not _half.is_empty():
			out.append_array(_move(int(_half["dir"])))
		_half = { "key": key, "dir": -1 if role == "prev" else 1, "at": _clock }
		return out
	if _leave == key:
		_hold_key = key
		_hold_since = _clock
		_hold_done = false
	if role == "prev":
		out.append_array(_move(-1))
	elif role == "next":
		out.append_array(_move(1))
	elif role == "confirm" and _options.size() > 0:
		out.append({ "type": "confirm", "id": focus() })
	elif role == "back" and _leave != key:
		out.append({ "type": "back" })
	return out


func _tick_ready(p: int) -> Array[Dictionary]:
	var out: Array[Dictionary] = []
	if _ticked.has(p):
		return out
	_ticked.append(p)
	out.append({ "type": "ready", "player": p })
	var all := true
	for s in seated():
		if not _ticked.has(s):
			all = false
	if all:
		out.append(_finish_ready(false))
	return out


func _finish_ready(forced: bool) -> Dictionary:
	_done = true
	return { "type": "allReady", "players": ticks(), "forced": forced }
