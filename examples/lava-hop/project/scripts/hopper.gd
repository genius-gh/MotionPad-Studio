extends Node2D
## A player's character. The first player is a red round blob with a circle badge, the second a
## yellow square one with a square badge, so they differ by shape as well as colour. A white rim,
## a ring on the ground and the badge keep each one findable on a small, busy board. The node sits
## on the ground; the body is drawn lifted for the hop arc.
## The body moves every frame, so it is redrawn every frame with shapes that batch and make no
## buffers (LavaDisc); the ring on the ground only moves with the node, so it is a child node drawn
## once per board size.

signal landed(at: Vector2)

const RED := Color(0.93, 0.27, 0.24)
const YELLOW := Color(1.0, 0.82, 0.16)
const RIM := Color(1, 1, 1)
const INK := Color(0.1, 0.03, 0.02)
const HOP_SECONDS := 0.18

var group := 0
var u := 90.0:
	set(value):
		if value != u:
			u = value
			if _ground:
				_ground.queue_redraw()
var ring_rx := 50.0:
	set(value):
		if value != ring_rx:
			ring_rx = value
			if _ground:
				_ground.queue_redraw()
var font: Font
var mode := 0
var protected := false
## True on the top row, or while the slab above shows its warning ring: the badge steps aside so it never covers the top bar or the ring.
var badge_aside := false
## Where the eyes look: the direction of the last hop, as a unit vector.
var look := Vector2(0, 1)

var _from := Vector2.ZERO
var _to := Vector2.ZERO
var _hop := 1.0
var _squash := 0.0
var _fall := 0.0
var _spawn := 0.0
var _bump := Vector2.ZERO
var _t := 0.0
var _hurt := 0.0
var _ground: Node2D
var _ring_box := StyleBoxFlat.new()


func setup(p_group: int, p_font: Font) -> void:
	texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS
	group = p_group
	font = p_font
	_ground = Node2D.new()
	_ground.show_behind_parent = true
	_ground.scale = Vector2(1.0, 0.5)
	_ground.draw.connect(_draw_ground)
	add_child(_ground)
	set_process(true)


func body_color() -> Color:
	return RED if group == 0 else YELLOW


func hop_to(to: Vector2) -> void:
	_from = position
	_to = to
	_hop = 0.0
	_bump = Vector2.ZERO
	look = (to - _from).normalized() if to.distance_to(_from) > 1.0 else look


func bump(dir: Vector2) -> void:
	_bump = dir
	_squash = 0.6


func place(to: Vector2) -> void:
	position = to
	_from = to
	_to = to
	_hop = 1.0
	_spawn = 1.0


func snap(to: Vector2) -> void:
	position = to
	_from = to
	_to = to
	_hop = 1.0


func burn() -> void:
	_fall = 1.0
	_hurt = 1.0


func _process(delta: float) -> void:
	_t += delta
	if _hop < 1.0:
		_hop = minf(1.0, _hop + delta / HOP_SECONDS)
		var k := _hop * _hop * (3.0 - 2.0 * _hop)
		position = _from.lerp(_to, k)
		if _hop >= 1.0:
			position = _to
			_squash = 1.0
			landed.emit(_to)
	_squash = maxf(0.0, _squash - delta * 7.5)
	_fall = maxf(0.0, _fall - delta * 1.7)
	_spawn = maxf(0.0, _spawn - delta * 2.6)
	_hurt = maxf(0.0, _hurt - delta * 2.0)
	_bump = _bump.move_toward(Vector2.ZERO, delta * 6.0)
	_ground.visible = not (mode == LavaConfig.Mode.FALLING and _fall <= 0.0)
	_ground.modulate.a = _alpha()
	queue_redraw()


func _alpha() -> float:
	var alpha := 1.0
	if mode == LavaConfig.Mode.GHOST:
		alpha = 0.55
	elif mode == LavaConfig.Mode.AWAY:
		alpha = 0.35
	if protected and int(_t * 12.0) % 2 == 0:
		alpha *= 0.5
	return alpha


func _draw() -> void:
	if mode == LavaConfig.Mode.FALLING and _fall <= 0.0:
		return
	var alpha := _alpha()
	var ghost := mode == LavaConfig.Mode.GHOST
	var lift := 0.0
	if _hop < 1.0:
		lift = sin(PI * _hop) * u * 0.62
	if ghost:
		lift += sin(_t * 3.0) * u * 0.08 + u * 0.1
	var drop := _spawn * _spawn * u * 3.0
	var col := body_color()
	if _spawn > 0.0:
		draw_set_transform(Vector2.ZERO, 0.0, Vector2(1.0, 0.5))
		draw_arc(Vector2.ZERO, ring_rx * (1.0 + 1.2 * (1.0 - _spawn)), 0.0, TAU, 56, Color(1.0, 1.0, 1.0, _spawn), 0.1 * u, true)
	var s := _squash
	var sx := 1.0 + 0.2 * s
	var sy := 1.0 - 0.2 * s
	if _hop < 1.0:
		sx = 1.0 - 0.1 * sin(PI * _hop)
		sy = 1.0 + 0.14 * sin(PI * _hop)
	var scale_all := 1.0
	var rot := 0.0
	if _fall > 0.0:
		var k := 1.0 - _fall
		scale_all = 1.0 - k * 0.95
		rot = k * 1.4
		lift -= k * u * 0.5
		col = col.lerp(Color(1.0, 0.45, 0.05), k)
	var off := _bump * u * 0.25
	draw_set_transform(Vector2(off.x, -lift - drop + off.y), rot, Vector2(sx, sy) * scale_all)
	var c := Vector2(0, -0.46 * u)
	if group == 0:
		var r := 0.43 * u
		LavaDisc.draw(self, c + Vector2(-0.3 * u, -0.34 * u), 0.15 * u, Color(RIM, alpha))
		LavaDisc.draw(self, c + Vector2(0.3 * u, -0.34 * u), 0.15 * u, Color(RIM, alpha))
		LavaDisc.draw(self, c + Vector2(-0.3 * u, -0.34 * u), 0.1 * u, Color(col, alpha))
		LavaDisc.draw(self, c + Vector2(0.3 * u, -0.34 * u), 0.1 * u, Color(col, alpha))
		LavaDisc.draw(self, c, r + 0.07 * u, Color(RIM, alpha))
		LavaDisc.draw(self, c, r + 0.025 * u, Color(INK, alpha))
		LavaDisc.draw(self, c, r, Color(col, alpha))
		LavaDisc.draw(self, c + Vector2(0, 0.12 * u), r * 0.62, Color(1.0, 0.62, 0.5, alpha))
	else:
		var w := 0.86 * u
		var h := 0.8 * u
		var rect := Rect2(c - Vector2(w, h) * 0.5, Vector2(w, h))
		var horn_y := rect.position.y
		for sgn in [-1.0, 1.0]:
			var hx: float = sgn * 0.27 * u
			LavaDisc.draw_shape(self, PackedVector2Array([Vector2(hx - 0.13 * u, horn_y + 0.03 * u), Vector2(hx + 0.13 * u, horn_y + 0.03 * u), Vector2(hx, horn_y - 0.2 * u)]), Color(RIM, alpha))
		LavaDisc.draw_rounded(self, rect.grow(0.07 * u), 0.2 * u, Color(RIM, alpha))
		LavaDisc.draw_rounded(self, rect.grow(0.025 * u), 0.2 * u, Color(INK, alpha))
		LavaDisc.draw_rounded(self, rect, 0.2 * u, Color(col, alpha))
		draw_rect(Rect2(rect.position + Vector2(0.1 * u, 0.5 * h), Vector2(w - 0.2 * u, 0.4 * h)), Color(1.0, 0.93, 0.55, alpha * 0.8))
	# Eyes.
	var look_off := look * 0.05 * u
	for sgn in [-1.0, 1.0]:
		var e := c + Vector2(sgn * 0.17 * u, -0.04 * u)
		LavaDisc.draw(self, e, 0.115 * u, Color(1, 1, 1, alpha))
		LavaDisc.draw(self, e + look_off, 0.06 * u, Color(INK, alpha))
	# Feet.
	for sgn in [-1.0, 1.0]:
		LavaDisc.draw(self, Vector2(sgn * 0.2 * u, -0.03 * u), 0.1 * u, Color(INK, alpha))
	draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)
	if _fall > 0.0:
		return
	var bob := sin(_t * 4.0) * u * 0.03
	if badge_aside:
		_draw_badge(Vector2((-0.78 if group == 0 else 0.78) * u, -lift - drop - 0.7 * u + bob), alpha)
	else:
		_draw_badge(Vector2(0, -lift - drop - 1.28 * u + bob), alpha)
	if mode == LavaConfig.Mode.AWAY:
		_text("z Z", Vector2(0.35 * u, -lift - 1.0 * u), int(0.34 * u), Color(1, 1, 1, 0.9))
	if _hurt > 0.0 and int(_t * 14.0) % 2 == 0:
		LavaDisc.draw(self, c + Vector2(0, -lift), 0.5 * u, Color(1.0, 0.2, 0.1, 0.3 * _hurt))


## The shadow and the ring on the ground, in the child node's own space (squashed to an ellipse by
## its scale); the node's modulate carries the ghost, away and protection fades.
func _draw_ground() -> void:
	var col := body_color()
	var rx := ring_rx
	LavaDisc.draw(_ground, Vector2.ZERO, rx * 0.92, Color(0, 0, 0, 0.28))
	if group == 0:
		_ground.draw_arc(Vector2.ZERO, rx, 0.0, TAU, 56, RIM, 0.16 * u, true)
		_ground.draw_arc(Vector2.ZERO, rx, 0.0, TAU, 56, col, 0.09 * u, true)
	else:
		_ring_box.draw_center = false
		_ring_box.set_corner_radius_all(int(rx * 0.35))
		_ring_box.set_border_width_all(int(0.16 * u))
		_ring_box.border_color = RIM
		_ground.draw_style_box(_ring_box, Rect2(Vector2(-rx, -rx), Vector2(rx, rx) * 2.0))
		_ring_box.set_border_width_all(int(0.09 * u))
		_ring_box.border_color = col
		_ground.draw_style_box(_ring_box, Rect2(Vector2(-rx, -rx), Vector2(rx, rx) * 2.0))


func _draw_badge(at: Vector2, alpha: float) -> void:
	var col := body_color()
	var r := 0.25 * u
	LavaDisc.draw_shape(self, PackedVector2Array([at + Vector2(-0.1 * u, r * 0.9), at + Vector2(0.1 * u, r * 0.9), at + Vector2(0, r * 1.45)]), Color(RIM, alpha))
	var ink := Color(1, 1, 1, alpha) if group == 0 else Color(INK, alpha)
	if group == 0:
		LavaDisc.draw(self, at, r + 0.05 * u, Color(RIM, alpha))
		LavaDisc.draw(self, at, r, Color(col, alpha).darkened(0.1))
	else:
		var rect := Rect2(at - Vector2(r, r), Vector2(r, r) * 2.0)
		LavaDisc.draw_rounded(self, rect.grow(0.05 * u), 0.08 * u, Color(RIM, alpha))
		LavaDisc.draw_rounded(self, rect, 0.08 * u, Color(col, alpha))
	_text(str(group + 1), at + Vector2(0, 0.13 * u), int(0.42 * u), ink)


func _text(text: String, at: Vector2, size: int, color: Color) -> void:
	var w := font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, size).x
	draw_string(font, at + Vector2(-w * 0.5, 0), text, HORIZONTAL_ALIGNMENT_LEFT, -1, size, color)
