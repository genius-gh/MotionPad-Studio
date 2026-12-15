extends SceneTree
## Pre-renders every glyph of the bundled font as a multichannel signed distance field and saves
## it as fonts/pedalpals-black.res, which the game loads instead of the .ttf. One field serves
## every size, so nothing is rasterised or uploaded to the GPU while the game runs (a new size
## of a bitmap font re-uploads its atlas and can freeze the web build for a moment). The build
## runs it before the export (game.json build.prepare).

const SIZE := 48
const RANGE := 16


func _init() -> void:
	var font := FontFile.new()
	font.data = FileAccess.get_file_as_bytes("res://fonts/pedalpals-black.ttf")
	font.multichannel_signed_distance_field = true
	font.msdf_size = SIZE
	font.msdf_pixel_range = RANGE
	font.allow_system_fallback = false
	font.render_range(0, Vector2i(SIZE, 0), 0x20, 0xFFFF)
	_repack(font, Vector2i(SIZE, 0))
	var glyphs := font.get_glyph_list(0, Vector2i(SIZE, 0)).size()
	var err := ResourceSaver.save(font, "res://fonts/pedalpals-black.res", ResourceSaver.FLAG_COMPRESS)
	if err != OK or glyphs < font.get_supported_chars().length():
		printerr("font bake failed: error %d, %d glyphs" % [err, glyphs])
		quit(1)
		return
	print("fonts/pedalpals-black.res: %d glyphs, %d texture(s)" % [glyphs, font.get_texture_count(0, Vector2i(SIZE, 0))])
	quit(0)


## Moves every glyph onto one texture: the engine spreads them over several small pages, and a
## line of text whose glyphs sit on different pages costs a draw call per page change.
func _repack(font: FontFile, size: Vector2i) -> void:
	const GAP := 4
	const WIDTH := 2048
	var pages: Array[Image] = []
	for i in font.get_texture_count(0, size):
		pages.append(font.get_texture_image(0, size, i))
	var glyphs := font.get_glyph_list(0, size)
	var rects := {}
	var x := GAP
	var y := GAP
	var row := 0
	for g in glyphs:
		var r := font.get_glyph_uv_rect(0, size, g)
		var w := int(ceil(r.size.x))
		var h := int(ceil(r.size.y))
		if x + w + GAP > WIDTH:
			x = GAP
			y += row + GAP
			row = 0
		rects[g] = Rect2i(x, y, w, h)
		x += w + GAP
		row = maxi(row, h)
	var height := 1
	while height < y + row + GAP:
		height *= 2
	var atlas := Image.create_empty(WIDTH, height, false, pages[0].get_format())
	for g in glyphs:
		var src := font.get_glyph_uv_rect(0, size, g)
		var page := font.get_glyph_texture_idx(0, size, g)
		if src.size.x <= 0.0 or page < 0:
			continue
		var dst: Rect2i = rects[g]
		atlas.blit_rect(pages[page], Rect2i(Vector2i(src.position), dst.size), dst.position)
		font.set_glyph_texture_idx(0, size, g, 0)
		font.set_glyph_uv_rect(0, size, g, Rect2(Vector2(dst.position), src.size))
	for i in range(pages.size() - 1, 0, -1):
		font.remove_texture(0, size, i)
	font.set_texture_image(0, size, 0, atlas)
