extends Node2D
## One player's four cells as they lie once the mat is taken apart: a plus, front on top, back at
## the bottom, left and right beside. Each tile shows what it does (a triangle pointing the way the
## character hops) and its name. The first player's tiles are circles and red, the second player's
## rounded squares and yellow, so colour is never the only cue. A tile lights up while a foot is on it.

const INK := Color(0.1, 0.03, 0.02)
const LABELS := ["前", "後", "左", "右"]
## Where each action sits in the plus, in grid units (column, row): front, back, left, right.
const SPOTS := [Vector2(1, 0), Vector2(1, 2), Vector2(0, 1), Vector2(2, 1)]

var group := 0
var side := 200.0
var font: Font
## Which of the four actions a foot is on now: Dir -> true.
var held := {}
var dim := 0.0
## 0 to 1: how far the captain's hold-to-leave has got on the back tile.
var hold := 0.0

var _box := StyleBoxFlat.new()


func setup(p_group: int, p_font: Font) -> void:
	group = p_group
	font = p_font


func _draw() -> void:
	var cell := side / 3.0
	var pad := cell * 0.06
	var colour := Color(0.93, 0.27, 0.24) if group == 0 else Color(1.0, 0.82, 0.16)
	var round_k := 0.5 if group == 0 else 0.18
	var mid := Rect2(Vector2(cell, cell) + Vector2(pad, pad), Vector2(cell, cell) - Vector2(pad, pad) * 2.0)
	_box.set_corner_radius_all(int(cell * round_k))
	_box.bg_color = Color(colour, 0.16 * (1.0 - dim))
	draw_style_box(_box, mid.grow(-cell * 0.22))
	for mine in 4:
		var rect := Rect2(SPOTS[mine] * cell + Vector2(pad, pad), Vector2(cell, cell) - Vector2(pad, pad) * 2.0)
		var on: bool = held.has(mine)
		var g := rect.grow(cell * 0.05) if on else rect
		_box.set_corner_radius_all(int(cell * round_k))
		_box.bg_color = Color(1, 1, 1, 1.0 - dim) if on else Color(colour, 1.0 - dim)
		draw_style_box(_box, g)
		if on:
			_box.bg_color = Color(colour, 1.0 - dim)
			draw_style_box(_box, g.grow(-cell * 0.08))
		var centre := g.get_center() + Vector2(0, -cell * 0.1)
		var k := cell * 0.2
		var tri: PackedVector2Array
		match mine:
			0:
				tri = PackedVector2Array([centre + Vector2(0, -k), centre + Vector2(k, k * 0.8), centre + Vector2(-k, k * 0.8)])
			1:
				tri = PackedVector2Array([centre + Vector2(0, k), centre + Vector2(-k, -k * 0.8), centre + Vector2(k, -k * 0.8)])
			2:
				tri = PackedVector2Array([centre + Vector2(-k, 0), centre + Vector2(k * 0.8, -k), centre + Vector2(k * 0.8, k)])
			_:
				tri = PackedVector2Array([centre + Vector2(k, 0), centre + Vector2(-k * 0.8, k), centre + Vector2(-k * 0.8, -k)])
		draw_colored_polygon(tri, Color(INK, 1.0 - dim))
		var fs := int(cell * 0.3)
		var w := font.get_string_size(LABELS[mine], HORIZONTAL_ALIGNMENT_LEFT, -1, fs).x
		draw_string(font, g.get_center() + Vector2(-w * 0.5, cell * 0.36), LABELS[mine], HORIZONTAL_ALIGNMENT_LEFT, -1, fs, Color(INK, 1.0 - dim))
	if hold > 0.0:
		var back := (SPOTS[1] + Vector2(0.5, 0.5)) * cell
		draw_arc(back, cell * 0.66, -PI * 0.5, -PI * 0.5 + TAU * hold, 40, Color(1.0, 0.85, 0.4), cell * 0.1, true)
