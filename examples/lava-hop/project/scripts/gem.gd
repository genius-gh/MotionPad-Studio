extends Node2D
## A gem lying on a slab: a cyan diamond that bobs and sparkles, and blinks when it is about to go.
## It moves every frame, so it is drawn only with shapes that batch and make no buffers (LavaDisc).

var u := 90.0
var left_s := 8.0
var _t := 0.0
var _pop := 0.0


func _ready() -> void:
	texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS
	_t = randf() * 6.0
	_pop = 1.0


func _process(delta: float) -> void:
	_t += delta
	_pop = maxf(0.0, _pop - delta * 4.0)
	queue_redraw()


func _draw() -> void:
	if left_s < 2.0 and int(_t * 8.0) % 2 == 0:
		return
	var s := u * 0.22 * (1.0 + 0.6 * _pop)
	var c := Vector2(0, -u * 0.3 + sin(_t * 3.0) * u * 0.05)
	LavaDisc.draw(self, Vector2(0, 0), s * 1.1, Color(0, 0, 0, 0.25))
	var pts := PackedVector2Array([c + Vector2(0, -s * 1.3), c + Vector2(s, 0), c + Vector2(0, s * 1.3), c + Vector2(-s, 0)])
	var rim := PackedVector2Array([c + Vector2(0, -s * 1.55), c + Vector2(s * 1.22, 0), c + Vector2(0, s * 1.55), c + Vector2(-s * 1.22, 0)])
	LavaDisc.draw_shape(self, rim, Color(1, 1, 1))
	LavaDisc.draw_shape(self, pts, Color(0.2, 0.85, 1.0))
	LavaDisc.draw_shape(self, PackedVector2Array([c + Vector2(0, -s * 1.3), c + Vector2(s, 0), c, c + Vector2(-s * 0.5, -s * 0.5)]), Color(0.75, 0.98, 1.0))
	var tw := 0.5 + 0.5 * sin(_t * 6.0)
	draw_line(c + Vector2(s * 1.4, -s * 1.1) + Vector2(-s * 0.3, 0) * tw, c + Vector2(s * 1.4, -s * 1.1) + Vector2(s * 0.3, 0) * tw, Color(1, 1, 1, tw), 3.0)
	draw_line(c + Vector2(s * 1.4, -s * 1.4 * (0.6 + 0.4 * tw)), c + Vector2(s * 1.4, -s * 0.8), Color(1, 1, 1, tw), 3.0)
