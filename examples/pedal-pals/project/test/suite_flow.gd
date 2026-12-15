extends RefCounted
## The order of screens.

const D := preload("res://test/driver.gd")


func _step(flow: Flow, seconds: float) -> void:
	for i in int(seconds / RaceSim.DT):
		flow.step()


func _down(flow: Flow, player: int, key: String) -> void:
	flow.feed({ "type": "down", "player": player, "key": key, "t": 0.0 })


func run(h: RefCounted) -> void:
	var flow := Flow.new(4, 5)
	h.check(flow.state == Flow.S.TITLE and flow.sim.free_ride, "the game opens on the title, where the karts already roll")
	for seat in 3:
		flow.feed({ "type": "down", "player": seat, "key": "left", "t": float(seat) * 400.0 })
		flow.step()
	h.check(flow.state == Flow.S.TITLE and flow.sim.racers[0].strokes == 1, "the title waits for the last player, and a step still rolls the kart")
	flow.feed({ "type": "down", "player": 3, "key": "left", "t": 1200.0 })
	flow.step()
	h.check(flow.state == Flow.S.SELECT, "every seated player stepping goes on to the track choice")
	h.check(flow.menu.captain == 0, "the first player to step on the title leads the menus")

	_step(flow, Flow.SELECT_GRACE + 0.1)
	var start := flow.choice
	_down(flow, 0, "right")
	h.check(flow.choice == start, "a step waits out the chord window before it moves")
	_step(flow, 0.15)
	h.check(flow.choice == start + 1, "the captain's right foot moves the choice right")
	_down(flow, 0, "left")
	_step(flow, 0.15)
	_down(flow, 0, "left")
	_step(flow, 0.15)
	h.check(flow.choice == TrackData.IDS.size() - 1, "and a left foot past the first track wraps to the last")
	_down(flow, 7, "left")
	_step(flow, 0.15)
	h.check(flow.choice == TrackData.IDS.size() - 1, "a seat that is not playing cannot choose")
	_step(flow, 4.0)
	h.check(flow.state == Flow.S.SELECT, "standing still never confirms")
	_down(flow, 0, "right")
	_step(flow, 0.05)
	_down(flow, 0, "left")
	_step(flow, 0.15)
	h.check(flow.state == Flow.S.GRID and flow.track_id() == TrackData.IDS[TrackData.IDS.size() - 1], "both tiles within the chord window confirm the focused track, without moving it")
	h.check(flow.sim.mode == RaceSim.Mode.GRID and flow.sim.racers.size() == 4, "a fresh race with every seat")

	var script := D.merged([D.pedal(0, 0.1, 60.0, 1.5), D.pedal(1, 0.1, 60.0, 1.5)])
	D.play(flow, script, 30.0, 0.0, func() -> bool: return flow.state == Flow.S.COUNT)
	h.check(flow.state == Flow.S.COUNT, "the grid gives way to the countdown once the players have the idea")
	var counts: Array[int] = []
	var went := false
	var played := 0.0
	while flow.state == Flow.S.COUNT and played < 5.0:
		flow.step()
		played += RaceSim.DT
		for e in flow.take_events():
			if e["kind"] == "count":
				counts.append(e["n"])
			if e["kind"] == "go":
				went = true
	h.check(str(counts) == "[3, 2, 1]", "the countdown says 3, 2, 1 (%s)" % str(counts))
	h.check(flow.state == Flow.S.RACE and went, "then GO, and the race runs")

	var empty := Flow.new(3, 9)
	for seat in 3:
		empty.feed({ "type": "down", "player": seat, "key": "left", "t": float(seat) * 400.0 })
	empty.step()
	_step(empty, Flow.SELECT_MAX + 0.5)
	h.check(empty.state == Flow.S.GRID, "with the choice left alone the race starts by itself after the cap")
	_step(empty, Flow.GRID_WAIT_LIMIT + 1.0)
	h.check(empty.state == Flow.S.TITLE, "nobody stepping on the grid sends the game back to the title")

	var idle := Flow.new(2, 9)
	_step(idle, 120.0)
	h.check(idle.state == Flow.S.TITLE, "an untouched title stays a title")

	var paused := Flow.new(2, 3)
	var a := paused.sim.racers[0].s
	paused.feed({ "type": "down", "player": 0, "key": "left", "t": 1000.0 })
	paused.feed({ "type": "down", "player": 0, "key": "right", "t": 61000.0 })
	h.check(paused.sim.racers[0].strokes == 2 and paused.sim.racers[0].s == a, "a minute between two steps (a pause) is nothing special")
	h.check(paused.sim.racers[0].groove == 0, "except that the rhythm starts again")
