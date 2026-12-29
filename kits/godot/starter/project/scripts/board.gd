extends Node2D
## The picture: a 3x3 board, the target cell lit, and the title and results menus. It owns a Rules
## and a MatMenu and draws what they say. Title and results are menus: the captain (the one the app
## names, else the first player to step) runs them with their feet, anyone can also touch an option.
## Play is not a menu: every player's steps count there. Replace the drawing, keep the habits: input
## only through MP, state mirrored with MP.publish, MP.ready_to_play() once the first frame exists.

## The picture is drawn for this size. A screen of another shape shows more, at the sides or above and
## below (window/stretch/aspect "expand"): _centre keeps the picture in its middle, and what has to
## reach its edges is drawn on _screen().
const STAGE := Vector2(1920.0, 1080.0)
const SIZE := 200.0
const GAP := 24.0
const FLASH_MS := 350.0
const WAVE_MS := 600.0
const ROUNDS_MS := { "normal": 30000.0, "short": 15000.0 }
const PAGES := {
	"title": { "options": ["normal", "short"], "subtitle": "Step to pick a round", "labels": { "normal": "Normal round, 30 s", "short": "Short round, 15 s" } },
	"results": { "options": ["again", "title"], "subtitle": "", "labels": { "again": "Play again", "title": "Back to the title" } },
}
## The same list as "languages" in game.json, which the web build cannot read. The menu speaks one of
## these, so it never differs from the text above it: write PAGES in a language before you add it.
const LANGUAGES := ["en"]
const INK := Color("#0b0d14")
const OPTION_W := 1000.0
const OPTION_H := 120.0
const OPTION_TOP := 400.0
const HINT_PX := 40
const HINT_H := 90.0
const OPTION_STEP := 150.0

var _rules := Rules.new(1)
var _menu: MatMenu
var _page := "title"
var _round_ms: float = ROUNDS_MS["normal"]
var _clock := 0.0
var _flash: Dictionary = {}
var _waves: Dictionary = {}
var _announced := false
var _box := StyleBoxFlat.new()


## The menu language: the host's or the locale's when LANGUAGES has it, else the first of LANGUAGES.
## The default font has no Chinese or Japanese glyphs and the web build has no system fonts, so a
## language the font cannot draw stays English until the game bundles a font that has it.
func _menu_lang() -> String:
	var picked := MatMenu.pick_lang(MP.language())
	var declared := LANGUAGES.map(func(tag: String) -> String: return MatMenu.pick_lang(tag))
	if not declared.has(picked):
		picked = declared[0]
	var sample: String = MatMenu.WORDS[picked]["ready"]
	for i in sample.length():
		if not ThemeDB.fallback_font.has_char(sample.unicode_at(i)):
			return "en"
	return picked


func _ready() -> void:
	_menu = MatMenu.new(MatMenu.preset_seats(MP.layout_id(), MP.seated_players(), MP.groups_by_player()), PAGES["title"]["options"])
	_menu.groups = MP.groups_by_player()
	_menu.lang = _menu_lang()
	_menu.host_captain(MP.captain())
	_centre()
	get_viewport().size_changed.connect(_centre)
	if MP.attract():
		_start_round(ROUNDS_MS["short"])
	else:
		MP.set_route("menu")
	Save.changed.connect(queue_redraw)
	MP.stepped.connect(_on_stepped)
	MP.released.connect(_on_released)
	MP.host_paused.connect(_on_paused)
	MP.host_resumed.connect(_on_resumed)
	MP.captain_changed.connect(_on_captain_changed)


func _centre() -> void:
	position = (get_viewport_rect().size - STAGE) / 2.0


func _screen() -> Rect2:
	return Rect2(-position, get_viewport_rect().size)


func _show(next: String) -> void:
	_page = next
	if next == "play":
		MP.set_route("game")
		return
	MP.set_route("menu")
	_menu.set_page(PAGES[next]["options"])


func _start_round(ms: float) -> void:
	_round_ms = ms
	_rules.start(ms)
	_show("play")


func _choose(id: String) -> void:
	if _page == "title":
		_start_round(ROUNDS_MS[id])
	elif id == "again":
		_start_round(_round_ms)
	else:
		_rules.reset()
		_show("title")


func _act(events: Array[Dictionary]) -> void:
	for e in events:
		match e["type"]:
			"wave":
				_waves[e["player"]] = _clock
			"confirm":
				_choose(e["id"])
			"back":
				if _page == "results":
					_rules.reset()
					_show("title")
			"leave":
				MP.exit_game()


func _on_stepped(player: int, key: String, cell: int, _t: float, _strength: float) -> void:
	if cell == 5:
		return
	if _page != "play":
		_flash[cell] = { "at": _clock, "good": true }
		_act(_menu.feed({ "type": "down", "player": player, "key": key }))
		return
	var outcome := _rules.step(cell)
	if outcome != "":
		_flash[cell] = { "at": _clock, "good": outcome != "miss" }


func _on_released(player: int, key: String, _cell: int, _t: float) -> void:
	if _page != "play":
		_act(_menu.feed({ "type": "up", "player": player, "key": key }))


# While the host has the game paused no events arrive and _process does not run; the engine
# clock below only advances in _process, so the round does not lose time.
func _on_paused() -> void:
	get_tree().paused = true


func _on_resumed() -> void:
	get_tree().paused = false


# The app changes the captain while the game is paused, when _process does not redraw or publish.
func _on_captain_changed(player: int) -> void:
	_act(_menu.host_captain(player))
	_publish()
	queue_redraw()


func _unhandled_input(event: InputEvent) -> void:
	if _page == "play" or not (event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT):
		return
	var at := get_local_mouse_position()
	for i in _menu.options().size():
		if _option_rect(i).has_point(at):
			_act(_menu.pointer(_menu.options()[i]))
			return
	for p in _menu.seated():
		if _badge_rect(p).has_point(at):
			_act(_menu.set_captain(p))
			return


func _process(delta: float) -> void:
	_clock += delta * 1000.0
	_rules.tick(_clock)
	if _page != "play":
		_act(_menu.tick(delta * 1000.0))
	elif _rules.mode == "over":
		# A game that shows itself goes on, one short round after another.
		if MP.attract():
			_start_round(_round_ms)
		else:
			Save.round_finished(_rules.score)
			_show("results")
	_publish()
	queue_redraw()
	if not _announced:
		_announced = true
		# Wait for the first draw before telling the host the game is ready.
		await RenderingServer.frame_post_draw
		MP.ready_to_play()


func _publish() -> void:
	MP.publish({ "state": _page, "score": _rules.score, "captain": _menu.captain, "next": JSON.stringify(_next_steps()) })


## The steps that would help now, for who plays by them: the simulated players of `playtest --play`,
## and the one on the mat while the game shows itself. As text, because only plain values cross.
func _next_steps() -> Array:
	if _page == "results":
		return []
	if _page == "play":
		return [{ "cell": _rules.target }]
	if _menu.captain < 0:
		return MP.seated_players().map(func(p: int) -> Dictionary: return { "player": p })
	var roles := _menu.roles()
	var keys: Array = [roles["confirm"]] if roles.has("confirm") else [roles["prev"], roles["next"]]
	return keys.map(func(key: String) -> Dictionary: return { "player": _menu.captain, "key": key })


func _option_rect(i: int) -> Rect2:
	return Rect2((1920.0 - OPTION_W) / 2.0, OPTION_TOP + OPTION_STEP * i, OPTION_W, OPTION_H)


func _badge_rect(p: int) -> Rect2:
	var seated := _menu.seated()
	var width := 220.0
	var left := (1920.0 - (width + 20.0) * seated.size()) / 2.0
	return Rect2(left + (width + 20.0) * seated.find(p), 760.0, width, 84.0)


func _draw() -> void:
	var left := (1920.0 - (3.0 * SIZE + 2.0 * GAP)) / 2.0
	var top := (1080.0 - (3.0 * SIZE + 2.0 * GAP)) / 2.0 + 40.0
	for cell in range(1, 10):
		var x := left + float((cell - 1) % 3) * (SIZE + GAP)
		var y := top + floorf((cell - 1) / 3.0) * (SIZE + GAP)
		var color := Color(0.12, 0.23, 0.36)
		if _rules.mode == "play" and cell == _rules.target:
			color = Color(1.0, 0.82, 0.25)
		if _flash.has(cell):
			var k := 1.0 - (_clock - float(_flash[cell]["at"])) / FLASH_MS
			if k > 0.0:
				color = color.lerp(Color(1.0, 1.0, 1.0) if _flash[cell]["good"] else Color(1.0, 0.36, 0.45), k)
		draw_rect(Rect2(x, y, SIZE, SIZE), color)
	if _page == "play":
		var line := "Score %d     Time %d" % [_rules.score, ceili(_rules.remaining_ms() / 1000.0)]
		draw_string(ThemeDB.fallback_font, Vector2(0.0, 150.0), line, HORIZONTAL_ALIGNMENT_CENTER, 1920.0, 64, Color(0.91, 0.93, 0.97))
		return
	_draw_menu()


func _draw_menu() -> void:
	var font := ThemeDB.fallback_font
	var ink := Color(0.95, 0.96, 0.98)
	var screen := _screen()
	draw_rect(screen, Color(0.043, 0.051, 0.078, 0.8))
	var heading: String = str(ProjectSettings.get_setting("application/config/name")) if _page == "title" else "Round over"
	var subtitle: String = str(PAGES[_page]["subtitle"])
	if _page == "results":
		subtitle = "Score %d     %s" % [_rules.score, "New best!" if Save.improved else "Best %d" % Save.best()]
	elif Save.best() > 0:
		draw_string(font, Vector2(0.0, 370.0), "Best %d" % Save.best(), HORIZONTAL_ALIGNMENT_CENTER, 1920.0, 36, Color(1.0, 0.82, 0.25))
	draw_string(font, Vector2(0.0, 220.0), heading, HORIZONTAL_ALIGNMENT_CENTER, 1920.0, 96, ink)
	draw_string(font, Vector2(0.0, 310.0), subtitle, HORIZONTAL_ALIGNMENT_CENTER, 1920.0, 48, Color(0.77, 0.8, 0.88))
	var seat: Color = _menu.marker(maxi(_menu.captain, 0))["colour"]
	var ids := _menu.options()
	for i in ids.size():
		var rect := _option_rect(i)
		var focused: bool = ids[i] == _menu.focus() and _menu.mode == "choose"
		_draw_box(rect, Color("#26335a") if focused else Color("#1a2238"), seat if focused else Color("#3a4668"), 8.0 if focused else 5.0, 24)
		draw_string(font, Vector2(rect.position.x, rect.position.y + 78.0), str(PAGES[_page]["labels"][ids[i]]), HORIZONTAL_ALIGNMENT_CENTER, rect.size.x, 64, ink)
		if focused and _menu.show_marker():
			_draw_tag(Vector2(rect.position.x + 24.0, rect.position.y + 30.0), _menu.captain)
	if _menu.show_marker() or _menu.mode == "ready":
		for p in _menu.seated():
			_draw_badge(p)
	if _menu.changed() and _menu.captain >= 0:
		draw_string(font, Vector2(0.0, 700.0), "Captain is now %d" % _menu.marker(_menu.captain)["number"], HORIZONTAL_ALIGNMENT_CENTER, 1920.0, 44, Color("#ffd23f"))
	var bar := Rect2(screen.position.x, screen.end.y - HINT_H, screen.size.x, HINT_H)
	draw_rect(bar, Color("#05070d"))
	draw_rect(Rect2(bar.position, Vector2(bar.size.x, 4.0)), Color("#3a4668"))
	if _menu.hold_progress() > 0.0:
		draw_rect(Rect2(bar.position, Vector2(bar.size.x * _menu.hold_progress(), 8.0)), Color("#ff5d73"))
	var line := bar.position.y + 62.0
	if _menu.idle_hint():
		draw_string(font, Vector2(0.0, line), _menu.idle_text(), HORIZONTAL_ALIGNMENT_CENTER, 1920.0, 40, ink)
	else:
		_draw_hint(_menu.hint_items(), line, seat, ink)


## Each entry is the captain's own tiles with the one to step lit, then its word; the entries sit
## side by side, centred, with their words on `line`. An entry the glyph cannot place is words only.
func _draw_hint(items: Array[Dictionary], line: float, lit: Color, ink: Color) -> void:
	var font := ThemeDB.fallback_font
	const ENTRY_GAP := 36.0
	var total := 0.0
	for item in items:
		var g: Dictionary = item["glyph"]
		var word: String = item["word"] if not g.is_empty() else item["text"]
		var w := font.get_string_size(word, HORIZONTAL_ALIGNMENT_LEFT, -1, HINT_PX).x
		if not g.is_empty():
			w += float(g["cols"]) * _tile(g) + 12.0
		total += w
	total += ENTRY_GAP * maxf(0.0, items.size() - 1.0)
	var x := (1920.0 - total) / 2.0
	for i in items.size():
		var g: Dictionary = items[i]["glyph"]
		var word: String = items[i]["word"]
		if g.is_empty():
			word = items[i]["text"]
		else:
			var tile := _tile(g)
			var middle := line - (font.get_ascent(HINT_PX) - font.get_descent(HINT_PX)) / 2.0
			var top := middle - float(g["rows"]) * tile / 2.0
			var turn := float(g.get("turn", 0.0))
			if g["home"] != null:
				var h := Vector2(g["home"])
				_glyph_tile(Rect2(x + h.x * tile + 1.5, top + h.y * tile + 1.5, tile - 3.0, tile - 3.0), turn, Color(1, 1, 1, 0.12), true)
			for t in g["tiles"]:
				var r := Rect2(x + float(t["x"]) * tile + 1.5, top + float(t["y"]) * tile + 1.5, tile - 3.0, tile - 3.0)
				if t["lit"]:
					_glyph_tile(r, turn, lit, true)
				else:
					_glyph_tile(r, turn, Color(1, 1, 1, 0.5), false)
			x += float(g["cols"]) * tile + 12.0
		draw_string(font, Vector2(x, line), word, HORIZONTAL_ALIGNMENT_LEFT, -1, HINT_PX, ink)
		x += font.get_string_size(word, HORIZONTAL_ALIGNMENT_LEFT, -1, HINT_PX).x + ENTRY_GAP


## One tile of a glyph; a seat laid out by a pad-setup.json turns every tile by its piece's angle.
func _glyph_tile(r: Rect2, turn: float, colour: Color, filled: bool) -> void:
	if turn == 0.0:
		if filled:
			draw_rect(r, colour)
		else:
			draw_rect(r, colour, false, 3.0)
		return
	var corners := PackedVector2Array()
	for c in [Vector2(-0.5, -0.5), Vector2(0.5, -0.5), Vector2(0.5, 0.5), Vector2(-0.5, 0.5)]:
		corners.append(r.get_center() + (c * r.size).rotated(deg_to_rad(turn)))
	if filled:
		draw_colored_polygon(corners, colour)
	else:
		corners.append(corners[0])
		draw_polyline(corners, colour, 3.0)


## A three-row glyph stands 1.5 times the text size, read from a few metres; a one-row seat is
## capped at two rows' height so its tiles are not drawn huge.
func _tile(g: Dictionary) -> float:
	return 1.5 * HINT_PX / maxf(float(g["rows"]), 2.0)


func _draw_box(rect: Rect2, fill: Color, border: Color, border_width: float, radius: int) -> void:
	_box.bg_color = fill
	_box.border_color = border
	_box.set_border_width_all(int(border_width))
	_box.set_corner_radius_all(radius)
	draw_style_box(_box, rect)


# The captain's mark: a crown, the seat's shape and the seat number in the seat's colour. All three
# follow the mat group the captain stands on.
func _draw_tag(at: Vector2, player: int) -> void:
	var marker := _menu.marker(player)
	var colour: Color = marker["colour"]
	_draw_box(Rect2(at, Vector2(190.0, 60.0)), colour, colour, 0.0, 30)
	_draw_crown(at + Vector2(18.0, 14.0), 2.2, INK)
	_draw_shape(marker, at + Vector2(92.0, 30.0), 20.0, INK, colour)
	draw_string(ThemeDB.fallback_font, at + Vector2(122.0, 46.0), str(marker["number"]), HORIZONTAL_ALIGNMENT_LEFT, -1.0, 44, INK)


func _draw_shape(marker: Dictionary, centre: Vector2, radius: float, colour: Color, ground: Color) -> void:
	match marker["shape"]:
		"circle":
			draw_circle(centre, radius, colour)
		"square":
			draw_rect(Rect2(centre - Vector2(radius, radius) * 0.85, Vector2(radius, radius) * 1.7), colour)
		"triangle":
			draw_colored_polygon(PackedVector2Array([centre + Vector2(0.0, -radius), centre + Vector2(radius, radius * 0.85), centre + Vector2(-radius, radius * 0.85)]), colour)
		_:
			draw_colored_polygon(PackedVector2Array([centre + Vector2(0.0, -radius), centre + Vector2(radius, 0.0), centre + Vector2(0.0, radius), centre + Vector2(-radius, 0.0)]), colour)
	if marker["ring"]:
		draw_circle(centre, radius * 0.3, ground)


func _draw_crown(at: Vector2, scale_by: float, colour: Color) -> void:
	var points := PackedVector2Array()
	for point in [Vector2(2, 14), Vector2(1, 3), Vector2(7, 8), Vector2(12, 1), Vector2(17, 8), Vector2(23, 3), Vector2(22, 14)]:
		points.append(at + point * scale_by)
	draw_colored_polygon(points, colour)


func _draw_badge(p: int) -> void:
	var rect := _badge_rect(p)
	var marker := _menu.marker(p)
	var colour: Color = marker["colour"]
	var ticked := _menu.mode == "ready" and _menu.ticks().has(p)
	if _waves.has(p) and _clock - float(_waves[p]) < WAVE_MS:
		rect.position.y -= 14.0
	_draw_box(rect, colour if ticked else Color("#151b2e"), colour, 6.0, 42)
	var ink := INK if ticked else Color(0.95, 0.96, 0.98)
	var x := rect.position.x + 22.0
	if _menu.show_marker() and p == _menu.captain:
		_draw_crown(Vector2(x, rect.position.y + 24.0), 2.0, colour if not ticked else INK)
		x += 52.0
	else:
		x += 10.0
	_draw_shape(marker, Vector2(x + 18.0, rect.position.y + 42.0), 18.0, INK if ticked else colour, colour if ticked else Color("#151b2e"))
	draw_string(ThemeDB.fallback_font, Vector2(x + 46.0, rect.position.y + 58.0), str(marker["number"]) + (" ok" if ticked else ""), HORIZONTAL_ALIGNMENT_LEFT, -1.0, 44, ink)
