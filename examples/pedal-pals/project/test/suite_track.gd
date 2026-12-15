extends RefCounted
## Tracks: every one closes, has room for its lanes and keeps its curves wide enough for them.


func run(h: RefCounted) -> void:
	for id in TrackData.IDS:
		var t := TrackData.make(id)
		h.check(t.length > 2800.0 and t.length < 4600.0, "%s: length %f is a lap of 25 to 40 seconds" % [id, t.length])
		h.near(t.pos_at(0.0).x, t.pos_at(t.length).x, 0.01, "%s: the track closes" % id)
		h.near(t.pos_at(1234.0).y, t.pos_at(1234.0 + t.length).y, 0.01, "%s: distance wraps" % id)
		var worst := 1.0e9
		var s := 0.0
		while s < t.length:
			var a := t.dir_at(s)
			var b := t.dir_at(s + 24.0)
			var turn := absf(a.angle_to(b))
			if turn > 0.0001:
				worst = minf(worst, 24.0 / turn)
			s += 6.0
		h.check(worst > t.half_width() + 10.0, "%s: tightest curve radius %f keeps the inside lane off the centre" % [id, worst])
		h.near(t.lane_pos(300.0, 1.0).distance_to(t.pos_at(300.0)), TrackData.LANE_W, 0.01, "%s: a lane is one lane width off the centre" % id)
		var straight := t.dir_at(-200.0).dot(t.dir_at(0.0))
		h.check(straight > 0.99, "%s: the grid sits on a straight" % id)
		var start := t.pos_at(0.0)
		h.check(start.x > 100.0 and start.x < 1820.0 and start.y > 100.0 and start.y < 980.0, "%s: the start is on screen" % id)
		for k in 20:
			var p := t.pos_at(float(k) * t.length / 20.0)
			h.check(p.x > 150.0 and p.x < 1770.0 and p.y > 130.0 and p.y < 960.0, "%s: the track stays inside the screen margin" % id)
