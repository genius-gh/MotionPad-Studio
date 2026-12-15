class_name TrackData
extends RefCounted
## A closed track: a smooth centreline through hand-placed control points, resampled at equal
## arc-length steps so a distance along the track maps to a position with one lookup. No nodes.

const LANES := 3
const LANE_W := 74.0
const STEP := 8.0
const IDS: Array[String] = ["meadow", "dunes", "frost"]

## Control points in a 1920 x 1080 world, driven clockwise on the screen. `start` picks where
## distance 0 (the finish line) sits; the grid is behind it, on the straight before it.
const DEFS := {
	"meadow": {
		"points": [Vector2(520, 262), Vector2(960, 232), Vector2(1400, 262), Vector2(1630, 380), Vector2(1670, 560),
			Vector2(1540, 730), Vector2(1260, 800), Vector2(960, 786), Vector2(690, 822), Vector2(400, 780),
			Vector2(260, 620), Vector2(290, 410)],
		"start": Vector2(1000, 790),
	},
	"dunes": {
		"points": [
			Vector2(1690, 545), Vector2(1660, 638), Vector2(1574, 723), Vector2(1438, 794), Vector2(1263, 845),
			Vector2(1064, 872), Vector2(856, 872), Vector2(657, 845), Vector2(482, 794), Vector2(346, 723),
			Vector2(260, 638), Vector2(230, 545), Vector2(260, 452), Vector2(346, 367), Vector2(482, 300),
			Vector2(657, 277), Vector2(856, 325), Vector2(1064, 325), Vector2(1263, 277), Vector2(1438, 300),
			Vector2(1574, 367), Vector2(1660, 452)],
		"start": Vector2(1000, 872),
	},
	"frost": {
		"points": [
			Vector2(225, 362), Vector2(234, 313), Vector2(259, 259), Vector2(299, 215), Vector2(350, 183),
			Vector2(407, 168), Vector2(467, 171), Vector2(599, 193), Vector2(732, 214), Vector2(864, 236),
			Vector2(997, 258), Vector2(1129, 279), Vector2(1262, 301), Vector2(1394, 322), Vector2(1527, 344),
			Vector2(1613, 381), Vector2(1673, 453), Vector2(1695, 545), Vector2(1673, 637), Vector2(1613, 709),
			Vector2(1527, 746), Vector2(1394, 768), Vector2(1262, 789), Vector2(1129, 811), Vector2(997, 832),
			Vector2(864, 854), Vector2(732, 876), Vector2(599, 897), Vector2(467, 919), Vector2(407, 922),
			Vector2(350, 907), Vector2(299, 875), Vector2(259, 831), Vector2(234, 777), Vector2(225, 718),
			Vector2(225, 640), Vector2(225, 545), Vector2(225, 450)],
		"start": Vector2(997, 832),
	},
}

var id := ""
var length := 0.0
var count := 0
var points := PackedVector2Array()
var dirs := PackedVector2Array()
var origin := 0.0


static func make(track_id: String) -> TrackData:
	var t := TrackData.new()
	t.id = track_id
	t._build(DEFS[track_id])
	return t


func _build(def: Dictionary) -> void:
	var ctrl: Array = def["points"]
	var dense := PackedVector2Array()
	var n := ctrl.size()
	for i in n:
		var p0: Vector2 = ctrl[(i + n - 1) % n]
		var p1: Vector2 = ctrl[i]
		var p2: Vector2 = ctrl[(i + 1) % n]
		var p3: Vector2 = ctrl[(i + 2) % n]
		for k in 40:
			dense.append(p1.cubic_interpolate(p2, p0, p3, float(k) / 40.0))
	var total := 0.0
	var cum := PackedFloat32Array()
	for i in dense.size():
		cum.append(total)
		total += dense[i].distance_to(dense[(i + 1) % dense.size()])
	count = int(round(total / STEP))
	length = float(count) * STEP
	var scale := total / length
	var j := 0
	for i in count:
		var want := float(i) * STEP * scale
		while j < dense.size() - 1 and cum[j + 1] <= want:
			j += 1
		var a := dense[j]
		var b := dense[(j + 1) % dense.size()]
		var seg := maxf(0.0001, cum[j + 1] - cum[j]) if j + 1 < cum.size() else maxf(0.0001, total - cum[j])
		points.append(a.lerp(b, clampf((want - cum[j]) / seg, 0.0, 1.0)))
	for i in count:
		dirs.append((points[(i + 1) % count] - points[(i + count - 1) % count]).normalized())
	var start: Vector2 = def["start"]
	var best := 0
	for i in count:
		if points[i].distance_squared_to(start) < points[best].distance_squared_to(start):
			best = i
	origin = float(best) * STEP


func _index(s: float) -> float:
	return fposmod(s + origin, length) / STEP


## Centreline position at distance s (any real number; the track loops).
func pos_at(s: float) -> Vector2:
	var f := _index(s)
	var i := int(f) % count
	return points[i].lerp(points[(i + 1) % count], f - floor(f))


func dir_at(s: float) -> Vector2:
	var f := _index(s)
	var i := int(f) % count
	return dirs[i].lerp(dirs[(i + 1) % count], f - floor(f)).normalized()


## The right-hand side of the direction of travel, in screen coordinates.
func normal_at(s: float) -> Vector2:
	var d := dir_at(s)
	return Vector2(-d.y, d.x)


## Position of a point `lane` lanes from the centre (0 is the middle lane, -1 left, 1 right).
func lane_pos(s: float, lane: float) -> Vector2:
	return pos_at(s) + normal_at(s) * lane * LANE_W


func half_width() -> float:
	return float(LANES) * LANE_W * 0.5 + 12.0
