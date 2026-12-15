class_name KartView
extends Node2D
## A kart on the track: places itself from the Racer, turns along the road, pedals.

const SCALE := 1.2

var racer: Racer
var track: TrackData
var marker: MarkerView
var heading := 0.0
var phase := 0.0
var look := {}
var clock := 0.0
var marker_below := false
var _lit := [0.0, 0.0]


func setup(r: Racer, t: TrackData, font: Font) -> void:
	racer = r
	track = t
	marker = MarkerView.new()
	marker.top_level = true
	marker.seat = r.group
	marker.font = font
	marker.z_index = 400
	add_child(marker)
	heading = t.dir_at(r.s).angle()
	refresh(0.0, 0.0, true)


func refresh(dt: float, now: float, snap := false) -> void:
	clock = now
	var s := racer.s
	position = track.lane_pos(s, racer.lane_vis - 1.0)
	var want := track.dir_at(s).angle() + racer.tilt * 0.35
	heading = want if snap else lerp_angle(heading, want, 1.0 - exp(-14.0 * dt))
	rotation = heading
	phase += racer.v * dt / 15.0
	for i in 2:
		_lit[i] = 1.0 if racer.held[i] else maxf(0.0, float(_lit[i]) - dt * 6.0)
	look = {
		"phase": phase, "held": [racer.held[0], racer.held[1]], "boost": racer.boost_t > 0.0,
		"shield": racer.shield, "shield_left": racer.shield_t / 3.0, "slow": racer.slow_t > 0.0, "time": now,
	}
	z_index = int(position.y)
	modulate.a = 1.0 if racer.awake or racer.s < 0.0 else 0.95
	marker.position = position + Vector2(0.0, 98.0 if marker_below else -92.0)
	marker.below = marker_below
	marker.rank = racer.rank if racer.awake else -1
	marker.dim = not racer.awake
	marker.queue_redraw()
	queue_redraw()


func _draw() -> void:
	if racer != null:
		KartArt.draw(self, racer.group, look, SCALE)
