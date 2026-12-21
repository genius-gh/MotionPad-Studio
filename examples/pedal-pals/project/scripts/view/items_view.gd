class_name ItemsView
extends Node2D
## Zip pads, jelly puddles and bubbles on the road, drawn from the Art texture.

var sim: RaceSim
var art: Art
var clock := 0.0


func setup(s: RaceSim) -> void:
	sim = s


func refresh(now: float) -> void:
	clock = now
	queue_redraw()


func _draw() -> void:
	if sim == null or art == null or art.texture == null:
		return
	var track := sim.track
	for it in sim.items:
		var s: float = it["s"]
		var p := track.lane_pos(s, float(it["lane"]) - 1.0)
		match it["kind"]:
			ItemLayout.ZIP:
				_zip(p, track.dir_at(s).angle())
			ItemLayout.PUDDLE:
				_puddle(p, int(s))
			ItemLayout.BUBBLE:
				_bubble(p, sim.clock >= float(it["back_t"]))


func _zip(p: Vector2, ang: float) -> void:
	draw_set_transform(p, ang, Vector2.ONE)
	art.sprite(self, "zip", Vector2.ZERO)
	art.sprite(self, "zip_glow", Vector2.ZERO, 1.0, Color(1, 1, 1, 0.55 + 0.45 * sin(clock * 6.0)))
	draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)


# The jelly breathes: wider while it is shorter, and back.
func _puddle(p: Vector2, seed_value: int) -> void:
	var w := 0.04 * sin(clock * 3.0 + float(seed_value) * 0.37)
	art.sprite(self, ItemArt.puddle_name(seed_value), p, Vector2(1.0 + w, 1.0 - w))


func _bubble(p: Vector2, ready: bool) -> void:
	if not ready:
		art.ring(self, p, 24.0, 3.0, Color(1, 1, 1, 0.25))
		return
	art.disc(self, p + Vector2(4, 22), 20.0, Color(0, 0, 0, 0.14))
	art.sprite(self, "bubble", p + Vector2(0, sin(clock * 3.0 + p.x * 0.01) * 4.0))
