class_name Look
extends RefCounted
## Colours, shapes and small drawing helpers shared by every view. Each player has a colour and
## a shape, so no one is told apart by colour alone: 1 red circle, 2 yellow square, 3 green
## triangle, 4 purple diamond.

const COLORS: Array[Color] = [Color("e8453c"), Color("f5c518"), Color("35b558"), Color("8a4fd8")]
const DARK: Array[Color] = [Color("8f1f1a"), Color("a67c00"), Color("1d6b34"), Color("4a238a")]
const INK := Color("1d2233")
const PAPER := Color("fffaf0")
const SKY := Color("bfe8ff")

const CIRCLE := 0
const SQUARE := 1
const TRIANGLE := 2
const DIAMOND := 3

const THEMES := {
	"meadow": {
		"ground": Color("86cf5b"), "ground2": Color("7bc450"), "road": Color("5b6479"), "edge": Color("3d4458"),
		"curb_a": Color("f2f2f2"), "curb_b": Color("e8453c"), "lane": Color(1, 1, 1, 0.5), "accent": Color("ffd84a"),
	},
	"dunes": {
		"ground": Color("f0cf86"), "ground2": Color("e9c276"), "road": Color("8a5a46"), "edge": Color("5e3a2e"),
		"curb_a": Color("fff1cf"), "curb_b": Color("c4552c"), "lane": Color(1, 0.95, 0.8, 0.55), "accent": Color("ff8a3d"),
	},
	"frost": {
		"ground": Color("e6f3fb"), "ground2": Color("d8ebf7"), "road": Color("8fc7e6"), "edge": Color("4f86ad"),
		"curb_a": Color("ffffff"), "curb_b": Color("3a8fd6"), "lane": Color(1, 1, 1, 0.65), "accent": Color("7ad7ff"),
	},
}


static func shape_points(kind: int, center: Vector2, r: float) -> PackedVector2Array:
	match kind:
		SQUARE:
			var h := r * 0.86
			return PackedVector2Array([center + Vector2(-h, -h), center + Vector2(h, -h), center + Vector2(h, h), center + Vector2(-h, h)])
		TRIANGLE:
			return PackedVector2Array([center + Vector2(0, -r * 1.05), center + Vector2(r * 1.0, r * 0.78), center + Vector2(-r * 1.0, r * 0.78)])
		DIAMOND:
			return PackedVector2Array([center + Vector2(0, -r * 1.15), center + Vector2(r * 0.9, 0), center + Vector2(0, r * 1.15), center + Vector2(-r * 0.9, 0)])
	return PackedVector2Array()


## A shape's fill and its outline (`width` wide, centred on the edge), for Art to keep as two
## pictures; a transparent colour leaves that part out.
static func paint_shape(ci: CanvasItem, kind: int, center: Vector2, r: float, fill: Color, outline: Color, width := 4.0) -> void:
	if kind == CIRCLE:
		if fill.a > 0.0:
			ci.draw_circle(center, r, fill, true, -1.0, true)
		if outline.a > 0.0 and width > 0.0:
			ci.draw_arc(center, r, 0.0, TAU, 48, outline, width, true)
		return
	var pts := shape_points(kind, center, r)
	if fill.a > 0.0:
		ci.draw_colored_polygon(pts, fill)
	if outline.a > 0.0 and width > 0.0:
		var closed := pts.duplicate()
		closed.append(pts[0])
		ci.draw_polyline(closed, outline, width, true)


## The captain's crown, its top-left at `at`, `k` times its 24 x 15 design.
static func paint_crown(ci: CanvasItem, at: Vector2, k: float, colour: Color) -> void:
	var pts := PackedVector2Array()
	for point in [Vector2(2, 14), Vector2(1, 3), Vector2(7, 8), Vector2(12, 1), Vector2(17, 8), Vector2(23, 3), Vector2(22, 14)]:
		pts.append(at + point * k)
	var closed := pts.duplicate()
	closed.append(pts[0])
	ci.draw_colored_polygon(pts, colour)
	ci.draw_polyline(closed, INK, 2.5, true)


## The ready tick on a player's card.
static func paint_tick(ci: CanvasItem, c: Vector2) -> void:
	ci.draw_circle(c, 17.0, Color("7dff9a"), true, -1.0, true)
	ci.draw_polyline(PackedVector2Array([c + Vector2(-8, 0), c + Vector2(-2, 7), c + Vector2(9, -7)]), INK, 4.0, true)


static func rounded_points(rect: Rect2, radius: float, steps := 6) -> PackedVector2Array:
	var r := minf(radius, minf(rect.size.x, rect.size.y) * 0.5)
	var pts := PackedVector2Array()
	var corners := [
		[rect.position + Vector2(r, r), PI], [rect.position + Vector2(rect.size.x - r, r), PI * 1.5],
		[rect.position + rect.size - Vector2(r, r), 0.0], [rect.position + Vector2(r, rect.size.y - r), PI * 0.5]]
	for c in corners:
		var center: Vector2 = c[0]
		var from: float = c[1]
		for i in steps + 1:
			var a := from + (PI * 0.5) * float(i) / float(steps)
			var q := center + Vector2(cos(a), sin(a)) * r
			if pts.is_empty() or pts[pts.size() - 1].distance_squared_to(q) > 0.0001:
				pts.append(q)
	if pts.size() > 1 and pts[0].distance_squared_to(pts[pts.size() - 1]) <= 0.0001:
		pts.remove_at(pts.size() - 1)
	return pts


static func rounded_rect(ci: CanvasItem, rect: Rect2, radius: float, fill: Color, outline := Color(0, 0, 0, 0), width := 0.0) -> void:
	var pts := rounded_points(rect, radius)
	ci.draw_colored_polygon(pts, fill)
	if width > 0.0:
		var closed := pts.duplicate()
		closed.append(pts[0])
		ci.draw_polyline(closed, outline, width, true)


static func text(ci: CanvasItem, font: Font, value: String, at: Vector2, size: int, color: Color, align := 1, outline := Color(0, 0, 0, 0), outline_size := 0) -> void:
	var w := font.get_string_size(value, HORIZONTAL_ALIGNMENT_LEFT, -1, size).x
	var x := at.x - w * 0.5 if align == 1 else at.x - w if align == 2 else at.x
	var base := Vector2(x, at.y + (font.get_ascent(size) - font.get_descent(size)) * 0.5)
	if outline_size > 0:
		ci.draw_string_outline(font, base, value, HORIZONTAL_ALIGNMENT_LEFT, -1, size, outline_size, outline)
	ci.draw_string(font, base, value, HORIZONTAL_ALIGNMENT_LEFT, -1, size, color)
