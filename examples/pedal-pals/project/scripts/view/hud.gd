class_name Hud
extends Control
## Everything that is laid over the track: player cards in the corners, the lap and the time,
## the title, the track choice, the countdown, the podium. Drawn from the Flow, nothing is kept
## here except what animates.

const MARGIN := 22.0
const CARD := Vector2(340.0, 124.0)
const WAVE_S := 0.6
const PILL := Vector2(240.0, 68.0)
const OPTION := Vector2(560.0, 84.0)

var flow: Flow
var font: Font
var tracks: Array[TrackData] = []
var banner := ""
var banner_en := ""
var banner_t := 0.0
var clock := 0.0
var paused := false
var view := Vector2(1920.0, 1080.0)


func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	set_anchors_preset(Control.PRESET_FULL_RECT)
	for id in TrackData.IDS:
		tracks.append(TrackData.make(id))


func show_banner(zh: String, en: String, seconds: float) -> void:
	banner = zh
	banner_en = en
	banner_t = seconds


func tick(dt: float) -> void:
	clock += dt
	banner_t = maxf(0.0, banner_t - dt)
	queue_redraw()


func _draw() -> void:
	if flow == null or font == null:
		return
	view = get_viewport_rect().size
	var s := flow.state
	if s == Flow.S.SELECT:
		draw_rect(Rect2(Vector2.ZERO, view), Color(0.05, 0.08, 0.16, 0.62))
		_select()
	elif s == Flow.S.PODIUM:
		draw_rect(Rect2(Vector2.ZERO, view), Color(0.05, 0.08, 0.16, 0.82))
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
				_big("衝線！", "Finish!", Color("ffd84a"))
	if s in [Flow.S.TITLE, Flow.S.SELECT, Flow.S.GRID, Flow.S.PODIUM]:
		_hint_strip()
		if flow.menu.changed():
			Look.text(self, font, Strings.zh("captain_now") % (flow.menu.captain + 1), Vector2(view.x * 0.5, 250.0), 52, Color("ffd84a"), 1, Look.INK, 8)
			Look.text(self, font, Strings.en("captain_now") % (flow.menu.captain + 1), Vector2(view.x * 0.5, 304.0), 30, Color.WHITE, 1, Look.INK, 6)
	if banner_t > 0.0 and s != Flow.S.FINISH:
		_big(banner, banner_en, Color("ffd84a"), minf(1.0, banner_t * 3.0))
	if paused:
		draw_rect(Rect2(Vector2.ZERO, view), Color(0.05, 0.08, 0.16, 0.7))
		Look.text(self, font, Strings.zh("paused"), view * 0.5, 110, Color.WHITE, 1, Look.INK, 10)
		Look.text(self, font, Strings.en("paused"), view * 0.5 + Vector2(0, 90), 44, Color("cfe0ff"))


func _plate(rect: Rect2, fill := Color(0.08, 0.11, 0.2, 0.78), edge := Color(1, 1, 1, 0.16)) -> void:
	Look.rounded_rect(self, rect, 22.0, fill, edge, 3.0)


func _big(zh: String, en: String, color: Color, alpha := 1.0) -> void:
	var c := view * 0.5 + Vector2(0, -60)
	var a := Color(1, 1, 1, alpha)
	Look.text(self, font, zh, c, 150, color * a, 1, Look.INK * a, 14)
	Look.text(self, font, en, c + Vector2(0, 110), 52, Color.WHITE * a, 1, Look.INK * a, 8)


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
		_card(r, sim)


func _card(r: Racer, sim: RaceSim) -> void:
	var o := _card_origin(r.group)
	var color := Look.COLORS[r.group]
	_plate(Rect2(o, CARD), Color(0.08, 0.11, 0.2, 0.8), color)
	Look.rounded_rect(self, Rect2(o + Vector2(0, 0), Vector2(14, CARD.y)), 7.0, color)
	var center := o + Vector2(62, 46)
	Look.draw_shape(self, r.group, center, 25.0, color, Look.INK, 5.0)
	Look.text(self, font, "%dP" % (r.group + 1), o + Vector2(62, 98), 34, Color.WHITE)
	if flow.menu.show_marker() and flow.menu.captain == r.seat:
		_crown(o + Vector2(40.0, 1.0), 1.9, Color.WHITE)
	if flow.state in [Flow.S.TITLE, Flow.S.GRID] and flow.menu.ticks().has(r.seat):
		_tick_mark(o + Vector2(CARD.x - 36.0, 30.0))
	var show_hint := flow.state in [Flow.S.GRID, Flow.S.COUNT] and r.strokes < Flow.GRID_READY_STROKES
	if not r.awake and flow.state != Flow.S.TITLE:
		Look.text(self, font, Strings.zh("wake"), o + Vector2(228, 44), 34, Color.WHITE, 1, Look.INK, 5)
		Look.text(self, font, Strings.en("wake"), o + Vector2(228, 86), 25, Color("c8d6f0"))
		return
	var foot := 0 if fmod(clock, 1.2) < 0.6 else 1
	for i in 2:
		var pad := Rect2(o + Vector2(118 + i * 98, 14), Vector2(86, 62))
		var lit: bool = r.held[i]
		var cue := show_hint and foot == i
		var fill := Color("ffe45c") if lit else (Color(1, 1, 1, 0.88) if cue else Color(1, 1, 1, 0.16))
		Look.rounded_rect(self, pad, 14.0, fill, color if cue or lit else Color(1, 1, 1, 0.3), 4.0)
		var ink := Look.INK if (lit or cue) else Color(1, 1, 1, 0.9)
		Look.text(self, font, Strings.zh("left") if i == 0 else Strings.zh("right"), pad.position + Vector2(43, 31), 36, ink)
	# speed bar and status
	var bar := Rect2(o + Vector2(118, 94), Vector2(184, 14))
	Look.rounded_rect(self, bar, 7.0, Color(1, 1, 1, 0.16))
	var fill_w := bar.size.x * clampf(r.v / (RaceSim.V_MAX * 1.2), 0.0, 1.0)
	if fill_w > 4.0:
		Look.rounded_rect(self, Rect2(bar.position, Vector2(fill_w, bar.size.y)), 7.0, Color("ff8a3d") if r.boost_t > 0.0 else color)
	if r.shield:
		draw_circle(o + Vector2(CARD.x - 20, 26), 11.0, Color(0.6, 0.92, 1.0, 0.9))
		draw_arc(o + Vector2(CARD.x - 20, 26), 11.0, 0.0, TAU, 16, Color.WHITE, 3.0, true)
	if r.boost_t > 0.0:
		draw_colored_polygon(PackedVector2Array([o + Vector2(CARD.x - 24, 60), o + Vector2(CARD.x - 12, 40), o + Vector2(CARD.x - 4, 60)]), Color("ffb02e"))


# ------------------------------------------------------------------ screens

func _title() -> void:
	var w := minf(1100.0, view.x - 760.0)
	var plate := Rect2(Vector2(view.x * 0.5 - w * 0.5, 30), Vector2(w, 292))
	_plate(plate, Color(0.08, 0.11, 0.2, 0.86), Color("ffd84a"))
	Look.text(self, font, Strings.zh("title"), plate.position + Vector2(w * 0.5, 96), 128, Color("fff7d6"), 1, Look.INK, 12)
	Look.text(self, font, Strings.en("title"), plate.position + Vector2(w * 0.5, 182), 58, Color("ffd84a"), 1, Look.INK, 8)
	Look.text(self, font, Strings.zh("title_sub"), plate.position + Vector2(w * 0.5, 252), 38, Color.WHITE)
	_foot_demo(Vector2(view.x * 0.5, view.y * 0.5 - 90.0))
	Look.text(self, font, Strings.zh("title_hint"), Vector2(view.x * 0.5, view.y * 0.5 + 10.0), 46, Color.WHITE, 1, Look.INK, 8)
	Look.text(self, font, Strings.en("title_hint"), Vector2(view.x * 0.5, view.y * 0.5 + 52.0), 28, Color("e0ecff"), 1, Look.INK, 5)


func _foot_demo(c: Vector2) -> void:
	var step := int(clock / 0.6) % 2
	for i in 2:
		var pad := Rect2(c + Vector2(-130 + i * 140, -42), Vector2(120, 84))
		var on := step == i
		Look.rounded_rect(self, pad, 20.0, Color("ffe45c") if on else Color(1, 1, 1, 0.3), Color.WHITE, 4.0)
		Look.text(self, font, Strings.zh("left") if i == 0 else Strings.zh("right"), pad.position + Vector2(60, 40), 60, Look.INK if on else Color.WHITE)


func _grid() -> void:
	var top := Vector2(view.x * 0.5, 66.0)
	var wide := 980.0
	_plate(Rect2(top + Vector2(-wide * 0.5, -46), Vector2(wide, 150)), Color(0.08, 0.11, 0.2, 0.82))
	Look.text(self, font, Strings.zh("warm"), top + Vector2(0, 0), 48, Color.WHITE, 1, Look.INK, 6)
	Look.text(self, font, Strings.en("warm"), top + Vector2(0, 46), 28, Color("c8d6f0"))
	Look.text(self, font, Strings.zh("warm_lane"), top + Vector2(0, 84), 30, Color("ffe45c"))
	if flow.state == Flow.S.GRID:
		_legend()
	var left := clampf(Flow.GRID_MAX - flow.t, 0.0, Flow.GRID_MAX)
	if left < 3.0 and flow.sim.awake_count() > 0:
		draw_arc(Vector2(view.x * 0.5 + 560.0, view.y - 168.0), 34.0, -PI / 2.0, -PI / 2.0 + TAU * (1.0 - left / 3.0), 32, Color("ffd84a"), 8.0, true)


func _legend() -> void:
	var y := view.y - 168.0
	var kinds := ["zip", "bubble", "puddle"]
	var tints: Array[Color] = [Color("ffd23f"), Color(0.55, 0.9, 1.0), Color("b45ae6")]
	for i in 3:
		var x := view.x * 0.5 + (i - 1) * 330.0
		_plate(Rect2(Vector2(x - 150, y - 36), Vector2(300, 72)), Color(0.08, 0.11, 0.2, 0.8))
		if i == 0:
			Look.rounded_rect(self, Rect2(Vector2(x - 130, y - 18), Vector2(40, 36)), 8.0, tints[i], Color("b57a00"), 2.0)
		else:
			draw_circle(Vector2(x - 110, y), 19.0, tints[i])
			draw_arc(Vector2(x - 110, y), 19.0, 0.0, TAU, 20, Color.WHITE, 3.0, true)
		Look.text(self, font, Strings.zh(kinds[i]), Vector2(x - 78, y - 12), 30, Color.WHITE, 0)
		Look.text(self, font, Strings.en(kinds[i]), Vector2(x - 78, y + 18), 20, Color("c8d6f0"), 0)


func _count() -> void:
	var n := 3 - int(floor(flow.t))
	if n < 1:
		return
	var k := fposmod(flow.t, 1.0)
	var s := 1.0 + 0.5 * pow(1.0 - k, 3.0)
	var c := Vector2(view.x * 0.5, 300.0)
	draw_circle(c, 112.0 * s, Color(0.08, 0.11, 0.2, 0.78))
	draw_arc(c, 112.0 * s, 0.0, TAU, 48, Color("ffd84a"), 8.0, true)
	Look.text(self, font, str(n), c, int(170.0 * s), Color.WHITE, 1, Look.INK, 12)


func _race() -> void:
	var sim := flow.sim
	var lead_lap := 0
	for r in sim.racers:
		if r.awake:
			lead_lap = maxi(lead_lap, mini(r.lap, sim.laps - 1))
	var top := Vector2(view.x * 0.5, 40.0)
	_plate(Rect2(top + Vector2(-230, -26), Vector2(460, 72)), Color(0.08, 0.11, 0.2, 0.78))
	Look.text(self, font, Strings.zh("lap") % [lead_lap + 1, sim.laps], top + Vector2(-100, 8), 40, Color.WHITE)
	Look.text(self, font, Strings.clock(sim.time), top + Vector2(120, 8), 40, Color("ffe45c"))
	if flow.t < 1.1:
		_big(Strings.zh("go"), Strings.en("go"), Color("7dff9a"), clampf((1.1 - flow.t) * 2.0, 0.0, 1.0))


func _select() -> void:
	var c := view * 0.5
	Look.text(self, font, Strings.zh("pick"), Vector2(c.x, 110), 96, Color.WHITE, 1, Look.INK, 10)
	Look.text(self, font, Strings.en("pick"), Vector2(c.x, 186), 42, Color("ffd84a"), 1, Look.INK, 6)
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
	Look.rounded_rect(self, rect, 30.0, theme["ground"], edge, 10.0 if picked else 4.0)
	var map := tracks[i]
	var lo := Vector2(1.0e9, 1.0e9)
	var hi := Vector2(-1.0e9, -1.0e9)
	for p in map.points:
		lo = lo.min(p)
		hi = hi.max(p)
	var fit := minf(420.0 * k / (hi.x - lo.x), 190.0 * k / (hi.y - lo.y))
	var origin := center + Vector2(0, -92.0 * k) - (lo + hi) * 0.5 * fit
	var pts := PackedVector2Array()
	for j in range(0, map.count, 3):
		pts.append(origin + map.points[j] * fit)
	pts.append(pts[0])
	draw_polyline(pts, theme["edge"], 40.0 * k, true)
	draw_polyline(pts, theme["road"], 31.0 * k, true)
	var start := origin + map.pos_at(0.0) * fit
	draw_circle(start, 10.0 * k, Color.WHITE)
	draw_circle(start, 6.0 * k, Look.INK)
	Look.rounded_rect(self, Rect2(center + Vector2(-half.x + 12, 40.0 * k), Vector2(half.x * 2.0 - 24, half.y - 52.0 * k)), 22.0, Color(0.08, 0.11, 0.2, 0.86))
	Look.text(self, font, Strings.zh(id), center + Vector2(0, 100.0 * k), int(60 * k), Color.WHITE, 1, Look.INK, 6)
	Look.text(self, font, Strings.en(id), center + Vector2(0, 150.0 * k), int(30 * k), Color("ffd84a"))
	Look.text(self, font, Strings.zh(id + "_note"), center + Vector2(0, 192.0 * k), int(28 * k), Color.WHITE)
	if picked:
		if flow.menu.show_marker():
			_captain_tag(rect.position + Vector2(18.0, 18.0), flow.menu.captain)


func _podium() -> void:
	var c := view * 0.5
	Look.text(self, font, Strings.zh("podium"), Vector2(c.x, 84), 96, Color("ffd84a"), 1, Look.INK, 10)
	Look.text(self, font, Strings.en("podium"), Vector2(c.x, 156), 40, Color.WHITE, 1, Look.INK, 6)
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
		Look.rounded_rect(self, block, 18.0, metals[place].darkened(0.1), Look.INK, 5.0)
		Look.rounded_rect(self, Rect2(block.position, Vector2(300, 34)), 18.0, metals[place])
		Look.text(self, font, str(place + 1), block.position + Vector2(150, 96), 100, Look.INK)
		var seat: int = res["group"]
		var awake: bool = res["awake"]
		var bob := absf(sin(clock * 3.0 + float(place))) * 10.0 if place == 0 and awake else 0.0
		if awake:
			KartArt.draw(self, seat, { "phase": clock * 6.0 * (1.0 if place < 3 else 0.0), "held": [false, false], "time": clock }, 1.9, Vector2(x, base_y - h - 78.0 - bob), -PI / 2.0)
			Look.draw_shape(self, seat, Vector2(x, base_y - h - 190.0 - bob), 26.0, Look.COLORS[seat], Look.INK, 5.0)
			var t: float = res["time"]
			var label := Strings.clock(t) if res["finished"] else "—"
			Look.text(self, font, label, Vector2(x, base_y + 70.0), 38, Color.WHITE, 1, Look.INK, 6)
		else:
			Look.text(self, font, Strings.zh("absent"), Vector2(x, base_y - h - 40.0), 30, Color(1, 1, 1, 0.6))
			Look.text(self, font, Strings.en("absent"), Vector2(x, base_y - h - 8.0), 22, Color(1, 1, 1, 0.5))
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
		Look.rounded_rect(self, r.grow(4.0), 26.0, Color(0, 0, 0, 0), colour, 6.0)
	Look.text(self, font, Strings.zh(key), r.position + Vector2(r.size.x * 0.5 + 30.0, 32.0), 38, Color.WHITE)
	Look.text(self, font, Strings.en(key), r.position + Vector2(r.size.x * 0.5 + 30.0, 66.0), 24, Color("c8d6f0"))
	if focused:
		if flow.menu.show_marker():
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


func _crown(at: Vector2, k: float, colour: Color) -> void:
	var pts := PackedVector2Array()
	for point in [Vector2(2, 14), Vector2(1, 3), Vector2(7, 8), Vector2(12, 1), Vector2(17, 8), Vector2(23, 3), Vector2(22, 14)]:
		pts.append(at + point * k)
	var closed := pts.duplicate()
	closed.append(pts[0])
	draw_colored_polygon(pts, colour)
	draw_polyline(closed, Look.INK, 2.5, true)


# The captain's mark: a crown and the seat number in the seat's colour. The number is always
# printed, so colour alone never says who it is.
func _captain_tag(at: Vector2, player: int) -> void:
	var seat := flow.menu.group_of(player)
	var colour := Look.COLORS[seat]
	Look.rounded_rect(self, Rect2(at, Vector2(138.0, 54.0)), 27.0, colour, Look.INK, 4.0)
	_crown(at + Vector2(16.0, 15.0), 1.9, Color.WHITE)
	Look.text(self, font, str(seat + 1), at + Vector2(98.0, 28.0), 38, Color.WHITE, 1, Look.INK, 7)


func _tick_mark(c: Vector2) -> void:
	draw_circle(c, 17.0, Color("7dff9a"))
	draw_polyline(PackedVector2Array([c + Vector2(-8, 0), c + Vector2(-2, 7), c + Vector2(9, -7)]), Look.INK, 4.0, true)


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
		Look.draw_shape(self, look, r.position + Vector2(34.0, r.size.y * 0.5), 19.0, colour, Look.INK, 4.0)
		Look.text(self, font, str(look + 1), r.position + Vector2(84.0, r.size.y * 0.5), 38, Color.WHITE)
		KartArt.draw(self, look, { "phase": 0.0, "held": [false, false], "time": clock }, 0.95, r.position + Vector2(140.0, r.size.y * 0.5), 0.0)
		if flow.menu.show_marker() and flow.menu.captain == seat:
			_crown(r.position + Vector2(182.0, 20.0), 1.9, Color.WHITE)


# The hint bar sits in the same place on every menu screen, between the corner cards. Each entry
# is the captain's own tiles with the ones to step lit, the Chinese word over the English one, so
# nobody has to read a cell number.
func _hint_strip() -> void:
	var r := Rect2(view.x * 0.5 - 580.0, view.y - 98.0, 1160.0, 84.0)
	_plate(r, Color(0.03, 0.04, 0.09, 0.92), Color(1, 1, 1, 0.22))
	var rows := flow.hint_rows()
	var zh: Array = rows[0]
	var en: Array = rows[1]
	if zh.size() != en.size():
		var lines := flow.hint_lines()
		Look.text(self, font, lines[0], r.position + Vector2(r.size.x * 0.5, 28.0), 34, Color.WHITE)
		Look.text(self, font, lines[1], r.position + Vector2(r.size.x * 0.5, 62.0), 22, Color("c8d6f0"))
		return
	const GAP := 40.0
	const TILE_GAP := 12.0
	var widths: Array[float] = []
	var total := 0.0
	for i in zh.size():
		var w := maxf(_text_width(_hint_word(zh[i]), 34), _text_width(_hint_word(en[i]), 22))
		var g: Dictionary = zh[i]["glyph"]
		if not g.is_empty():
			w += float(g["cols"]) * _hint_tile(g) + TILE_GAP
		widths.append(w)
		total += w
	total += GAP * maxf(0.0, float(zh.size() - 1))
	var x := r.position.x + (r.size.x - total) * 0.5
	var lit := _captain_colour()
	for i in zh.size():
		var g: Dictionary = zh[i]["glyph"]
		var words_x := x
		if not g.is_empty():
			var tile := _hint_tile(g)
			var top := r.position.y + r.size.y * 0.5 - float(g["rows"]) * tile * 0.5
			if g["home"] != null:
				var home: Vector2i = g["home"]
				draw_rect(Rect2(x + home.x * tile + 2.0, top + home.y * tile + 2.0, tile - 4.0, tile - 4.0), Color(1, 1, 1, 0.12))
			for t in g["tiles"]:
				var cell := Rect2(x + float(t["x"]) * tile + 2.0, top + float(t["y"]) * tile + 2.0, tile - 4.0, tile - 4.0)
				if t["lit"]:
					draw_rect(cell, lit)
				else:
					draw_rect(cell, Color(1, 1, 1, 0.5), false, 3.0)
			words_x += float(g["cols"]) * tile + TILE_GAP
		var align := 0 if not g.is_empty() else 1
		var at_x := words_x if align == 0 else x + widths[i] * 0.5
		Look.text(self, font, _hint_word(zh[i]), Vector2(at_x, r.position.y + 28.0), 34, Color.WHITE, align)
		Look.text(self, font, _hint_word(en[i]), Vector2(at_x, r.position.y + 62.0), 22, Color("c8d6f0"), align)
		x += widths[i] + GAP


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
