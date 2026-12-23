class_name Hud
extends Control
## Everything that is laid over the track: player cards in the corners, the lap and the time,
## the title, the track choice, the countdown, the podium. Drawn from the Flow, nothing is kept
## here except what animates. The pictures come from the Art texture; the words go to the
## Overlay above (see there why), in the language Strings shows.

const MARGIN := 22.0
const CARD := Vector2(340.0, 124.0)
const WAVE_S := 0.6
const PILL := Vector2(240.0, 68.0)
const OPTION := Vector2(560.0, 84.0)
const PLATE := Color(0.08, 0.11, 0.2, 0.78)
const SOFT := Color("c8d6f0")
const FEET: Array[String] = ["left", "right"]

var flow: Flow
var font: Font
var art: Art
var overlay: Overlay
var banner_key := ""
var banner_t := 0.0
var clock := 0.0
var paused := false
var view := Vector2(1920.0, 1080.0)


func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	set_anchors_preset(Control.PRESET_FULL_RECT)
	overlay = Overlay.new()
	overlay.font = font
	add_child(overlay)


func show_banner(key: String, seconds: float) -> void:
	banner_key = key
	banner_t = seconds


func tick(dt: float) -> void:
	clock += dt
	banner_t = maxf(0.0, banner_t - dt)
	queue_redraw()


func _draw() -> void:
	overlay.clear()
	overlay.queue_redraw()
	if flow == null or font == null or art == null or art.texture == null:
		return
	view = get_viewport_rect().size
	var s := flow.state
	if s == Flow.S.SELECT:
		art.rect(self, Rect2(Vector2.ZERO, view), Color(0.05, 0.08, 0.16, 0.62))
		_select()
	elif s == Flow.S.PODIUM:
		art.rect(self, Rect2(Vector2.ZERO, view), Color(0.05, 0.08, 0.16, 0.82))
		_podium()
	else:
		_cards()
		match s:
			Flow.S.TITLE:
				_title()
			Flow.S.GRID:
				_grid()
			Flow.S.COUNT:
				_count()
			Flow.S.RACE:
				_race()
			Flow.S.FINISH:
				_big(Strings.t("finish"), Color("ffd84a"))
	if s in [Flow.S.TITLE, Flow.S.SELECT, Flow.S.GRID, Flow.S.PODIUM]:
		_hint_strip()
		if flow.menu.changed() and flow.menu.captain >= 0:
			# Under the title's plate, which reaches down to 300; the other screens have room higher up.
			var y := 350.0 if s == Flow.S.TITLE else 262.0
			_text(Strings.t("captain_now") % flow.captain_number(), Vector2(view.x * 0.5, y), 56, Color("ffd84a"), 1, Look.INK, 8, view.x - 200.0)
	if banner_t > 0.0 and s != Flow.S.FINISH:
		_big(Strings.t(banner_key), Color("ffd84a"), minf(1.0, banner_t * 3.0))
	if paused:
		var words: Array[Array] = [[Strings.t("paused"), view * 0.5, 110, Color.WHITE, 1, Look.INK, 10]]
		overlay.veil(Color(0.05, 0.08, 0.16, 0.7), words)


## The steps the screen asks for now, read from what _draw puts up, for the simulated players of
## `mpstudio playtest --play` (window.__probe().shown): { "player", "key" }, without a key when the
## words name no tile. Only a player's own card names a foot; the pair in the middle of the title
## shows everyone how the feet take turns.
func prompts() -> Array[Dictionary]:
	var out: Array[Dictionary] = []
	if paused:
		return out
	var seated := flow.menu.seated()
	match flow.state:
		Flow.S.TITLE:
			for seat in seated:
				if not flow.menu.ticks().has(seat):
					out.append({ "player": seat })
		Flow.S.SELECT, Flow.S.PODIUM:
			if flow.menu.idle_hint():
				return out
			if flow.menu.captain < 0:
				for seat in seated:
					out.append({ "player": seat })
			for item in flow.hint_items():
				if item["key"] is Array:
					for key in item["key"]:
						out.append({ "player": flow.menu.captain, "key": key })
		_:
			for seat in seated:
				var r := flow.sim.racers[seat]
				if _says_wake(r):
					out.append({ "player": seat })
				elif _cues(r):
					out.append({ "player": seat, "key": FEET[_lit_foot(r)] })
	return out


## The foot a cue lights: on a player's card the one to step next, the other than their last stroke.
## Before any stroke, and for the pair on the title, which is nobody's, the feet take turns by the clock.
func _lit_foot(r: Racer = null) -> int:
	return int(clock / 0.6) % 2 if r == null or r.last_foot < 0 else 1 - r.last_foot


func _says_wake(r: Racer) -> bool:
	return not r.awake and flow.state != Flow.S.TITLE


func _cues(r: Racer) -> bool:
	if flow.state == Flow.S.RACE:
		return r.awake and not r.finished and r.idle_t >= Flow.REMIND_AFTER
	return flow.state in [Flow.S.GRID, Flow.S.COUNT] and r.strokes < Flow.GRID_READY_STROKES


# A line of words, set smaller when it would be wider than `max_w`.
func _text(value: String, at: Vector2, size: int, color: Color, align := 1, outline := Color(0, 0, 0, 0), outline_size := 0, max_w := 0.0) -> void:
	if max_w > 0.0:
		var w := _text_width(value, size)
		if w > max_w:
			var k := max_w / w
			size = maxi(8, int(floor(float(size) * k)))
			outline_size = int(round(float(outline_size) * k))
	overlay.add_text(value, at, size, color, align, outline, outline_size)


func _plate(rect: Rect2, fill := PLATE, edge := Color(1, 1, 1, 0.16)) -> void:
	art.plate(self, rect, 22.0, fill, edge, 3.0)


func _big(words: String, color: Color, alpha := 1.0) -> void:
	var c := view * 0.5 + Vector2(0, -40)
	_text(words, c, 150, Color(color, color.a * alpha), 1, Color(Look.INK, alpha), 14, view.x - 160.0)


# ------------------------------------------------------------------ player cards

func _card_origin(seat: int) -> Vector2:
	match seat:
		0:
			return Vector2(MARGIN, MARGIN)
		1:
			return Vector2(view.x - MARGIN - CARD.x, MARGIN)
		2:
			return Vector2(view.x - MARGIN - CARD.x, view.y - MARGIN - CARD.y)
	return Vector2(MARGIN, view.y - MARGIN - CARD.y)


func _cards() -> void:
	var sim := flow.sim
	if sim == null:
		return
	for r in sim.racers:
		_card(r)


func _card(r: Racer) -> void:
	var o := _card_origin(r.group)
	var color := Look.COLORS[r.group]
	_plate(Rect2(o, CARD), Color(0.08, 0.11, 0.2, 0.8), color)
	art.plate(self, Rect2(o, Vector2(14, CARD.y)), 7.0, color)
	art.shape(self, r.group, o + Vector2(62, 46), 25.0, color, Look.INK, 5.0)
	_text("%dP" % (r.group + 1), o + Vector2(62, 98), 34, Color.WHITE)
	if flow.menu.show_marker() and flow.menu.captain == r.seat:
		art.sprite(self, "crown", o + Vector2(40.0, 1.0))
	if flow.state in [Flow.S.TITLE, Flow.S.GRID] and flow.menu.ticks().has(r.seat):
		art.sprite(self, "tick", o + Vector2(CARD.x - 36.0, 30.0))
	if _says_wake(r):
		_text(Strings.t("wake"), o + Vector2(228, 64), 34, Color.WHITE, 1, Look.INK, 5, CARD.x - 120.0)
		return
	var foot := _lit_foot(r) if _cues(r) else -1
	for i in 2:
		var pad := Rect2(o + Vector2(118 + i * 98, 14), Vector2(86, 62))
		var lit: bool = r.held[i]
		var cue := foot == i
		var fill := Color("ffe45c") if lit else (Color(1, 1, 1, 0.88) if cue else Color(1, 1, 1, 0.16))
		art.plate(self, pad, 14.0, fill, color if cue or lit else Color(1, 1, 1, 0.3), 4.0)
		var ink := Look.INK if (lit or cue) else Color(1, 1, 1, 0.9)
		_text(Strings.t("left") if i == 0 else Strings.t("right"), pad.position + Vector2(43, 31), 38, ink)
	# speed bar and status
	var bar := Rect2(o + Vector2(118, 94), Vector2(184, 14))
	art.plate(self, bar, 7.0, Color(1, 1, 1, 0.16))
	var fill_w := bar.size.x * clampf(r.v / (RaceSim.V_MAX * 1.2), 0.0, 1.0)
	if fill_w > 4.0:
		art.plate(self, Rect2(bar.position, Vector2(fill_w, bar.size.y)), 7.0, Color("ff8a3d") if r.boost_t > 0.0 else color)
	if r.shield:
		art.disc(self, o + Vector2(CARD.x - 20, 26), 11.0, Color(0.6, 0.92, 1.0, 0.9))
		art.ring(self, o + Vector2(CARD.x - 20, 26), 11.0, 3.0, Color.WHITE)
	if r.boost_t > 0.0:
		art.sprite(self, "pointer", o + Vector2(CARD.x - 14, 60), Vector2(0.9, -1.25), Color("ffb02e"))


# ------------------------------------------------------------------ screens

func _title() -> void:
	var w := minf(1100.0, view.x - 760.0)
	var plate := Rect2(Vector2(view.x * 0.5 - w * 0.5, 30), Vector2(w, 270))
	_plate(plate, Color(0.08, 0.11, 0.2, 0.86), Color("ffd84a"))
	_text(Strings.t("title"), plate.position + Vector2(w * 0.5, 108), 128, Color("fff7d6"), 1, Look.INK, 12, w - 70.0)
	_text(Strings.t("title_sub"), plate.position + Vector2(w * 0.5, 218), 48, Color("ffd84a"), 1, Look.INK, 6, w - 70.0)
	_foot_demo(Vector2(view.x * 0.5, view.y * 0.5 - 90.0))
	_text(Strings.t("title_hint"), Vector2(view.x * 0.5, view.y * 0.5 + 22.0), 52, Color.WHITE, 1, Look.INK, 8, view.x - 840.0)


func _foot_demo(c: Vector2) -> void:
	var step := _lit_foot()
	for i in 2:
		var pad := Rect2(c + Vector2(-130 + i * 140, -42), Vector2(120, 84))
		var on := step == i
		art.plate(self, pad, 20.0, Color("ffe45c") if on else Color(1, 1, 1, 0.3), Color.WHITE, 4.0)
		_text(Strings.t("left") if i == 0 else Strings.t("right"), pad.position + Vector2(60, 40), 60, Look.INK if on else Color.WHITE)


func _grid() -> void:
	var top := Vector2(view.x * 0.5, 66.0)
	var wide := 1040.0
	_plate(Rect2(top + Vector2(-wide * 0.5, -46), Vector2(wide, 150)), Color(0.08, 0.11, 0.2, 0.82))
	_text(Strings.t("warm"), top + Vector2(0, -2), 52, Color.WHITE, 1, Look.INK, 6, wide - 60.0)
	_text(Strings.t("warm_lane"), top + Vector2(0, 58), 38, Color("ffe45c"), 1, Color(0, 0, 0, 0), 0, wide - 60.0)
	if flow.state == Flow.S.GRID:
		_legend()
	var left := clampf(Flow.GRID_MAX - flow.t, 0.0, Flow.GRID_MAX)
	if left < 3.0 and flow.sim.awake_count() > 0:
		overlay.add_arc(Vector2(view.x * 0.5 + 560.0, view.y - 168.0), 34.0, -PI / 2.0, -PI / 2.0 + TAU * (1.0 - left / 3.0), Color("ffd84a"), 8.0)


func _legend() -> void:
	var y := view.y - 168.0
	var kinds := ["zip", "bubble", "puddle"]
	var tints: Array[Color] = [Color("ffd23f"), Color(0.55, 0.9, 1.0), Color("b45ae6")]
	for i in 3:
		var x := view.x * 0.5 + (i - 1) * 330.0
		_plate(Rect2(Vector2(x - 150, y - 36), Vector2(300, 72)), Color(0.08, 0.11, 0.2, 0.8))
		if i == 0:
			art.plate(self, Rect2(Vector2(x - 130, y - 18), Vector2(40, 36)), 8.0, tints[i], Color("b57a00"), 2.0)
		else:
			art.disc(self, Vector2(x - 110, y), 19.0, tints[i])
			art.ring(self, Vector2(x - 110, y), 19.0, 3.0, Color.WHITE)
		_text(Strings.t(kinds[i]), Vector2(x - 78, y), 32, Color.WHITE, 0, Color(0, 0, 0, 0), 0, 212.0)


func _count() -> void:
	var n := 3 - int(floor(flow.t))
	if n < 1:
		return
	var k := fposmod(flow.t, 1.0)
	var s := 1.0 + 0.35 * pow(1.0 - k, 3.0)
	var c := Vector2(view.x * 0.5, 204.0)
	art.disc(self, c, 112.0 * s, Color(0.08, 0.11, 0.2, 0.78))
	art.ring(self, c, 112.0 * s, 8.0, Color("ffd84a"))
	_text(str(n), c, int(170.0 * s), Color.WHITE, 1, Look.INK, 12)


func _race() -> void:
	var sim := flow.sim
	var lead_lap := 0
	for r in sim.racers:
		if r.awake:
			lead_lap = maxi(lead_lap, mini(r.lap, sim.laps - 1))
	var top := Vector2(view.x * 0.5, 40.0)
	_plate(Rect2(top + Vector2(-250, -26), Vector2(500, 72)), PLATE)
	_text(Strings.t("lap") % [lead_lap + 1, sim.laps], top + Vector2(-110, 10), 40, Color.WHITE, 1, Color(0, 0, 0, 0), 0, 250.0)
	_text(Strings.clock(sim.time), top + Vector2(130, 10), 40, Color("ffe45c"))
	if flow.t < 1.1:
		_big(Strings.t("go"), Color("7dff9a"), clampf((1.1 - flow.t) * 2.0, 0.0, 1.0))


func _select() -> void:
	var c := view * 0.5
	_text(Strings.t("pick"), Vector2(c.x, 126), 96, Color.WHITE, 1, Look.INK, 10, view.x - 200.0)
	for i in TrackData.IDS.size():
		_track_card(i, Vector2(c.x + (i - 1) * 580.0, c.y + 20.0), i == flow.choice)
	_seat_row(view.y - 174.0)


# The seat's colour is the captain's colour on the focused card, so the crown and the frame agree.
func _captain_colour() -> Color:
	if flow.menu.show_marker():
		return Look.COLORS[flow.menu.group_of(flow.menu.captain) % Look.COLORS.size()]
	return Color("ffd84a")


func _track_card(i: int, center: Vector2, picked: bool) -> void:
	var id := TrackData.IDS[i]
	var theme: Dictionary = Look.THEMES[id]
	var k := 1.08 + 0.015 * sin(clock * 5.0) if picked else 0.92
	var half := Vector2(250.0, 250.0) * k
	var rect := Rect2(center - half, half * 2.0)
	var edge := _captain_colour() if picked else Color(1, 1, 1, 0.3)
	art.plate(self, rect, 30.0, theme["ground"], edge, 10.0 if picked else 4.0)
	art.sprite(self, "preview_%s" % id, center + Vector2(0, -92.0 * k), k)
	art.plate(self, Rect2(center + Vector2(-half.x + 12, 40.0 * k), Vector2(half.x * 2.0 - 24, half.y - 52.0 * k)), 22.0, Color(0.08, 0.11, 0.2, 0.86))
	_text(Strings.t(id), center + Vector2(0, 108.0 * k), int(64 * k), Color.WHITE, 1, Look.INK, 6, (half.x * 2.0 - 60.0))
	_text(Strings.t(id + "_note"), center + Vector2(0, 182.0 * k), int(36 * k), Color("ffd84a"), 1, Color(0, 0, 0, 0), 0, (half.x * 2.0 - 60.0))
	if picked and flow.menu.show_marker():
		_captain_tag(rect.position + Vector2(18.0, 18.0), flow.menu.captain)


func _podium() -> void:
	var c := view * 0.5
	_text(Strings.t("podium"), Vector2(c.x, 96), 96, Color("ffd84a"), 1, Look.INK, 10, view.x - 200.0)
	var base_y := c.y + 165.0
	var heights: Array[float] = [250.0, 190.0, 140.0, 96.0]
	var order := [1, 0, 2, 3]
	var metals: Array[Color] = [Color("ffcc2e"), Color("d6dde6"), Color("e39a5a"), Color("8fb6dc")]
	for slot in 4:
		var place: int = order[slot]
		if place >= flow.results.size():
			continue
		var res: Dictionary = flow.results[place]
		var x := c.x + (slot - 1.5) * 330.0
		var h := heights[place]
		var block := Rect2(Vector2(x - 150, base_y - h), Vector2(300, h + 40))
		art.plate(self, block, 18.0, metals[place].darkened(0.1), Look.INK, 5.0)
		art.plate(self, Rect2(block.position, Vector2(300, 34)), 18.0, metals[place])
		# The low blocks have less room under their top edge than the number is tall.
		var room := h + 6.0
		_text(str(place + 1), block.position + Vector2(150, minf(96.0, 34.0 + room * 0.5)), mini(100, int(room * 0.75)), Look.INK)
		var seat: int = res["group"]
		var awake: bool = res["awake"]
		var bob := absf(sin(clock * 3.0 + float(place))) * 10.0 if place == 0 and awake else 0.0
		if awake:
			KartArt.draw(self, art, seat, { "phase": clock * 6.0 * (1.0 if place < 3 else 0.0), "held": [false, false], "time": clock }, 1.9, Vector2(x, base_y - h - 78.0 - bob), -PI / 2.0)
			art.shape(self, seat, Vector2(x, base_y - h - 190.0 - bob), 26.0, Look.COLORS[seat], Look.INK, 5.0)
			var t: float = res["time"]
			var label := Strings.clock(t) if res["finished"] else "—"
			_text(label, Vector2(x, base_y + 70.0), 38, Color.WHITE, 1, Look.INK, 6)
		else:
			_text(Strings.t("absent"), Vector2(x, base_y - h - 30.0), 32, Color(1, 1, 1, 0.6), 1, Color(0, 0, 0, 0), 0, 290.0)
	_seat_row(view.y - 250.0)
	if flow.t >= Flow.PODIUM_PROMPT:
		var ids := flow.menu.options()
		for i in ids.size():
			_option(i, ids[i])


func podium_rect(i: int) -> Rect2:
	var y := view.y - 190.0
	return Rect2(Vector2(view.x * 0.5 - OPTION.x - 20.0 + float(i) * (OPTION.x + 40.0), y), OPTION)


func _option(i: int, id: String) -> void:
	var r := podium_rect(i)
	var focused: bool = flow.menu.focus() == id
	var colour := _captain_colour()
	var key := "race_again" if id == Flow.OPT_AGAIN else "pick_again"
	_plate(r, Color(0.14, 0.2, 0.36, 0.95) if focused else Color(0.08, 0.11, 0.2, 0.85), colour if focused else Color(1, 1, 1, 0.3))
	if focused:
		art.plate(self, r.grow(4.0), 26.0, Color(0, 0, 0, 0), colour, 6.0)
	var inset := 170.0 if focused and flow.menu.show_marker() else 30.0
	_text(Strings.t(key), r.position + Vector2(inset + (r.size.x - inset - 30.0) * 0.5, 42.0), 40, Color.WHITE, 1, Color(0, 0, 0, 0), 0, r.size.x - inset - 30.0)
	if focused and flow.menu.show_marker():
		_captain_tag(r.position + Vector2(14.0, 14.0), flow.menu.captain)


func track_rect(i: int) -> Rect2:
	var c := view * 0.5
	return Rect2(Vector2(c.x + (i - 1) * 580.0 - 250.0, c.y + 20.0 - 250.0), Vector2(500.0, 500.0))


func pill_rect(slot: int, count: int, y: float) -> Rect2:
	var total := PILL.x * float(count) + 20.0 * float(count - 1)
	return Rect2(Vector2(view.x * 0.5 - total * 0.5 + float(slot) * (PILL.x + 20.0), y - PILL.y * 0.5), PILL)


## What a touch at `at` lands on: an option, a seat's badge, or nothing.
func hit(at: Vector2) -> Dictionary:
	var s := flow.state
	if s == Flow.S.SELECT:
		for i in TrackData.IDS.size():
			if track_rect(i).has_point(at):
				return { "kind": "option", "id": TrackData.IDS[i] }
	elif s == Flow.S.PODIUM and flow.t >= Flow.PODIUM_PROMPT:
		var ids := flow.menu.options()
		for i in ids.size():
			if podium_rect(i).has_point(at):
				return { "kind": "option", "id": ids[i] }
	if s in [Flow.S.SELECT, Flow.S.PODIUM]:
		var seated := flow.menu.seated()
		var y := view.y - 174.0 if s == Flow.S.SELECT else view.y - 250.0
		for slot in seated.size():
			if pill_rect(slot, seated.size(), y).has_point(at):
				return { "kind": "seat", "seat": seated[slot] }
	elif s in [Flow.S.TITLE, Flow.S.GRID]:
		return { "kind": "page", "id": "" }
	return {}


# The captain's mark: a crown and the seat number in the seat's colour. The number is always
# printed, so colour alone never says who it is.
func _captain_tag(at: Vector2, player: int) -> void:
	var seat := flow.menu.group_of(player)
	var colour := Look.COLORS[seat]
	art.plate(self, Rect2(at, Vector2(138.0, 54.0)), 27.0, colour, Look.INK, 4.0)
	art.sprite(self, "crown", at + Vector2(16.0, 15.0))
	_text(str(seat + 1), at + Vector2(98.0, 28.0), 38, Color.WHITE, 1, Look.INK, 7)


## One pill per seated player (shape, number, kart; a crown on the captain). A step by a player
## who does not lead the menu makes the pill hop.
func _seat_row(y: float) -> void:
	var seated := flow.menu.seated()
	for slot in seated.size():
		var seat: int = seated[slot]
		var r := pill_rect(slot, seated.size(), y)
		var since: float = flow.clock - float(flow.waves.get(seat, -10.0))
		if since < WAVE_S:
			r.position.y -= 26.0 * absf(sin(since / WAVE_S * PI))
		var look := flow.menu.group_of(seat)
		var colour := Look.COLORS[look]
		_plate(r, Color(0.08, 0.11, 0.2, 0.86), colour)
		art.shape(self, look, r.position + Vector2(34.0, r.size.y * 0.5), 19.0, colour, Look.INK, 4.0)
		_text(str(look + 1), r.position + Vector2(84.0, r.size.y * 0.5), 38, Color.WHITE)
		KartArt.draw(self, art, look, { "phase": 0.0, "held": [false, false], "time": clock }, 0.95, r.position + Vector2(140.0, r.size.y * 0.5), 0.0)
		if flow.menu.show_marker() and flow.menu.captain == seat:
			art.sprite(self, "crown", r.position + Vector2(182.0, 20.0))


# The hint bar sits in the same place on every menu screen, between the corner cards. Each entry
# is the captain's own tiles with the ones to step lit and the word beside them, so nobody has to
# read a cell number.
func _hint_strip() -> void:
	var r := Rect2(view.x * 0.5 - 580.0, view.y - 98.0, 1160.0, 84.0)
	_plate(r, Color(0.03, 0.04, 0.09, 0.92), Color(1, 1, 1, 0.22))
	var row := flow.hint_items()
	const SIZE := 38
	const GAP := 44.0
	const TILE_GAP := 12.0
	var widths: Array[float] = []
	var total := 0.0
	for item in row:
		var w := _text_width(_hint_word(item), SIZE)
		var g: Dictionary = item["glyph"]
		if not g.is_empty():
			w += float(g["cols"]) * _hint_tile(g) + TILE_GAP
		widths.append(w)
		total += w
	total += GAP * maxf(0.0, float(row.size() - 1))
	# A long sentence (the ready pages, other languages) is set smaller to stay inside the bar.
	var k := minf(1.0, (r.size.x - 40.0) / maxf(total, 1.0))
	var x := r.position.x + (r.size.x - total * k) * 0.5
	var lit := _captain_colour()
	var mid := r.position.y + r.size.y * 0.5
	for i in row.size():
		var item: Dictionary = row[i]
		var g: Dictionary = item["glyph"]
		var words_x := x
		if not g.is_empty():
			var tile := _hint_tile(g) * k
			var top := mid - float(g["rows"]) * tile * 0.5
			if g["home"] != null:
				var home: Vector2 = Vector2(g["home"])
				art.rect(self, Rect2(x + home.x * tile + 2.0, top + home.y * tile + 2.0, tile - 4.0, tile - 4.0), Color(1, 1, 1, 0.12))
			for t in g["tiles"]:
				var cell := Rect2(x + float(t["x"]) * tile + 2.0, top + float(t["y"]) * tile + 2.0, tile - 4.0, tile - 4.0)
				if t["lit"]:
					art.rect(self, cell, lit)
				else:
					art.frame(self, cell, Color(1, 1, 1, 0.5), 3.0)
			words_x += float(g["cols"]) * tile + TILE_GAP * k
		var align := 0 if not g.is_empty() else 1
		var at_x := words_x if align == 0 else x + widths[i] * k * 0.5
		_text(_hint_word(item), Vector2(at_x, mid), int(floor(float(SIZE) * k)), Color.WHITE, align)
		x += (widths[i] + GAP) * k


# Beside a glyph the short word is enough, except for tiles stepped together, whose word alone
# would not say "together". Without a glyph the whole sentence stands.
func _hint_word(item: Dictionary) -> String:
	if item["glyph"].is_empty() or item["key"] is Array:
		return str(item["text"])
	return str(item["word"])


func _hint_tile(g: Dictionary) -> float:
	return 64.0 / maxf(float(g["rows"]), 2.0)


func _text_width(value: String, size: int) -> float:
	return font.get_string_size(value, HORIZONTAL_ALIGNMENT_LEFT, -1, size).x


# ------------------------------------------------------------------ the track choice's pictures

## The extent of a track's small map on its card (paint_preview), at the card's resting size.
static func preview_box(id: String) -> Rect2:
	var fit := _preview_fit(TrackData.make(id))
	var half: Vector2 = fit["size"] * 0.5 + Vector2(22.0, 22.0)
	return Rect2(-half, half * 2.0)


static func _preview_fit(map: TrackData) -> Dictionary:
	var lo := Vector2(1.0e9, 1.0e9)
	var hi := Vector2(-1.0e9, -1.0e9)
	for p in map.points:
		lo = lo.min(p)
		hi = hi.max(p)
	var fit := minf(420.0 / (hi.x - lo.x), 190.0 / (hi.y - lo.y))
	return { "fit": fit, "origin": -(lo + hi) * 0.5 * fit, "size": (hi - lo) * fit }


## A track's loop and its start, centred on the origin, for the Art texture.
static func paint_preview(ci: CanvasItem, id: String) -> void:
	var map := TrackData.make(id)
	var theme: Dictionary = Look.THEMES[id]
	var f := _preview_fit(map)
	var fit: float = f["fit"]
	var origin: Vector2 = f["origin"]
	var pts := PackedVector2Array()
	for j in range(0, map.count, 3):
		pts.append(origin + map.points[j] * fit)
	pts.append(pts[0])
	ci.draw_polyline(pts, theme["edge"], 40.0, true)
	ci.draw_polyline(pts, theme["road"], 31.0, true)
	var start := origin + map.pos_at(0.0) * fit
	ci.draw_circle(start, 10.0, Color.WHITE, true, -1.0, true)
	ci.draw_circle(start, 6.0, Look.INK, true, -1.0, true)
