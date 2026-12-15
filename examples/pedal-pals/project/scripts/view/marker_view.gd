class_name MarkerView
extends Node2D
## The tag floating over a kart: the player's colour and shape on a white plate, and the place
## the kart holds. Readable from the sofa even when the karts bunch up.

var seat := 0
var rank := -1
var dim := false
var below := false
var font: Font


func _draw() -> void:
	var fade := 0.5 if dim else 1.0
	var tint := Color(1, 1, 1, fade)
	var pointer := -1.0 if below else 1.0
	draw_colored_polygon(PackedVector2Array([Vector2(-11, 26.0 * pointer), Vector2(11, 26.0 * pointer), Vector2(0, 42.0 * pointer)]), Look.INK * tint)
	draw_circle(Vector2.ZERO, 35.0, Look.INK * tint)
	draw_circle(Vector2.ZERO, 31.0, Look.PAPER * tint)
	Look.draw_shape(self, seat, Vector2.ZERO, 21.0, Look.COLORS[seat] * tint, Look.DARK[seat] * tint, 5.0)
	if rank >= 0 and font != null:
		var badge := Vector2(30.0, -30.0)
		var gold: Array[Color] = [Color("ffcc2e"), Color("d6dde6"), Color("e39a5a"), Color("9fc4e8")]
		draw_circle(badge, 20.0, Look.INK * tint)
		draw_circle(badge, 16.5, gold[mini(rank, 3)] * tint)
		Look.text(self, font, str(rank + 1), badge, 24, Look.INK * tint)
