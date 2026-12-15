extends RefCounted
## Random cell events, good and bad, for many seeds: nothing crashes, nothing goes to NaN, and
## no screen holds the game for ever.

const MAX_STAY := { Flow.S.TITLE: 1.0e9, Flow.S.SELECT: 16.0, Flow.S.GRID: 41.0, Flow.S.COUNT: 3.5, Flow.S.RACE: 175.0, Flow.S.FINISH: 3.5, Flow.S.PODIUM: 1.0e9 }


func run(h: RefCounted) -> void:
	var keys := ["left", "right", "left", "right", "", "centre", "1"]
	for seed_value in 24:
		var rng := RandomNumberGenerator.new()
		rng.seed = 1000 + seed_value
		var players := rng.randi_range(2, 4)
		var flow := Flow.new(players, seed_value)
		var rate := rng.randf_range(0.02, 0.5)
		var sane := true
		var bounded := true
		var changes := 0
		var entered := 0.0
		var last_state := flow.state
		var clock := 0.0
		for n in 12000:
			clock += RaceSim.DT
			while rng.randf() < rate:
				flow.feed({
					"type": "down" if rng.randf() < 0.55 else "up",
					"player": rng.randi_range(-2, 6),
					"key": keys[rng.randi_range(0, keys.size() - 1)],
					"t": clock * 1000.0 + rng.randf_range(-300.0, 300.0),
				})
			flow.step()
			flow.take_events()
			if flow.state != last_state:
				changes += 1
				last_state = flow.state
				entered = clock
			if clock - entered > MAX_STAY[flow.state]:
				bounded = false
			if flow.menu.captain < -1 or flow.menu.captain >= players or flow.choice < 0 or flow.choice >= TrackData.IDS.size():
				sane = false
			if n % 60 == 0:
				for r in flow.sim.racers:
					if is_nan(r.s) or is_nan(r.v) or is_nan(r.lane) or is_nan(r.power) or absf(r.s) > 1.0e6 or r.power < 0.0 or r.power > RaceSim.POWER_CAP or r.lane_target < 0 or r.lane_target > 2:
						sane = false
		h.check(sane, "fuzz %d: every number stays finite and in range" % seed_value)
		h.check(bounded, "fuzz %d: no screen stays longer than its limit" % seed_value)
		h.check(changes >= 3 or rate < 0.03, "fuzz %d: the game keeps moving through its screens (%d changes)" % [seed_value, changes])
