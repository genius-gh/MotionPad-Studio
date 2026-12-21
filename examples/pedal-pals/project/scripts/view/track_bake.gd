class_name TrackBake
extends Node2D
## Shows the TrackView as one picture. The track is several hundred drawn shapes and the engine
## sends every one of them to the GPU again each frame, which a phone cannot afford; drawn once
## into a texture, the whole track costs one textured rectangle per frame.

## The part of the world the texture holds: the track's 1920 x 1080 and side margins, so a phone
## wider than 16:9 sees scenery at its edges. Beyond it the ground goes on, the meadow's bands with
## it, without marks or scenery.
const REGION := Rect2(-240.0, -60.0, 2400.0, 1200.0)
const SCALE_MIN := 0.6
const SCALE_MAX := 1.4

var view: TrackView
## Texture pixels per world unit: enough for the canvas at the camera's closest zoom.
var zoom_max := 1.4
var _viewport: SubViewport
var _scale := 0.0
var _ground := Color.BLACK
var _ground2 := Color.BLACK
var _bands: Array[Vector2] = []


func _init() -> void:
	_viewport = SubViewport.new()
	_viewport.disable_3d = true
	_viewport.transparent_bg = false
	_viewport.render_target_update_mode = SubViewport.UPDATE_DISABLED
	add_child(_viewport)
	view = TrackView.new()
	_viewport.add_child(view)


func _ready() -> void:
	get_viewport().size_changed.connect(_on_resized)


func setup(data: TrackData, zone_list: Array[Dictionary]) -> void:
	view.setup(data, zone_list)
	_ground = Look.THEMES[data.id]["ground"]
	_ground2 = Look.THEMES[data.id]["ground2"]
	_bands = TrackView.bands(data.id)
	_render(_wanted_scale())


func _on_resized() -> void:
	var s := _wanted_scale()
	if not is_equal_approx(s, _scale):
		_render(s)


# The canvas maps the 1080 world units of the screen's height onto the window's pixels; the
# camera magnifies that by up to zoom_max. Steps of 0.1 keep a window being resized from
# redrawing the track on every event.
func _wanted_scale() -> float:
	var logical := get_viewport().get_visible_rect().size.y if is_inside_tree() else 1080.0
	var physical := float(get_window().size.y) if is_inside_tree() else 1080.0
	return clampf(snappedf(physical / maxf(1.0, logical) * zoom_max, 0.1), SCALE_MIN, SCALE_MAX)


func _render(s: float) -> void:
	_scale = s
	_viewport.size = Vector2i((REGION.size * s).ceil())
	_viewport.canvas_transform = Transform2D(0.0, Vector2(s, s), 0.0, -REGION.position * s)
	view.queue_redraw()
	_viewport.render_target_update_mode = SubViewport.UPDATE_ONCE
	queue_redraw()


func _draw() -> void:
	var outer := REGION.grow(4000.0)
	draw_rect(outer, _ground)
	for band in _bands:
		draw_rect(Rect2(outer.position.x, band.x, REGION.position.x - outer.position.x, band.y), _ground2)
		draw_rect(Rect2(REGION.end.x, band.x, outer.end.x - REGION.end.x, band.y), _ground2)
	draw_texture_rect(_viewport.get_texture(), REGION, false)
