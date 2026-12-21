class_name Overlay
extends Control
## The HUD's words, drawn over its pictures. The pictures come from the Art texture with
## premultiplied blending; the words use the font's own texture and blending, so they are a node
## of their own. The HUD lists them while it draws (add_text), and this node draws them after it,
## in that order; `dim` is a veil over everything (the pause), with its own words on top.

var font: Font
var _texts: Array[Array] = []
var _arcs: Array[Array] = []
var _veil := Color(0, 0, 0, 0)
var _veil_texts: Array[Array] = []


func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	set_anchors_preset(Control.PRESET_FULL_RECT)


func clear() -> void:
	_texts.clear()
	_arcs.clear()
	_veil_texts.clear()
	_veil = Color(0, 0, 0, 0)


func add_text(value: String, at: Vector2, size: int, color: Color, align := 1, outline := Color(0, 0, 0, 0), outline_size := 0) -> void:
	_texts.append([value, at, size, color, align, outline, outline_size])


## A part of a circle's outline (the warm-up's last seconds).
func add_arc(center: Vector2, radius: float, from: float, to: float, color: Color, width: float) -> void:
	_arcs.append([center, radius, from, to, color, width])


func veil(color: Color, texts: Array[Array]) -> void:
	_veil = color
	_veil_texts = texts


func _draw() -> void:
	if font == null:
		return
	for a in _arcs:
		draw_arc(a[0], a[1], a[2], a[3], 32, a[4], a[5], true)
	for t in _texts:
		Look.text(self, font, t[0], t[1], t[2], t[3], t[4], t[5], t[6])
	if _veil.a > 0.0:
		draw_rect(Rect2(Vector2.ZERO, get_viewport_rect().size), _veil)
		for t in _veil_texts:
			Look.text(self, font, t[0], t[1], t[2], t[3], t[4], t[5], t[6])
