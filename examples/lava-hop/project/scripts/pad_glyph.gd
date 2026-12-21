extends Node2D
## One player's four cells as they lie once the mat is taken apart: a plus, front on top, back at
## the bottom, left and right beside. Each tile shows what it does (a triangle pointing the way the
## character hops) and, when the name is one character, its name: a longer one (English) cannot be
## read at this size on a phone, and the plus and the triangle say it already. The first player's
## tiles are circles and red, the second player's rounded squares and yellow, so colour is never the
## only cue. A tile lights up while a foot is on it.
## It is drawn again only when what it shows changes (set_state, labels): a redraw every frame would
## rebuild its shapes every frame.

const INK := Color(0.1, 0.03, 0.02)
## Where each action sits in the plus, in grid units (column, row): front, back, left, right.
const SPOTS := [Vector2(1, 0), Vector2(1, 2), Vector2(0, 1), Vector2(2, 1)]

var group := 0
var side := 200.0
var font: Font
## The names of front, back, left and right in the language on screen.
var labels: Array = ["", "", "", ""]
## Which of the four actions a foot is on now: Dir -> true.
var held := {}
var dim := 0.0
## 0 to 1: how far the captain's hold-to-leave has got on the back tile.
var hold := 0.0


func setup(p_group: int, p_font: Font) -> void:
	group = p_group
	font = p_font
	texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS


func set_labels(names: Array) -> void:
	labels = names
	queue_redraw()


func set_state(p_held: Dictionary, p_dim: float, p_hold: float) -> void:
	if p_held == held and p_dim == dim and p_hold == hold:
		return
	held = p_held
	dim = p_dim
	hold = p_hold
	queue_redraw()


func _draw() -> void:
	var cell := side / 3.0
	var pad := cell * 0.06
	var colour := Color(0.93, 0.27, 0.24) if group == 0 else Color(1.0, 0.82, 0.16)
	var a := 1.0 - dim
	var mid := Rect2(Vector2(cell, cell) + Vector2(pad, pad), Vector2(cell, cell) - Vector2(pad, pad) * 2.0)
	var boxes: Array[Rect2] = []
	for mine in 4:
		var rect := Rect2(SPOTS[mine] * cell + Vector2(pad, pad), Vector2(cell, cell) - Vector2(pad, pad) * 2.0)
		boxes.append(rect.grow(cell * 0.05) if held.has(mine) else rect)
	# All fills, then all arrows, then all names: each kind shares a texture, so it batches.
	_fill(mid.grow(-cell * 0.22), cell, Color(colour, 0.16 * a))
	for mine in 4:
		if held.has(mine):
			_fill(boxes[mine], cell, Color(1, 1, 1, a))
			_fill(boxes[mine].grow(-cell * 0.08), cell, Color(colour, a))
		else:
			_fill(boxes[mine], cell, Color(colour, a))
	var k := cell * 0.2
	for mine in 4:
		var named := String(labels[mine]).length() == 1
		var centre := boxes[mine].get_center() + Vector2(0, -cell * 0.1 if named else 0.0)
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
		LavaDisc.draw_shape(self, tri, Color(INK, a))
	for mine in 4:
		var text: String = labels[mine]
		if text.length() != 1:
			continue
		var fs := int(cell * 0.3)
		var w := font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, fs).x
		draw_string(font, boxes[mine].get_center() + Vector2(-w * 0.5, cell * 0.36), text, HORIZONTAL_ALIGNMENT_LEFT, -1, fs, Color(INK, a))
	if hold > 0.0:
		var back := (SPOTS[1] + Vector2(0.5, 0.5)) * cell
		draw_arc(back, cell * 0.66, -PI * 0.5, -PI * 0.5 + TAU * hold, 40, Color(1.0, 0.85, 0.4), cell * 0.1, true)


func _fill(rect: Rect2, cell: float, colour: Color) -> void:
	if group == 0:
		LavaDisc.draw(self, rect.get_center(), minf(rect.size.x, rect.size.y) * 0.5, colour)
	else:
		LavaDisc.draw_rounded(self, rect, cell * 0.18, colour)
