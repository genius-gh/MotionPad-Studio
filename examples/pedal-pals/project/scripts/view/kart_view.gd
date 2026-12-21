class_name KartView
extends Node2D
## A kart on the track: places itself from the Racer, turns along the road, pedals.

const SCALE := 1.2

var racer: Racer
var track: TrackData
var art: Art
var marker: MarkerView
var heading := 0.0
var phase := 0.0
var look := {}
var clock := 0.0
var marker_below := false
## The place badge shows in the race only: on the grid and in the title it would rank karts that
## are not racing.
var show_rank := false


func setup(r: Racer, t: TrackData, pictures: Art) -> void:
	racer = r
	track = t
	art = pictures
	art.prepare(self)
	marker = MarkerView.new()
	marker.top_level = true
	marker.seat = r.group
	marker.art = art
	art.prepare(marker)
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
	look = {
		"phase": phase, "held": [racer.held[0], racer.held[1]], "boost": racer.boost_t > 0.0,
		"shield": racer.shield, "shield_left": racer.shield_t / 3.0, "slow": racer.slow_t > 0.0, "time": now,
	}
	z_index = int(position.y)
	marker.position = position + Vector2(0.0, 98.0 if marker_below else -92.0)
	marker.show_state(racer.rank if racer.awake and show_rank else -1, not racer.awake, marker_below)
	queue_redraw()


func _draw() -> void:
	if racer != null and art.texture != null:
		KartArt.draw(self, art, racer.group, look, SCALE)
