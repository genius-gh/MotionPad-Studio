extends Node2D
## One slab, drawn as a block seen from slightly above: a lit top face, a darker front face and
## a shadow on the lava. The game calls sync() each frame with the slab's state from the rules,
## and fall() / rise() on the moments it breaks and comes back; everything else animates here.
## A cracking slab is told apart by three things that do not depend on colour: a bold zig-zag
## crack, a ring that empties as the time runs out, and a "!" in it. The top's shader draws them
## (tile.gdshader): drawn as lines and arcs, they were polygons rebuilt every frame for every
## cracking slab.

const FINAL_TICKS := 24
const SIDE := Color(0.17, 0.125, 0.105)

var cell := 0
var top := Vector2(120, 80)
var thick := 14.0
var font: Font

var _top: ColorRect
var _mat: ShaderMaterial
## Shared by the calm slabs (game.gd); a slab that cracks, falls or rises uses its own [member _mat].
var calm_mat: ShaderMaterial
var _marks: Node2D
var _warn := 0.0
var _left_s := 0.0
var _final := false
var _gone := false
var _return := 0.0
var _fall := 0.0
var _rise := 0.0
var _dim := 0.0
# The body is drawn as nine-patches of one rounded-rectangle texture shared by every slab, not as
# StyleBoxFlat: a rounded StyleBoxFlat is a polygon, and the compatibility renderer gives every
# polygon its own draw call, two per slab; nine-patches with the same texture batch.
var _side := StyleBoxTexture.new()
var _shadow := StyleBoxTexture.new()
var _drawn_key := -1
var _drawn_dim := -1.0
var _params := {}
var _outlined := false


## The tops and the marks sit on their own z layers so all slab bodies draw first, then all tops,
## then all marks: the same picture, and the bodies and the marks each batch across slabs instead
## of breaking at every slab's own material.
func setup(p_cell: int, shader: Shader, p_font: Font) -> void:
	cell = p_cell
	font = p_font
	_top = ColorRect.new()
	_mat = ShaderMaterial.new()
	_mat.shader = shader
	_top.material = _mat
	_top.z_index = 1
	_top.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_top)
	_set_param("seed", float(cell) * 1.618)
	_marks = Node2D.new()
	_marks.z_index = 2
	_marks.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS
	_marks.draw.connect(_draw_marks)
	add_child(_marks)
	_shadow.modulate_color = Color(0, 0, 0, 0.38)


func set_geometry(p_top: Vector2, p_thick: float, parity: int) -> void:
	top = p_top
	thick = p_thick
	_top.size = top
	_top.position = -top * 0.5
	_top.pivot_offset = top * 0.5
	_set_param("aspect", top.x / top.y)
	_set_param("tint", float(parity))
	var radius := int(minf(top.y * 0.2, thick * 1.2))
	for sb in [_side, _shadow]:
		sb.texture = LavaDisc.rounded(radius)
		sb.set_texture_margin_all(radius + 2)
	reset()


func reset() -> void:
	_warn = 0.0
	_left_s = 0.0
	_final = false
	_gone = false
	_return = 0.0
	_fall = 0.0
	_rise = 0.0
	_top.visible = true
	_top.scale = Vector2.ONE
	_top.modulate = Color.WHITE
	_top.position = -top * 0.5
	_top.rotation = 0.0
	_drawn_key = -1
	queue_redraw()
	_marks.queue_redraw()


func fall() -> void:
	_fall = 1.0


func rise() -> void:
	_rise = 1.0


func set_dim(d: float) -> void:
	_dim = d


## The slab as the rules have it: state 0 solid, 1 cracking, 2 gone; ticks left and the length of its phase.
func sync(state: int, left: int, total: int) -> void:
	_gone = state == 2
	if state == 1:
		_warn = maxf(0.1, 1.0 - float(left) / float(maxi(total, 1)))
		_left_s = float(left) / 60.0
		_final = left <= FINAL_TICKS
	else:
		_warn = 0.0
		_final = false
	_return = clampf(1.0 - float(left) / 54.0, 0.0, 1.0) if state == 2 and left < 54 else 0.0


func _process(delta: float) -> void:
	_fall = maxf(0.0, _fall - delta * 2.4)
	_rise = maxf(0.0, _rise - delta * 3.0)
	var ms := Time.get_ticks_msec()
	var blink := 1.0 if _final and (ms / 55) % 2 == 0 else 0.0
	var show_top := not _gone or _fall > 0.0
	_top.visible = show_top
	if _fall > 0.0:
		var k := 1.0 - _fall
		_top.position = -top * 0.5 + Vector2(0, k * top.y * 0.9)
		_top.scale = Vector2.ONE * (1.0 - 0.35 * k)
		_top.rotation = 0.22 * k * (1.0 if cell % 2 == 0 else -1.0)
		_top.modulate = Color(1, 1, 1, 1.0 - k * k)
	elif _rise > 0.0:
		var k := _rise
		_top.position = -top * 0.5 + Vector2(0, k * top.y * 0.18)
		_top.scale = Vector2.ONE * (1.0 - 0.12 * k)
		_top.rotation = 0.0
		_top.modulate = Color.WHITE
	else:
		var jitter := Vector2.ZERO
		if _warn > 0.5:
			var j := (_warn - 0.5) * top.y * (0.07 if _final else 0.04)
			jitter = Vector2(randf_range(-j, j), randf_range(-j, j))
		_top.position = -top * 0.5 + jitter
		_top.scale = Vector2.ONE * (1.0 + 0.035 * blink)
		_top.rotation = 0.0
		_top.modulate = Color.WHITE
	_set_param("warn", _warn)
	_set_param("flash", maxf(0.32 * blink, 0.7 * _rise))
	_set_param("cool", _rise)
	_set_param("dim", _dim)
	_set_param("final_ring", 1.0 if _final else 0.0)
	_set_param("white", blink)
	# Calm: no warning, not moving, so drawn exactly at its cell with all effects off.
	var calm := calm_mat != null and _warn <= 0.0 and _fall <= 0.0 and _rise <= 0.0
	var want: Material = calm_mat if calm else _mat
	if _top.material != want:
		_top.material = want
	# The body's look as flags plus the dim, compared without building an array every frame.
	var key := int(_gone) | int(_fall > 0.0) << 1 | int(_rise > 0.0) << 2 | int(_return > 0.0) << 3 | int(_warn > 0.0) << 4
	if key != _drawn_key or _dim != _drawn_dim:
		_drawn_key = key
		_drawn_dim = _dim
		queue_redraw()
	var outline := _return > 0.0 and _gone
	if outline or _outlined:
		_marks.queue_redraw()
		_outlined = outline


## A material whose parameters change is uploaded again; most slabs are calm most of the time.
func _set_param(name: StringName, value: float) -> void:
	if _params.get(name) != value:
		_params[name] = value
		_mat.set_shader_parameter(name, value)


func _draw() -> void:
	if _gone and _fall <= 0.0:
		return
	var a := 1.0 - _fall * _fall
	var r := Rect2(-top * 0.5 + Vector2(0, top.y * 0.45), Vector2(top.x, top.y * 0.55 + thick))
	_shadow.modulate_color = Color(0, 0, 0, 0.38 * a)
	draw_style_box(_shadow, Rect2(r.position + Vector2(thick * 0.25, thick * 0.5), r.size))
	var side := SIDE.lerp(Color(0.62, 0.18, 0.05), _warn * 0.6)
	_side.modulate_color = Color(side.r, side.g, side.b, a) * (1.0 - 0.6 * _dim)
	_side.modulate_color.a = a
	draw_style_box(_side, r)


func _draw_marks() -> void:
	if not (_return > 0.0 and _gone):
		return
	# The slab is about to be back: a pale outline grows where it will be. Four rects, which batch.
	var pulse := 0.5 + 0.5 * sin(Time.get_ticks_msec() * 0.02)
	var t := maxf(2.0, top.y * 0.045)
	# The line is centred on the edge, as draw_rect draws an outline.
	var rect := Rect2(-top * 0.5, top).grow(-2.0 + t * 0.5)
	var c := Color(1.0, 0.85, 0.5, 0.25 + 0.5 * _return * (0.6 + 0.4 * pulse))
	_marks.draw_rect(Rect2(rect.position, Vector2(rect.size.x, t)), c)
	_marks.draw_rect(Rect2(rect.position + Vector2(0, rect.size.y - t), Vector2(rect.size.x, t)), c)
	_marks.draw_rect(Rect2(rect.position + Vector2(0, t), Vector2(t, rect.size.y - 2.0 * t)), c)
	_marks.draw_rect(Rect2(rect.position + Vector2(rect.size.x - t, t), Vector2(t, rect.size.y - 2.0 * t)), c)
