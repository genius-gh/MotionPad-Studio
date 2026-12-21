class_name LavaDisc
## Filled circles, rounded boxes and small convex shapes drawn so that they batch: draw_circle,
## StyleBoxFlat and draw_colored_polygon are polygons, and the compatibility renderer gives every
## polygon its own draw call and, in a node redrawn every frame, a new vertex buffer and vertex
## array every frame. Textured rects, nine-patches and primitives sharing a texture batch into a
## few draw calls and make no GL objects.

static var _tex: Texture2D
static var _round_tex := {}


static func texture() -> Texture2D:
	if _tex == null:
		var size := 128
		var img := Image.create(size, size, false, Image.FORMAT_RGBA8)
		var r := size * 0.5
		for y in size:
			for x in size:
				var d := Vector2(x + 0.5 - r, y + 0.5 - r).length()
				img.set_pixel(x, y, Color(1, 1, 1, clampf(r - d, 0.0, 1.0)))
		img.generate_mipmaps()
		_tex = ImageTexture.create_from_image(img)
	return _tex


## Draws a filled circle on [param item]; the item's texture_filter should use mipmaps.
static func draw(item: CanvasItem, center: Vector2, radius: float, color: Color) -> void:
	item.draw_texture_rect(texture(), Rect2(center - Vector2(radius, radius), Vector2(radius, radius) * 2.0), false, color)


## A white rounded rectangle with [param radius] corners and a one-pixel soft edge, as StyleBoxFlat
## draws it; margins of radius + 2 leave a 2-pixel centre that stretches.
static func rounded(radius: int) -> Texture2D:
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


## A filled box with rounded corners on [param item], a nine-patch of [method rounded]. The radius
## is capped at half the shorter side, as StyleBoxFlat caps it.
static func draw_rounded(item: CanvasItem, rect: Rect2, radius: float, color: Color) -> void:
	var r := clampi(int(radius), 0, maxi(0, int(minf(rect.size.x, rect.size.y) * 0.5) - 2))
	var tex := rounded(r)
	var m := Vector2(r + 2, r + 2)
	RenderingServer.canvas_item_add_nine_patch(item.get_canvas_item(), rect, Rect2(Vector2.ZERO, tex.get_size()), tex.get_rid(), m, m, RenderingServer.NINE_PATCH_STRETCH, RenderingServer.NINE_PATCH_STRETCH, true, color)


## A filled triangle or convex quad (points in order round its edge) as one primitive.
static func draw_shape(item: CanvasItem, points: PackedVector2Array, color: Color) -> void:
	item.draw_primitive(points, PackedColorArray([color]), PackedVector2Array())
