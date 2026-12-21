class_name ItemArt
extends RefCounted
## The track items as pictures for the Art texture: a zip pad (its second chevron glows, so it is
## a picture of its own), a jelly puddle in a few outlines, a bubble.

const ZIP_BOX := Rect2(-37.0, -29.0, 74.0, 58.0)
const CHEVRON_BOX := Rect2(-1.0, -19.0, 22.0, 38.0)
const PUDDLE_BOX := Rect2(-46.0, -38.0, 96.0, 80.0)
const BUBBLE_BOX := Rect2(-32.0, -32.0, 64.0, 64.0)
## Puddles differ by the phase of their wobble; this many outlines stand in for every phase.
const PUDDLE_SHAPES := 4
const CHEVRON := Color(1, 0.45, 0.1)


static func paint_zip(ci: CanvasItem) -> void:
	Look.rounded_rect(ci, Rect2(-34, -26, 68, 52), 12.0, Color("ffd23f"), Color("b57a00"), 3.0)
	ci.draw_polyline(PackedVector2Array([Vector2(-14, -15), Vector2(-2, 0), Vector2(-14, 15)]), CHEVRON, 7.0, true)


static func paint_chevron(ci: CanvasItem) -> void:
	ci.draw_polyline(PackedVector2Array([Vector2(4, -15), Vector2(16, 0), Vector2(4, 15)]), CHEVRON, 7.0, true)


static func paint_puddle(ci: CanvasItem, phase: float) -> void:
	var pts := PackedVector2Array()
	for i in 14:
		var a := TAU * float(i) / 14.0
		pts.append(Vector2(cos(a) * 36.0, sin(a) * 28.0) * (1.0 + 0.14 * sin(a * 3.0 + phase)))
	var shadow := pts.duplicate()
	for i in shadow.size():
		shadow[i] += Vector2(3, 5)
	ci.draw_colored_polygon(shadow, Color(0, 0, 0, 0.2))
	ci.draw_colored_polygon(pts, Color("b45ae6"))
	ci.draw_circle(Vector2(-9, -8), 9.0, Color("d9a0f5"), true, -1.0, true)
	ci.draw_circle(Vector2(-12, -11), 3.5, Color(1, 1, 1, 0.9), true, -1.0, true)


static func paint_bubble(ci: CanvasItem) -> void:
	ci.draw_circle(Vector2.ZERO, 28.0, Color(0.5, 0.88, 1.0, 0.45), true, -1.0, true)
	ci.draw_arc(Vector2.ZERO, 28.0, 0.0, TAU, 28, Color(0.75, 0.97, 1.0), 4.0, true)
	ci.draw_arc(Vector2.ZERO, 18.0, 3.7, 4.7, 8, Color.WHITE, 5.0, true)
	ci.draw_circle(Vector2(9, 10), 3.0, Color(1, 1, 1, 0.9), true, -1.0, true)


## The outline of a puddle whose wobble has `phase`, as an Art picture name.
static func puddle_name(seed_value: int) -> String:
	var phase := fposmod(float(seed_value) * 0.37, TAU)
	return "puddle_%d" % (int(round(phase / TAU * float(PUDDLE_SHAPES))) % PUDDLE_SHAPES)
