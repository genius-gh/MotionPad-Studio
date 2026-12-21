extends Node2D
## A life: a drawn heart, full or empty, that bursts when lost.

var full := true
var size := 90.0
var _burst := 0.0


func lose() -> void:
	full = false
	_burst = 1.0


func restore() -> void:
	if full and _burst == 0.0:
		return
	full = true
	_burst = 0.0
	queue_redraw()


func _process(delta: float) -> void:
	if _burst > 0.0:
		_burst = maxf(0.0, _burst - delta * 2.2)
		queue_redraw()


func _shape(s: float) -> PackedVector2Array:
	var pts := PackedVector2Array()
	for i in 48:
		var t := TAU * i / 48.0
		var x := 16.0 * pow(sin(t), 3)
		var y := -(13.0 * cos(t) - 5.0 * cos(2.0 * t) - 2.0 * cos(3.0 * t) - cos(4.0 * t))
		pts.append(Vector2(x, y) * s / 34.0)
	return pts


func _draw() -> void:
	var outline := _shape(size)
	outline.append(outline[0])
	if full:
		draw_colored_polygon(_shape(size * 1.08), Color(0.25, 0.02, 0.02))
		draw_colored_polygon(_shape(size), Color(0.93, 0.13, 0.12))
		draw_colored_polygon(_shape(size * 0.72), Color(1.0, 0.33, 0.27))
		draw_circle(Vector2(-size * 0.22, -size * 0.2), size * 0.09, Color(1, 1, 1, 0.85))
	else:
		draw_colored_polygon(_shape(size), Color(0.12, 0.06, 0.05, 0.9))
		draw_polyline(outline, Color(0.55, 0.3, 0.25), size * 0.05, true)
	if _burst > 0.0:
		var k := 1.0 + (1.0 - _burst) * 0.9
		var ring := _shape(size * k)
		ring.append(ring[0])
		draw_polyline(ring, Color(1.0, 0.4, 0.3, _burst), size * 0.08, true)
