class_name Art
extends Node
## Every small picture the race and the menus show, painted once into one texture when the game
## starts. A view then draws a picture as a textured rectangle. The engine batches rectangles
## that share a texture into a few draw calls and builds no vertex buffers for them; the same
## shapes drawn directly cost a draw call and fresh buffers each, every frame (the phone's frame
## rate and the web build's memory both paid for that).
##
## The pictures are painted on a transparent background, which stores them premultiplied by
## their alpha: every item that draws them uses `material` (premultiplied blending), and the
## colour a picture is tinted with goes through pm() first.

## Texture pixels per world unit. The largest use is a kart on the podium (1.9 units per pixel on
## a 1080-line canvas); mipmaps keep the far smaller uses smooth.
const RES := 2.0
const WIDTH := 1024
const PAD := 6
## Radius of the round pictures every circle is drawn from.
const DISC_R := 64.0
const DOT_R := 8.0
const RING_W := 6.0

var font: Font
var texture: Texture2D
var material := CanvasItemMaterial.new()
var _specs: Array[Dictionary] = []
var _cells := {}


class Painter extends Node2D:
	var specs: Array[Dictionary] = []

	func _draw() -> void:
		for s in specs:
			var cell: Rect2 = s["cell"]
			var res: float = s["res"]
			var box: Rect2 = s["box"]
			draw_set_transform(cell.position + Vector2(PAD, PAD) - box.position * res, 0.0, Vector2(res, res))
			s["paint"].call(self)
		draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)


func _init() -> void:
	material.blend_mode = CanvasItemMaterial.BLEND_MODE_PREMULT_ALPHA


## Paints the atlas; `texture` is set a frame later (the GPU draws it, then it is read back so it
## can carry mipmaps).
func build() -> void:
	_define()
	var height := _pack()
	var viewport := SubViewport.new()
	viewport.disable_3d = true
	viewport.transparent_bg = true
	viewport.size = Vector2i(WIDTH, height)
	viewport.render_target_update_mode = SubViewport.UPDATE_ONCE
	var painter := Painter.new()
	painter.specs = _specs
	viewport.add_child(painter)
	add_child(viewport)
	await RenderingServer.frame_post_draw
	var image := viewport.get_texture().get_image()
	image.generate_mipmaps()
	texture = ImageTexture.create_from_image(image)
	viewport.queue_free()


## Makes `item` draw atlas pictures correctly: premultiplied blending, mipmaps when shrunk.
func prepare(item: CanvasItem) -> void:
	item.material = material
	item.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS


static func pm(c: Color) -> Color:
	return Color(c.r * c.a, c.g * c.a, c.b * c.a, c.a)


# ------------------------------------------------------------------ drawing

## A picture with its own origin at `at`, scaled (a negative axis mirrors it about the origin).
func sprite(ci: CanvasItem, name: String, at: Vector2, scale: Variant = 1.0, tint := Color.WHITE) -> void:
	var c: Dictionary = _cells[name]
	var k: Vector2 = scale if scale is Vector2 else Vector2(scale, scale)
	var box: Rect2 = c["box"]
	var a := at + box.position * k
	var b := at + box.end * k
	var src: Rect2 = c["src"]
	if k.x < 0.0:
		src = Rect2(src.position, Vector2(-src.size.x, src.size.y))
	if k.y < 0.0:
		src = Rect2(src.position, Vector2(src.size.x, -src.size.y))
	ci.draw_texture_rect_region(texture, Rect2(a.min(b), (b - a).abs()), src, pm(tint))


## A solid rectangle, from the atlas so it batches with the pictures around it.
func rect(ci: CanvasItem, r: Rect2, tint: Color) -> void:
	if r.size.x <= 0.0 or r.size.y <= 0.0:
		return
	ci.draw_texture_rect_region(texture, r, _cells["white"]["src"], pm(tint))


## An outline of a rectangle, `width` wide, inside the rectangle.
func frame(ci: CanvasItem, r: Rect2, tint: Color, width: float) -> void:
	rect(ci, Rect2(r.position, Vector2(r.size.x, width)), tint)
	rect(ci, Rect2(r.position + Vector2(0.0, r.size.y - width), Vector2(r.size.x, width)), tint)
	rect(ci, Rect2(r.position + Vector2(0.0, width), Vector2(width, r.size.y - width * 2.0)), tint)
	rect(ci, Rect2(r.position + Vector2(r.size.x - width, width), Vector2(width, r.size.y - width * 2.0)), tint)


func disc(ci: CanvasItem, center: Vector2, radius: float, tint: Color) -> void:
	if radius <= DOT_R * 1.5:
		sprite(ci, "dot", center, radius / DOT_R, tint)
	else:
		sprite(ci, "disc", center, radius / DISC_R, tint)


## A circle's outline, about `width` wide.
func ring(ci: CanvasItem, center: Vector2, radius: float, width: float, tint: Color) -> void:
	var name := "ring"
	var r0 := DISC_R
	var w0 := RING_W
	for other in RING_SIZES:
		if absf(other.y / other.x - width / maxf(radius, 0.01)) < absf(w0 / r0 - width / maxf(radius, 0.01)):
			name = "ring_%d_%d" % [other.x, other.y]
			r0 = other.x
			w0 = other.y
	sprite(ci, name, center, radius / r0, tint)


## A player's shape (Look.CIRCLE ...), filled, with an outline about `width` wide.
func shape(ci: CanvasItem, kind: int, center: Vector2, r: float, fill: Color, outline: Color, width := 4.0) -> void:
	var k := r / SHAPE_R
	sprite(ci, "shape_fill_%d" % kind, center, k, fill)
	if width > 0.0:
		sprite(ci, "shape_line_%d" % kind, center, k, outline)


## A rounded rectangle, filled, with an outline `width` wide centred on its edge (as
## Look.rounded_rect draws it). The corners come from the round pictures, the rest is solid.
func plate(ci: CanvasItem, r: Rect2, radius: float, fill: Color, outline := Color(0, 0, 0, 0), width := 0.0) -> void:
	var rad := minf(radius, minf(r.size.x, r.size.y) * 0.5)
	if fill.a > 0.0:
		var q := Rect2(-DISC_R, -DISC_R, DISC_R, DISC_R)
		_corners(ci, r, rad, "disc", q, fill)
		rect(ci, Rect2(r.position + Vector2(rad, 0.0), Vector2(r.size.x - rad * 2.0, r.size.y)), fill)
		rect(ci, Rect2(r.position + Vector2(0.0, rad), Vector2(rad, r.size.y - rad * 2.0)), fill)
		rect(ci, Rect2(r.position + Vector2(r.size.x - rad, rad), Vector2(rad, r.size.y - rad * 2.0)), fill)
	if width > 0.0 and outline.a > 0.0:
		var name := _corner_ring(rad, width)
		var c: Dictionary = _cells[name]
		var ro: float = c["outer"]
		_corners(ci, r, rad, name, Rect2(-ro, -ro, ro, ro), outline, ro / float(c["r"]))
		var h := width * 0.5
		rect(ci, Rect2(r.position + Vector2(rad, -h), Vector2(r.size.x - rad * 2.0, width)), outline)
		rect(ci, Rect2(r.position + Vector2(rad, r.size.y - h), Vector2(r.size.x - rad * 2.0, width)), outline)
		rect(ci, Rect2(r.position + Vector2(-h, rad), Vector2(width, r.size.y - rad * 2.0)), outline)
		rect(ci, Rect2(r.position + Vector2(r.size.x - h, rad), Vector2(width, r.size.y - rad * 2.0)), outline)


# The four corners of a rounded rectangle from one quarter (`quarter`, in the picture's units, the
# top-left one) of a round picture whose centre sits `rad` in from each corner. `grow` is how far
# the quarter reaches past the radius, relative to it (an outline sticks out by half its width).
func _corners(ci: CanvasItem, r: Rect2, rad: float, name: String, quarter: Rect2, tint: Color, grow := 1.0) -> void:
	var c: Dictionary = _cells[name]
	var box: Rect2 = c["box"]
	var res: float = c["res"]
	var src: Rect2 = c["src"]
	var s := Rect2(src.position + (quarter.position - box.position) * res, quarter.size * res)
	var size := Vector2(rad, rad) * grow
	var inset := Vector2(rad, rad) - size
	var spots := [
		[r.position + inset, false, false],
		[Vector2(r.end.x - rad, r.position.y + inset.y), true, false],
		[Vector2(r.position.x + inset.x, r.end.y - rad), false, true],
		[r.end - Vector2(rad, rad), true, true],
	]
	for spot in spots:
		var src_flip := Rect2(s.position, Vector2(-s.size.x if spot[1] else s.size.x, -s.size.y if spot[2] else s.size.y))
		var at: Vector2 = spot[0]
		ci.draw_texture_rect_region(texture, Rect2(at, size), src_flip, pm(tint))


func _corner_ring(rad: float, width: float) -> String:
	var best := ""
	var err := INF
	for pair in CORNER_RINGS:
		var e := absf(pair.x - rad) / maxf(rad, 1.0) + absf(pair.y - width) / maxf(width, 1.0) * 2.0
		if e < err:
			err = e
			best = "corner_%d_%d" % [pair.x, pair.y]
	return best


# ------------------------------------------------------------------ the pictures

const SHAPE_R := 26.0
const SHAPE_W := 5.0
## Outlined rings in other proportions than "ring": (radius, width).
const RING_SIZES: Array[Vector2i] = [Vector2i(24, 3), Vector2i(34, 8), Vector2i(112, 8), Vector2i(12, 3)]
## The corner outlines of the rounded rectangles the screens use: (radius, width).
const CORNER_RINGS: Array[Vector2i] = [Vector2i(22, 3), Vector2i(14, 4), Vector2i(30, 10), Vector2i(30, 4),
	Vector2i(18, 5), Vector2i(27, 4), Vector2i(8, 2), Vector2i(26, 6), Vector2i(20, 4), Vector2i(12, 3)]


func _add(name: String, box: Rect2, paint: Callable, res := RES, extra := {}) -> void:
	var spec := { "name": name, "box": box, "paint": paint, "res": res }
	spec.merge(extra)
	_specs.append(spec)


func _define() -> void:
	_specs.clear()
	# White up to the cell's edges, so a shrunk (mipmapped) rectangle stays white.
	var margin := float(PAD) / RES
	_add("white", Rect2(0, 0, 4, 4), func(ci: CanvasItem) -> void: ci.draw_rect(Rect2(-margin, -margin, 4.0 + margin * 2.0, 4.0 + margin * 2.0), Color.WHITE))
	_add("disc", Rect2(-DISC_R - 1, -DISC_R - 1, DISC_R * 2 + 2, DISC_R * 2 + 2), func(ci: CanvasItem) -> void: ci.draw_circle(Vector2.ZERO, DISC_R, Color.WHITE, true, -1.0, true))
	_add("dot", Rect2(-DOT_R - 1, -DOT_R - 1, DOT_R * 2 + 2, DOT_R * 2 + 2), func(ci: CanvasItem) -> void: ci.draw_circle(Vector2.ZERO, DOT_R, Color.WHITE, true, -1.0, true))
	var ro := DISC_R + RING_W
	_add("ring", Rect2(-ro, -ro, ro * 2, ro * 2), func(ci: CanvasItem) -> void: ci.draw_arc(Vector2.ZERO, DISC_R, 0.0, TAU, 96, Color.WHITE, RING_W, true))
	for size in RING_SIZES:
		var r := float(size.x)
		var w := float(size.y)
		var o := r + w
		_add("ring_%d_%d" % [size.x, size.y], Rect2(-o, -o, o * 2, o * 2), func(ci: CanvasItem) -> void: ci.draw_arc(Vector2.ZERO, r, 0.0, TAU, 64, Color.WHITE, w, true), RES if r < 60.0 else 1.0)
	for pair in CORNER_RINGS:
		var r := float(pair.x)
		var w := float(pair.y)
		var o := r + w * 0.5
		var reach := o + 1.0
		_add("corner_%d_%d" % [pair.x, pair.y], Rect2(-reach, -reach, reach, reach),
			func(ci: CanvasItem) -> void: ci.draw_arc(Vector2.ZERO, r, PI, PI * 1.5 + 0.02, 24, Color.WHITE, w, true),
			RES, { "r": r, "outer": reach })
	for kind in 4:
		var k := kind
		var reach := SHAPE_R * 1.15 + SHAPE_W
		_add("shape_fill_%d" % kind, Rect2(-reach, -reach, reach * 2, reach * 2), func(ci: CanvasItem) -> void: Look.paint_shape(ci, k, Vector2.ZERO, SHAPE_R, Color.WHITE, Color(0, 0, 0, 0), 0.0))
		_add("shape_line_%d" % kind, Rect2(-reach, -reach, reach * 2, reach * 2), func(ci: CanvasItem) -> void: Look.paint_shape(ci, k, Vector2.ZERO, SHAPE_R, Color(0, 0, 0, 0), Color.WHITE, SHAPE_W))
	for seat in 4:
		var s := seat
		_add("kart_base_%d" % seat, KartArt.BASE_BOX, func(ci: CanvasItem) -> void: KartArt.paint_base(ci, s))
		_add("kart_rider_%d" % seat, KartArt.RIDER_BOX, func(ci: CanvasItem) -> void: KartArt.paint_rider(ci, s))
	_add("foot", KartArt.FOOT_BOX, func(ci: CanvasItem) -> void: KartArt.paint_foot(ci, false))
	_add("foot_lit", KartArt.FOOT_BOX, func(ci: CanvasItem) -> void: KartArt.paint_foot(ci, true))
	_add("shield", KartArt.SHIELD_BOX, func(ci: CanvasItem) -> void: KartArt.paint_shield(ci))
	_add("flame", KartArt.FLAME_BOX, func(ci: CanvasItem) -> void: KartArt.paint_flame(ci))
	_add("pointer", Rect2(-12, -1, 24, 18), func(ci: CanvasItem) -> void: ci.draw_colored_polygon(PackedVector2Array([Vector2(-11, 0), Vector2(11, 0), Vector2(0, 16)]), Color.WHITE))
	for n in 4:
		var label := str(n + 1)
		_add("digit_%d" % (n + 1), Rect2(-12, -15, 24, 30), func(ci: CanvasItem) -> void: Look.text(ci, font, label, Vector2.ZERO, 24, Color.WHITE))
	_add("crown", Rect2(-2, -2, 49, 32), func(ci: CanvasItem) -> void: Look.paint_crown(ci, Vector2.ZERO, 1.9, Color.WHITE))
	_add("tick", Rect2(-18, -18, 36, 36), func(ci: CanvasItem) -> void: Look.paint_tick(ci, Vector2.ZERO))
	_add("zip", ItemArt.ZIP_BOX, func(ci: CanvasItem) -> void: ItemArt.paint_zip(ci))
	_add("zip_glow", ItemArt.CHEVRON_BOX, func(ci: CanvasItem) -> void: ItemArt.paint_chevron(ci))
	for v in ItemArt.PUDDLE_SHAPES:
		var phase := float(v) * TAU / float(ItemArt.PUDDLE_SHAPES)
		_add("puddle_%d" % v, ItemArt.PUDDLE_BOX, func(ci: CanvasItem) -> void: ItemArt.paint_puddle(ci, phase))
	_add("bubble", ItemArt.BUBBLE_BOX, func(ci: CanvasItem) -> void: ItemArt.paint_bubble(ci))
	for i in TrackData.IDS.size():
		var id := TrackData.IDS[i]
		var box := Hud.preview_box(id)
		_add("preview_%s" % id, box, func(ci: CanvasItem) -> void: Hud.paint_preview(ci, id), 1.0)


# Shelf packing, tallest first. Returns the texture's height.
func _pack() -> int:
	_cells.clear()
	var order := _specs.duplicate()
	order.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return a["box"].size.y * a["res"] > b["box"].size.y * b["res"])
	var x := 0
	var y := 0
	var row := 0
	for s in order:
		var size := Vector2i((s["box"].size * float(s["res"])).ceil()) + Vector2i(PAD * 2, PAD * 2)
		if x + size.x > WIDTH:
			x = 0
			y += row
			row = 0
		var cell := Rect2(Vector2(x, y), Vector2(size))
		s["cell"] = cell
		var src := Rect2(cell.position + Vector2(PAD, PAD), s["box"].size * float(s["res"]))
		if s["name"] == "white":
			src = Rect2(cell.position + Vector2(PAD, PAD) + Vector2(2, 2), Vector2(4, 4))
		var entry := { "src": src, "box": s["box"], "res": s["res"] }
		for key in ["r", "outer"]:
			if s.has(key):
				entry[key] = s[key]
		_cells[s["name"]] = entry
		x += size.x
		row = maxi(row, size.y)
	return y + row
