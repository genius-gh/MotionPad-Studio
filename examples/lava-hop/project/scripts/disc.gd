class_name LavaDisc
## Filled circles drawn as one shared texture instead of draw_circle: draw_circle is a polygon, and
## the compatibility renderer gives every polygon its own draw call and, in a node redrawn every
## frame, a new vertex buffer every frame. Textured rects with one texture batch.

static var _tex: Texture2D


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
