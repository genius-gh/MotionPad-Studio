class_name KartArt
extends RefCounted
## One pedal kart, seen from above and facing along +x. Its parts are painted once into the Art
## texture (paint_*); draw() puts them together, so the race, the title, the menus and the podium
## show the same picture.

const BODY := Rect2(-32.0, -17.0, 66.0, 34.0)
const SKIN := Color("f6c9a0")
## The parts' extents around the kart's origin, with room for the edges' smoothing.
const BASE_BOX := Rect2(-35.0, -29.0, 75.0, 58.0)
const RIDER_BOX := Rect2(-23.0, -15.0, 30.0, 30.0)
const FOOT_BOX := Rect2(-10.0, -10.0, 20.0, 20.0)
const SHIELD_BOX := Rect2(-58.0, -58.0, 116.0, 116.0)
## A flame of length 60, its base at the origin; draw() stretches it.
const FLAME_BOX := Rect2(-61.0, -6.0, 62.0, 12.0)
const FLAME_LEN := 60.0


## `look`: { "phase": pedal angle, "held": [bool, bool], "boost": bool, "shield": bool, "slow": bool,
## "time": seconds for little animations, "shield_left": 0..1 }.
static func draw(ci: CanvasItem, art: Art, seat: int, look: Dictionary, scale := 1.0, origin := Vector2.ZERO, rot := 0.0, fade := 1.0) -> void:
	ci.draw_set_transform(origin, rot, Vector2(scale, scale))
	var t: float = look.get("time", 0.0)
	var tint := Color(1, 1, 1, fade)
	if look.get("boost", false):
		for k in 3:
			var flame_len := 46.0 + 14.0 * sin(t * 30.0 + float(k) * 1.7)
			var y := (float(k) - 1.0) * 9.0
			var colour := Color("ff7a1a") if k % 2 == 0 else Color("ffd23f")
			art.sprite(ci, "flame", Vector2(-30.0, y), Vector2(flame_len / FLAME_LEN, 1.0), colour * tint)
	art.sprite(ci, "kart_base_%d" % seat, Vector2.ZERO, 1.0, tint)
	# feet on the pedals; a foot that is down is lit
	var phase: float = look.get("phase", 0.0)
	var held: Array = look.get("held", [false, false])
	for i in 2:
		var p := Vector2(9.0 + 8.0 * sin(phase + (0.0 if i == 0 else PI)), -9.0 if i == 0 else 9.0)
		art.sprite(ci, "foot_lit" if held[i] else "foot", p, 1.0, tint)
	art.sprite(ci, "kart_rider_%d" % seat, Vector2.ZERO, 1.0, tint)
	# a puddle's mark and a shield
	if look.get("slow", false):
		for k in 3:
			var a := t * 2.0 + float(k) * 2.1
			art.disc(ci, Vector2(cos(a), sin(a)) * 16.0, 6.0, Color(0.7, 0.35, 0.85, 0.75 * fade))
	if look.get("shield", false):
		var left: float = look.get("shield_left", 1.0)
		var blink := 1.0 if left > 0.25 else (0.5 + 0.5 * sin(t * 18.0))
		art.sprite(ci, "shield", Vector2(2.0, 0.0), 1.0, Color(1, 1, 1, blink * fade))
	ci.draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)


## Shadow, wheels, body, lamp, handlebar and hands: everything under the feet.
static func paint_base(ci: CanvasItem, seat: int) -> void:
	var color := Look.COLORS[seat]
	var dark := Look.DARK[seat]
	var shadow := Look.rounded_points(BODY, 15.0)
	for i in shadow.size():
		shadow[i] += Vector2(4.0, 7.0)
	ci.draw_colored_polygon(shadow, Color(0, 0, 0, 0.22))
	for y in [-22.0, 22.0]:
		Look.rounded_rect(ci, Rect2(-31.0, y - 5.0, 20.0, 10.0), 4.0, Look.INK)
	Look.rounded_rect(ci, Rect2(20.0, -6.0, 18.0, 12.0), 5.0, Look.INK)
	Look.rounded_rect(ci, BODY, 15.0, color, dark, 3.0)
	Look.rounded_rect(ci, Rect2(-24.0, -4.0, 46.0, 8.0), 4.0, Color(1, 1, 1, 0.8))
	ci.draw_circle(Vector2(33.0, 0.0), 4.5, Color("fff3a8"), true, -1.0, true)
	ci.draw_line(Vector2(16.0, -15.0), Vector2(16.0, 15.0), Look.INK, 5.0, true)
	for y in [-14.0, 14.0]:
		ci.draw_circle(Vector2(16.0, y), 4.5, SKIN, true, -1.0, true)


## The rider's shoulders and helmet, with the player's shape on top: over the feet.
static func paint_rider(ci: CanvasItem, seat: int) -> void:
	var color := Look.COLORS[seat]
	var center := Vector2(-8.0, 0.0)
	ci.draw_circle(center, 13.5, Look.DARK[seat], true, -1.0, true)
	ci.draw_circle(center, 12.0, color.lightened(0.18), true, -1.0, true)
	ci.draw_arc(center, 12.5, 0.0, TAU, 20, Look.INK, 2.5, true)
	var r := 5.2
	if seat == Look.CIRCLE:
		ci.draw_circle(center, r, Color.WHITE, true, -1.0, true)
	else:
		ci.draw_colored_polygon(Look.shape_points(seat, center, r), Color.WHITE)


static func paint_foot(ci: CanvasItem, lit: bool) -> void:
	ci.draw_circle(Vector2.ZERO, 7.5, Color("ffe45c") if lit else Look.PAPER, true, -1.0, true)
	ci.draw_arc(Vector2.ZERO, 7.5, 0.0, TAU, 14, Look.INK, 2.5, true)


static func paint_shield(ci: CanvasItem) -> void:
	ci.draw_circle(Vector2.ZERO, 54.0, Color(0.55, 0.9, 1.0, 0.22), true, -1.0, true)
	ci.draw_arc(Vector2.ZERO, 54.0, 0.0, TAU, 40, Color(0.75, 0.97, 1.0, 0.95), 4.0, true)
	ci.draw_arc(Vector2.ZERO, 40.0, 3.6, 4.7, 10, Color(1, 1, 1, 0.85), 5.0, true)


static func paint_flame(ci: CanvasItem) -> void:
	ci.draw_colored_polygon(PackedVector2Array([Vector2(0.0, -5.0), Vector2(-FLAME_LEN, 0.0), Vector2(0.0, 5.0)]), Color.WHITE)
