class_name ItemsView
extends Node2D
## Zip pads, jelly puddles and bubbles on the road.

var sim: RaceSim
var clock := 0.0


func setup(s: RaceSim) -> void:
	sim = s


func refresh(now: float) -> void:
	clock = now
	queue_redraw()


func _draw() -> void:
	if sim == null:
		return
	var track := sim.track
	for it in sim.items:
		var s: float = it["s"]
		var p := track.lane_pos(s, float(it["lane"]) - 1.0)
		var ang := track.dir_at(s).angle()
		match it["kind"]:
			ItemLayout.ZIP:
				_zip(p, ang)
			ItemLayout.PUDDLE:
				_puddle(p, int(s))
			ItemLayout.BUBBLE:
				_bubble(p, sim.clock >= float(it["back_t"]))


func _zip(p: Vector2, ang: float) -> void:
	draw_set_transform(p, ang, Vector2.ONE)
	Look.rounded_rect(self, Rect2(-34, -26, 68, 52), 12.0, Color("ffd23f"), Color("b57a00"), 3.0)
	var glow := 0.55 + 0.45 * sin(clock * 6.0)
	for k in 2:
		var x := -14.0 + float(k) * 18.0
		draw_polyline(PackedVector2Array([Vector2(x, -15), Vector2(x + 12, 0), Vector2(x, 15)]), Color(1, 0.45, 0.1, glow if k == 1 else 1.0), 7.0, true)
	draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)


func _puddle(p: Vector2, seed_value: int) -> void:
	var pts := PackedVector2Array()
	for i in 14:
		var a := TAU * float(i) / 14.0
		var wob := 1.0 + 0.14 * sin(a * 3.0 + float(seed_value) * 0.37) + 0.04 * sin(clock * 3.0 + a * 2.0)
		pts.append(p + Vector2(cos(a) * 36.0, sin(a) * 28.0) * wob)
	var shadow := pts.duplicate()
	for i in shadow.size():
		shadow[i] += Vector2(3, 5)
	draw_colored_polygon(shadow, Color(0, 0, 0, 0.2))
	draw_colored_polygon(pts, Color("b45ae6"))
	draw_circle(p + Vector2(-9, -8), 9.0, Color("d9a0f5"))
	draw_circle(p + Vector2(-12, -11), 3.5, Color(1, 1, 1, 0.9))


func _bubble(p: Vector2, ready: bool) -> void:
	var bob := Vector2(0, sin(clock * 3.0 + p.x * 0.01) * 4.0)
	if not ready:
		draw_arc(p, 24.0, 0.0, TAU, 20, Color(1, 1, 1, 0.25), 3.0, true)
		return
	draw_circle(p + Vector2(4, 22), 20.0, Color(0, 0, 0, 0.14))
	draw_circle(p + bob, 28.0, Color(0.5, 0.88, 1.0, 0.45))
	draw_arc(p + bob, 28.0, 0.0, TAU, 28, Color(0.75, 0.97, 1.0), 4.0, true)
	draw_arc(p + bob, 18.0, 3.7, 4.7, 8, Color.WHITE, 5.0, true)
	draw_circle(p + bob + Vector2(9, 10), 3.0, Color(1, 1, 1, 0.9))
