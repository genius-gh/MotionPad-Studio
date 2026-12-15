extends Node2D
## One slab, drawn as a block seen from slightly above: a lit top face, a darker front face and
## a shadow on the lava. The game calls sync() each frame with the slab's state from the rules,
## and fall() / rise() on the moments it breaks and comes back; everything else animates here.
## A cracking slab is told apart by three things that do not depend on colour: a bold zig-zag
## crack, a ring that empties as the time runs out, and a "!" in it.

const FINAL_TICKS := 24
const SIDE := Color(0.17, 0.125, 0.105)
const HOT := Color(1.0, 0.62, 0.12)
const HOT_WHITE := Color(1.0, 0.97, 0.85)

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
static var _round_tex := {}
var _side := StyleBoxTexture.new()
var _shadow := StyleBoxTexture.new()
var _drawn_key := -1
var _drawn_dim := -1.0
var _params := {}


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
		sb.texture = _rounded(radius)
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
	if _warn > 0.0 or _return > 0.0 or _fall > 0.0 or _rise > 0.0:
		_marks.queue_redraw()


## A material whose parameters change is uploaded again; most slabs are calm most of the time.
func _set_param(name: StringName, value: float) -> void:
	if _params.get(name) != value:
		_params[name] = value
		_mat.set_shader_parameter(name, value)


## A white rounded rectangle with [param radius] corners and a one-pixel soft edge, as StyleBoxFlat
## draws it; margins of radius + 2 leave a 2-pixel centre that stretches.
static func _rounded(radius: int) -> Texture2D:
	if _round_tex.has(radius):
		return _round_tex[radius]
	var size := 2 * radius + 6
	var img := Image.create(size, size, false, Image.FORMAT_RGBA8)
	var r := float(radius)
	for y in size:
		for x in size:
			var p := Vector2(x + 0.5, y + 0.5)
			var c := Vector2(clampf(p.x, r, size - r), clampf(p.y, r, size - r))
			img.set_pixel(x, y, Color(1, 1, 1, clampf(r - p.distance_to(c) + 0.5, 0.0, 1.0) if r > 0.0 else 1.0))
	var tex := ImageTexture.create_from_image(img)
	_round_tex[radius] = tex
	return tex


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
	var w := top.x
	var h := top.y
	if _return > 0.0 and _gone:
		# The slab is about to be back: a pale outline grows where it will be.
		var pulse := 0.5 + 0.5 * sin(Time.get_ticks_msec() * 0.02)
		var rect := Rect2(-top * 0.5, top)
		var c := Color(1.0, 0.85, 0.5, 0.25 + 0.5 * _return * (0.6 + 0.4 * pulse))
		_marks.draw_rect(rect.grow(-2), c, false, maxf(2.0, h * 0.045))
	if _warn <= 0.0 or _gone:
		return
	var ms := Time.get_ticks_msec()
	var white := _final and (ms / 55) % 2 == 0
	var hot := HOT.lerp(Color(1.0, 0.22, 0.04), _warn)
	if white:
		hot = HOT_WHITE
	var z := PackedVector2Array([
		Vector2(-0.40 * w, -0.16 * h), Vector2(-0.24 * w, 0.14 * h), Vector2(-0.09 * w, -0.2 * h),
		Vector2(0.07 * w, 0.2 * h), Vector2(0.22 * w, -0.14 * h), Vector2(0.40 * w, 0.16 * h)])
	var a := clampf(_warn * 2.2, 0.0, 1.0)
	_marks.draw_polyline(z, Color(0.12, 0.03, 0.01, 0.9 * a), h * 0.13, true)
	_marks.draw_polyline(z, Color(hot, a), h * 0.075, true)
	# The countdown ring with a "!" in it.
	var rr := minf(h * 0.3, w * 0.2)
	var ww := rr * 0.42 * (1.3 if _final else 1.0)
	LavaDisc.draw(_marks, Vector2.ZERO, rr + ww * 0.9, Color(0.08, 0.025, 0.012, 0.88))
	_marks.draw_arc(Vector2.ZERO, rr, 0.0, TAU, 48, Color(0.35, 0.12, 0.05, 0.95), ww, true)
	var left_frac := clampf(1.0 - _warn, 0.0, 1.0)
	_marks.draw_arc(Vector2.ZERO, rr, -PI * 0.5, -PI * 0.5 + TAU * left_frac, 48, hot, ww, true)
	var bar := Rect2(Vector2(-rr * 0.13, -rr * 0.5), Vector2(rr * 0.26, rr * 0.62))
	_marks.draw_rect(bar, HOT_WHITE if not white else Color(0.9, 0.2, 0.05))
	LavaDisc.draw(_marks, Vector2(0, rr * 0.38), rr * 0.15, HOT_WHITE if not white else Color(0.9, 0.2, 0.05))
