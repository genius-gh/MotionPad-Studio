class_name KartArt
extends RefCounted
## One pedal kart, seen from above and facing along +x. Drawn on any CanvasItem, so the race, the
## title and the podium use the same picture.

const BODY := Rect2(-32.0, -17.0, 66.0, 34.0)
const SKIN := Color("f6c9a0")


## `look`: { "phase": pedal angle, "held": [bool, bool], "boost": bool, "shield": bool, "slow": bool,
## "time": seconds for little animations, "shield_left": 0..1 }.
static func draw(ci: CanvasItem, seat: int, look: Dictionary, scale := 1.0, origin := Vector2.ZERO, rot := 0.0) -> void:
	var color := Look.COLORS[seat]
	var dark := Look.DARK[seat]
	ci.draw_set_transform(origin, rot, Vector2(scale, scale))
	var t: float = look.get("time", 0.0)
	if look.get("boost", false):
		_flame(ci, t)
	# shadow
	var shadow := Look.rounded_points(BODY, 15.0)
	for i in shadow.size():
		shadow[i] += Vector2(4.0, 7.0)
	ci.draw_colored_polygon(shadow, Color(0, 0, 0, 0.22))
	# wheels
	for y in [-22.0, 22.0]:
		Look.rounded_rect(ci, Rect2(-31.0, y - 5.0, 20.0, 10.0), 4.0, Look.INK)
	Look.rounded_rect(ci, Rect2(20.0, -6.0, 18.0, 12.0), 5.0, Look.INK)
	# body
	Look.rounded_rect(ci, BODY, 15.0, color, dark, 3.0)
	Look.rounded_rect(ci, Rect2(-24.0, -4.0, 46.0, 8.0), 4.0, Color(1, 1, 1, 0.8))
	ci.draw_circle(Vector2(33.0, 0.0), 4.5, Color("fff3a8"))
	# handlebar and hands
	ci.draw_line(Vector2(16.0, -15.0), Vector2(16.0, 15.0), Look.INK, 5.0, true)
	for y in [-14.0, 14.0]:
		ci.draw_circle(Vector2(16.0, y), 4.5, SKIN)
	# feet on the pedals; a foot that is down is lit
	var phase: float = look.get("phase", 0.0)
	var held: Array = look.get("held", [false, false])
	for i in 2:
		var y := -9.0 if i == 0 else 9.0
		var p := Vector2(9.0 + 8.0 * sin(phase + (0.0 if i == 0 else PI)), y)
		ci.draw_circle(p, 7.5, Look.PAPER if not held[i] else Color("ffe45c"))
		ci.draw_arc(p, 7.5, 0.0, TAU, 14, Look.INK, 2.5, true)
	# rider: shoulders, helmet with the player's shape on top
	ci.draw_circle(Vector2(-8.0, 0.0), 13.5, dark)
	ci.draw_circle(Vector2(-8.0, 0.0), 12.0, color.lightened(0.18))
	ci.draw_arc(Vector2(-8.0, 0.0), 12.5, 0.0, TAU, 20, Look.INK, 2.5, true)
	_helmet_mark(ci, seat, Vector2(-8.0, 0.0))
	# a puddle's mark and a shield
	if look.get("slow", false):
		for k in 3:
			var a := t * 2.0 + float(k) * 2.1
			ci.draw_circle(Vector2(cos(a), sin(a)) * 16.0, 6.0, Color(0.7, 0.35, 0.85, 0.75))
	if look.get("shield", false):
		var left: float = look.get("shield_left", 1.0)
		var blink := 1.0 if left > 0.25 else (0.5 + 0.5 * sin(t * 18.0))
		ci.draw_circle(Vector2(2.0, 0.0), 54.0, Color(0.55, 0.9, 1.0, 0.22 * blink))
		ci.draw_arc(Vector2(2.0, 0.0), 54.0, 0.0, TAU, 40, Color(0.75, 0.97, 1.0, 0.95 * blink), 4.0, true)
		ci.draw_arc(Vector2(2.0, 0.0), 40.0, 3.6, 4.7, 10, Color(1, 1, 1, 0.85 * blink), 5.0, true)
	ci.draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)


static func _helmet_mark(ci: CanvasItem, seat: int, center: Vector2) -> void:
	var r := 5.2
	if seat == Look.CIRCLE:
		ci.draw_circle(center, r, Color.WHITE)
	else:
		ci.draw_colored_polygon(Look.shape_points(seat, center, r), Color.WHITE)


static func _flame(ci: CanvasItem, t: float) -> void:
	for k in 3:
		var flame_len := 46.0 + 14.0 * sin(t * 30.0 + float(k) * 1.7)
		var y := (float(k) - 1.0) * 9.0
		var tint := Color("ff7a1a") if k % 2 == 0 else Color("ffd23f")
		ci.draw_colored_polygon(PackedVector2Array([Vector2(-30.0, y - 5.0), Vector2(-30.0 - flame_len, y), Vector2(-30.0, y + 5.0)]), tint)
