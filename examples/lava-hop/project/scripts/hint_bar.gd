extends Node2D
## The menus' fixed hint bar, drawn the way the kit's board draws it: each entry is the captain's
## own four tiles with the one to step lit, then its word (MatMenu.hint_items), so nobody has to
## read a tile's name to know where to step. An entry the glyph cannot place is its words alone.
## Drawn again only when an entry or the captain's colour changes.

const TEXT := Color(1.0, 0.95, 0.88)
const OUTLINE := Color(0.12, 0.035, 0.02)
## Text size in logical pixels; a three-row glyph stands 1.5 times as tall.
const SIZE := 54
const GAP := 40.0
const WIDTH := 1820.0
## The fonts are distance fields of this size; their outlines are given in its pixels.
const FIELD_SIZE := 48.0

var font: Font
var _items: Array[Dictionary] = []
var _lit := Color.WHITE
var _shown := ""


func setup(p_font: Font) -> void:
	font = p_font
	texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS


## Shows these entries, centred on x with their middle at y, the glyphs lit in this colour.
func show_items(items: Array[Dictionary], lit: Color, at: Vector2) -> void:
	var key := "%s|%s|%s" % [str(items), lit, at]
	if key == _shown:
		return
	_shown = key
	_items = items
	_lit = lit
	var total := _width()
	var k := minf(1.0, WIDTH / maxf(total, 1.0))
	scale = Vector2(k, k)
	position = at - Vector2(total * k * 0.5, 0.0)
	queue_redraw()


## Drawn again on the next show_items even if nothing changed: the font changed with the language.
func refresh() -> void:
	_shown = ""


func _draw() -> void:
	var x := 0.0
	var baseline := (font.get_ascent(SIZE) - font.get_descent(SIZE)) * 0.5
	var outline := clampi(roundi(8.0 * FIELD_SIZE / SIZE), 1, 8)
	for item in _items:
		var g: Dictionary = item["glyph"]
		var word: String = item["word"] if not g.is_empty() else item["text"]
		if not g.is_empty():
			var tile := _tile(g)
			var top := -float(g["rows"]) * tile * 0.5
			var turn := deg_to_rad(float(g.get("turn", 0.0)))
			if g["home"] != null:
				var h := Vector2(g["home"])
				_box(Rect2(x + h.x * tile + 2.0, top + h.y * tile + 2.0, tile - 4.0, tile - 4.0), turn, Color(1, 1, 1, 0.14), 0.0)
			for t in g["tiles"]:
				var r := Rect2(x + float(t["x"]) * tile + 2.0, top + float(t["y"]) * tile + 2.0, tile - 4.0, tile - 4.0)
				if t["lit"]:
					_box(r, turn, _lit, 0.0)
				else:
					_box(r, turn, Color(1, 1, 1, 0.55), 3.0)
			x += float(g["cols"]) * tile + 14.0
		draw_string_outline(font, Vector2(x, baseline), word, HORIZONTAL_ALIGNMENT_LEFT, -1, SIZE, outline, OUTLINE)
		draw_string(font, Vector2(x, baseline), word, HORIZONTAL_ALIGNMENT_LEFT, -1, SIZE, TEXT)
		x += font.get_string_size(word, HORIZONTAL_ALIGNMENT_LEFT, -1, SIZE).x + GAP


func _width() -> float:
	var total := 0.0
	for item in _items:
		var g: Dictionary = item["glyph"]
		var word: String = item["word"] if not g.is_empty() else item["text"]
		total += font.get_string_size(word, HORIZONTAL_ALIGNMENT_LEFT, -1, SIZE).x
		if not g.is_empty():
			total += float(g["cols"]) * _tile(g) + 14.0
	return total + GAP * maxf(0.0, _items.size() - 1.0)


func _tile(g: Dictionary) -> float:
	return 1.5 * SIZE / maxf(float(g["rows"]), 2.0)


## A tile of a glyph, filled or as a frame of the given width; turned about its middle when the
## seat's piece is turned. Frames are four filled strips, which batch, not a line, which does not.
func _box(r: Rect2, turn: float, colour: Color, frame: float) -> void:
	if turn != 0.0:
		draw_set_transform(r.get_center(), turn, Vector2.ONE)
		r = Rect2(-r.size * 0.5, r.size)
	if frame <= 0.0:
		draw_rect(r, colour)
	else:
		draw_rect(Rect2(r.position, Vector2(r.size.x, frame)), colour)
		draw_rect(Rect2(r.position + Vector2(0, r.size.y - frame), Vector2(r.size.x, frame)), colour)
		draw_rect(Rect2(r.position + Vector2(0, frame), Vector2(frame, r.size.y - 2.0 * frame)), colour)
		draw_rect(Rect2(r.position + Vector2(r.size.x - frame, frame), Vector2(frame, r.size.y - 2.0 * frame)), colour)
	if turn != 0.0:
		draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)
