class_name TrackView
extends Node2D
## The track and everything around it. Nothing here changes during a race; TrackBake draws it
## into a texture when a race is set up and the race shows that texture.

## How far a prop's drawing reaches from its point (the meadow tree's shadow, the frost tree's top).
const PROP_REACH := 72.0

var track: TrackData
var theme: Dictionary
var zones: Array[Dictionary] = []
var _rng := RandomNumberGenerator.new()


func setup(data: TrackData, zone_list: Array[Dictionary]) -> void:
	track = data
	theme = Look.THEMES[data.id]
	zones = zone_list
	_rng.seed = hash(data.id)
	queue_redraw()


func _edge(s: float, side: float) -> Vector2:
	return track.pos_at(s) + track.normal_at(s) * side


func _draw() -> void:
	if track == null:
		return
	# Drawn again whenever the texture is (a resize): the same seed gives the same scenery.
	_rng.seed = hash(track.id)
	_ground()
	var hw := track.half_width()
	var loop := PackedVector2Array(track.points)
	loop.append(track.points[0])
	draw_polyline(loop, Color(0, 0, 0, 0.16), hw * 2.0 + 56.0, true)
	_curbs(hw)
	draw_polyline(loop, theme["edge"], hw * 2.0 + 10.0, true)
	draw_polyline(loop, theme["road"], hw * 2.0 - 8.0, true)
	_texture(hw)
	_sand()
	_lanes()
	_start_line(hw)
	_scenery(hw)
	_margins()


func _ground() -> void:
	var area := TrackBake.REGION.grow(8.0)
	draw_rect(area, theme["ground"])
	var id := track.id
	if id == "meadow":
		for band in bands(id):
			draw_rect(Rect2(area.position.x, band.x, area.size.x, band.y), theme["ground2"])
	elif id == "dunes":
		for i in 9:
			var c := Vector2(_rng.randf_range(0, 1920), _rng.randf_range(0, 1080))
			var r := _rng.randf_range(160, 320)
			draw_arc(c, r, PI * 1.1, PI * 1.9, 24, theme["ground2"], 26.0, true)
			draw_arc(c + Vector2(0, 40), r * 0.8, PI * 1.15, PI * 1.85, 24, Color(1, 1, 1, 0.12), 8.0, true)
	else:
		for i in 12:
			var c2 := Vector2(_rng.randf_range(0, 1920), _rng.randf_range(0, 1080))
			draw_circle(c2, _rng.randf_range(90, 220), theme["ground2"])
		for i in 70:
			draw_circle(Vector2(_rng.randf_range(0, 1920), _rng.randf_range(0, 1080)), _rng.randf_range(2.0, 5.0), Color(1, 1, 1, 0.9))


func _curbs(hw: float) -> void:
	var step := 5
	var n := track.count
	for side: float in [-1.0, 1.0]:
		var i := 0
		while i < n:
			var j := i + step
			var a := track.points[i % n] + track.normal_at(float(i) * TrackData.STEP - track.origin) * (hw + 4.0) * side
			var b := track.points[j % n] + track.normal_at(float(j) * TrackData.STEP - track.origin) * (hw + 4.0) * side
			draw_line(a, b, theme["curb_a"] if (i / step) % 2 == 0 else theme["curb_b"], 14.0, true)
			i += step


func _texture(hw: float) -> void:
	# a few darker patches on the road so it does not look like one flat colour
	var tint := Color(0, 0, 0, 0.06)
	var s := 0.0
	while s < track.length:
		var lane := _rng.randf_range(-1.0, 1.0)
		var p := track.lane_pos(s, lane)
		draw_circle(p, _rng.randf_range(10.0, 22.0), tint)
		s += _rng.randf_range(40.0, 90.0)


func _sand() -> void:
	for z in zones:
		for lane in TrackData.LANES:
			if lane == int(z["clear"]):
				continue
			var top := PackedVector2Array()
			var bottom := PackedVector2Array()
			var s: float = z["s0"]
			while s <= float(z["s1"]):
				top.append(track.lane_pos(s, float(lane - 1) - 0.5))
				bottom.append(track.lane_pos(s, float(lane - 1) + 0.5))
				s += 20.0
			bottom.reverse()
			top.append_array(bottom)
			draw_colored_polygon(top, Color("e8c47a"))
			for k in 40:
				var sp: float = _rng.randf_range(float(z["s0"]), float(z["s1"]))
				var ln := float(lane - 1) + _rng.randf_range(-0.45, 0.45)
				draw_circle(track.lane_pos(sp, ln), _rng.randf_range(2.0, 5.0), Color("c9a24f"))
			draw_polyline(top, Color("b98f3f"), 3.0, true)


func _lanes() -> void:
	for b in [-0.5, 0.5]:
		var s := 0.0
		while s < track.length:
			draw_line(track.lane_pos(s, b), track.lane_pos(s + 26.0, b), theme["lane"], 4.0, true)
			s += 56.0


func _start_line(hw: float) -> void:
	var cols := int(round(hw * 2.0 / 22.0))
	var size := hw * 2.0 / float(cols)
	for row in 2:
		for c in cols:
			var s0 := float(row - 1) * size
			var a := track.pos_at(s0) + track.normal_at(s0) * (-hw + float(c) * size)
			var d := track.dir_at(s0) * size
			var n := track.normal_at(s0) * size
			var color := Color("fdfdfd") if (row + c) % 2 == 0 else Look.INK
			draw_colored_polygon(PackedVector2Array([a, a + d, a + d + n, a + n]), color)
	for side: float in [-1.0, 1.0]:
		var post := track.pos_at(0.0) + track.normal_at(0.0) * (hw + 26.0) * side
		draw_circle(post, 15.0, Look.INK)
		draw_circle(post, 11.0, theme["accent"])
	# start slots on the grid
	for seat in 4:
		var s := RaceSim.GRID_ROWS[seat / 2]
		var lane := -1.0 if seat % 2 == 0 else 1.0
		var c := track.lane_pos(s, lane)
		var d2 := track.dir_at(s)
		var n2 := track.normal_at(s)
		var half := Vector2(44.0, 30.0)
		var pts := PackedVector2Array([c - d2 * half.x - n2 * half.y, c + d2 * half.x - n2 * half.y, c + d2 * half.x + n2 * half.y, c - d2 * half.x + n2 * half.y])
		pts.append(pts[0])
		draw_polyline(pts, Color(1, 1, 1, 0.55), 3.0, true)


func _clear_of_track(p: Vector2, margin: float) -> bool:
	var limit := track.half_width() + margin
	var i := 0
	while i < track.count:
		if track.points[i].distance_squared_to(p) < limit * limit:
			return false
		i += 3
	return true


func _scenery(hw: float) -> void:
	var placed: Array[Vector2] = []
	var tries := 0
	var want := 64
	while placed.size() < want and tries < 2500:
		tries += 1
		var p := Vector2(_rng.randf_range(30.0, 1890.0), _rng.randf_range(30.0, 1050.0))
		if not _clear_of_track(p, 58.0):
			continue
		var too_close := false
		for q in placed:
			if q.distance_squared_to(p) < 80.0 * 80.0:
				too_close = true
				break
		if too_close:
			continue
		placed.append(p)
	placed.sort_custom(func(a: Vector2, b: Vector2) -> bool: return a.y < b.y)
	for p in placed:
		var roll := _rng.randf()
		match track.id:
			"meadow":
				_meadow_prop(p, roll)
			"dunes":
				_dune_prop(p, roll)
			_:
				_frost_prop(p, roll)


## The meadow's mown bands as (y, height), across the whole ground: TrackBake goes on drawing them
## past the texture.
static func bands(id: String) -> Array[Vector2]:
	var out: Array[Vector2] = []
	if id == "meadow":
		for i in 14:
			out.append(Vector2(-100.0 + float(i) * 100.0, 50.0))
	return out


# Ground marks and scenery beside the 1920-wide world, seen on screens wider than 16:9. Drawn after
# everything else, so the random numbers above, and the track as it always looked, stay the same.
# Nothing here reaches out of its side strip: past the texture the ground goes on with no marks or
# scenery, and one cut at the texture's edge would show where the texture ends.
func _margins() -> void:
	var sides: Array[Rect2] = [
		Rect2(TrackBake.REGION.position.x, TrackBake.REGION.position.y, -TrackBake.REGION.position.x, TrackBake.REGION.size.y),
		Rect2(1920.0, TrackBake.REGION.position.y, TrackBake.REGION.end.x - 1920.0, TrackBake.REGION.size.y),
	]
	for side in sides:
		match track.id:
			"dunes":
				for i in 2:
					var r := _rng.randf_range(80.0, 110.0)
					var reach := r * 0.96 + 13.0
					var c := _point_in(side.grow_individual(-reach, -r - 13.0, -reach, -13.0))
					draw_arc(c, r, PI * 1.1, PI * 1.9, 24, theme["ground2"], 26.0, true)
			"frost":
				for i in 3:
					var r := _rng.randf_range(60.0, 110.0)
					draw_circle(_point_in(side.grow(-r)), r, theme["ground2"])
				for i in 10:
					draw_circle(_point_in(side.grow(-6.0)), _rng.randf_range(2.0, 5.0), Color(1, 1, 1, 0.9))
		var placed: Array[Vector2] = []
		var tries := 0
		while placed.size() < 9 and tries < 400:
			tries += 1
			var p := _point_in(side.grow(-PROP_REACH))
			var too_close := false
			for q in placed:
				if q.distance_squared_to(p) < 90.0 * 90.0:
					too_close = true
					break
			if not too_close:
				placed.append(p)
		placed.sort_custom(func(a: Vector2, b: Vector2) -> bool: return a.y < b.y)
		for p in placed:
			var roll := _rng.randf()
			match track.id:
				"meadow":
					_meadow_prop(p, roll)
				"dunes":
					_dune_prop(p, roll)
				_:
					_frost_prop(p, roll)


func _point_in(area: Rect2) -> Vector2:
	return Vector2(_rng.randf_range(area.position.x, area.end.x), _rng.randf_range(area.position.y, area.end.y))


func _meadow_prop(p: Vector2, roll: float) -> void:
	if roll < 0.5:
		var r := _rng.randf_range(34.0, 52.0)
		draw_circle(p + Vector2(8, 14), r, Color(0, 0, 0, 0.16))
		draw_rect(Rect2(p + Vector2(-6, 0), Vector2(12, r)), Color("7a4a2a"))
		draw_circle(p + Vector2(0, -4), r, Color("2f8f46"))
		draw_circle(p + Vector2(-r * 0.3, -r * 0.35), r * 0.62, Color("3fa957"))
		draw_circle(p + Vector2(r * 0.25, -r * 0.5), r * 0.3, Color("62c274"))
	elif roll < 0.75:
		var tints: Array[Color] = [Color("ff6fa5"), Color("fff06a"), Color("ffffff"), Color("ff9a4a")]
		for k in 6:
			var o := Vector2(_rng.randf_range(-22, 22), _rng.randf_range(-14, 14))
			draw_circle(p + o, 7.0, tints[_rng.randi_range(0, 3)])
			draw_circle(p + o, 2.5, Color("e8a21a"))
	elif roll < 0.9:
		draw_circle(p + Vector2(4, 8), 26.0, Color(0, 0, 0, 0.14))
		draw_circle(p, 26.0, Color("2f8f46"))
		draw_circle(p + Vector2(-8, -8), 15.0, Color("4fb866"))
	else:
		draw_circle(p, 24.0, Color("9bb0c4"))
		draw_circle(p + Vector2(-6, -6), 15.0, Color("b8cad9"))


func _dune_prop(p: Vector2, roll: float) -> void:
	if roll < 0.45:
		var h := _rng.randf_range(54.0, 80.0)
		draw_circle(p + Vector2(10, 12), 20.0, Color(0, 0, 0, 0.14))
		Look.rounded_rect(self, Rect2(p + Vector2(-11, -h * 0.5), Vector2(22, h)), 11.0, Color("3f9a4f"))
		Look.rounded_rect(self, Rect2(p + Vector2(-30, -h * 0.25), Vector2(14, 12)), 6.0, Color("3f9a4f"))
		Look.rounded_rect(self, Rect2(p + Vector2(-30, -h * 0.25 - 22), Vector2(12, 28)), 6.0, Color("3f9a4f"))
		Look.rounded_rect(self, Rect2(p + Vector2(16, -h * 0.05), Vector2(14, 12)), 6.0, Color("3f9a4f"))
		Look.rounded_rect(self, Rect2(p + Vector2(18, -h * 0.05 - 18), Vector2(12, 26)), 6.0, Color("3f9a4f"))
		draw_line(p + Vector2(-3, -h * 0.4), p + Vector2(-3, h * 0.4), Color("5fb86c"), 4.0, true)
	elif roll < 0.8:
		var r := _rng.randf_range(22.0, 40.0)
		draw_circle(p + Vector2(6, 10), r, Color(0, 0, 0, 0.14))
		draw_circle(p, r, Color("a67c5b"))
		draw_circle(p + Vector2(-r * 0.3, -r * 0.3), r * 0.55, Color("c19a77"))
	else:
		draw_arc(p, 38.0, PI * 1.05, PI * 1.95, 14, Color("d9a95a"), 12.0, true)
		draw_circle(p + Vector2(0, 6), 10.0, Color("d9a95a"))


func _frost_prop(p: Vector2, roll: float) -> void:
	if roll < 0.5:
		var w := _rng.randf_range(30.0, 44.0)
		draw_circle(p + Vector2(10, 16), w * 0.8, Color(0.2, 0.3, 0.5, 0.14))
		draw_rect(Rect2(p + Vector2(-5, w * 0.7), Vector2(10, 14)), Color("6b4a33"))
		for k in 3:
			var y := p.y + float(k) * w * 0.5 - w * 0.9
			var half := w * (0.55 + 0.25 * float(k))
			draw_colored_polygon(PackedVector2Array([Vector2(p.x, y - w * 0.7), Vector2(p.x + half, y + w * 0.3), Vector2(p.x - half, y + w * 0.3)]), Color("2c7a5a"))
			draw_colored_polygon(PackedVector2Array([Vector2(p.x, y - w * 0.7), Vector2(p.x + half * 0.5, y - w * 0.15), Vector2(p.x - half * 0.5, y - w * 0.15)]), Color("f4fbff"))
	elif roll < 0.72:
		draw_circle(p + Vector2(6, 10), 22.0, Color(0.2, 0.3, 0.5, 0.14))
		draw_circle(p + Vector2(0, 12), 22.0, Color("ffffff"))
		draw_circle(p + Vector2(0, -12), 15.0, Color("ffffff"))
		draw_circle(p + Vector2(-5, -15), 2.5, Look.INK)
		draw_circle(p + Vector2(5, -15), 2.5, Look.INK)
		draw_colored_polygon(PackedVector2Array([p + Vector2(0, -12), p + Vector2(14, -9), p + Vector2(0, -7)]), Color("ff8a2a"))
		draw_rect(Rect2(p + Vector2(-16, -2), Vector2(32, 6)), Color("e8453c"))
	elif roll < 0.9:
		draw_circle(p, 24.0, Color("cfe6f5"))
		draw_circle(p + Vector2(-7, -7), 14.0, Color("ffffff"))
	else:
		draw_colored_polygon(PackedVector2Array([p + Vector2(0, -34), p + Vector2(20, 14), p + Vector2(-20, 14)]), Color("a6d8f5"))
		draw_colored_polygon(PackedVector2Array([p + Vector2(0, -34), p + Vector2(8, 14), p + Vector2(-20, 14)]), Color("d6f0ff"))
