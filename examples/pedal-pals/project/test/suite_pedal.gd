extends RefCounted
## Pedalling: alternate feet make power, one foot does little, rhythm pays, rest slows.

const D := preload("res://test/driver.gd")


func _speed_after(script: Array[Dictionary], seconds: float) -> float:
	var sim := D.clear_sim()
	D.play(sim, script, seconds)
	return sim.racers[0].v


func run(h: RefCounted) -> void:
	var full := _speed_after(D.pedal(0, 0.1, 13.0, 1.8), 12.0)
	h.check(full > 0.9 * RaceSim.V_MAX, "a steady 1.8 strokes a second reaches near the top speed (%f)" % full)
	var crng := RandomNumberGenerator.new()
	crng.seed = 3
	var slow := _speed_after(D.pedal(0, 0.1, 13.0, 0.8, 0.35, crng), 12.0)
	h.check(slow > 0.35 * RaceSim.V_MAX and slow < 0.65 * RaceSim.V_MAX, "a slow, uneven rider (0.8 a second) still rolls at about half speed (%f)" % slow)
	var masher := _speed_after(D.mash(0, "left", 0.1, 9.0, 5.0), 8.0)
	h.check(masher < 0.3 * full, "mashing one foot does little (%f against %f)" % [masher, full])
	var both_fast := _speed_after(D.pedal(0, 0.1, 9.0, 8.0), 8.0)
	h.check(both_fast < 0.5 * full, "alternating faster than a foot can move is ignored as chatter (%f)" % both_fast)
	h.check(_speed_after([], 5.0) == 0.0, "no steps, no movement")

	var sim := D.clear_sim()
	D.play(sim, D.pedal(0, 0.1, 5.0, 1.8), 5.0)
	var peak := sim.racers[0].v
	D.play(sim, [], 6.0, 5.0)
	h.check(sim.racers[0].v < 0.08 * peak, "a rider who stops coasts to a halt (%f from %f)" % [peak, peak])
	h.check(sim.racers[0].s > 0.0, "the kart moved forward while pedalling")

	var rng := RandomNumberGenerator.new()
	rng.seed = 5
	var steady := _speed_after(D.pedal(0, 0.1, 13.0, 1.0), 12.0)
	var ragged := _speed_after(D.pedal(0, 0.1, 13.0, 1.0, 0.35, rng), 12.0)
	h.check(steady > ragged * 1.05, "an even rhythm is faster than a ragged one at the same average (%f against %f)" % [steady, ragged])

	var s2 := D.clear_sim()
	D.play(s2, D.pedal(0, 0.1, 3.0, 1.8), 3.0)
	h.check(s2.racers[0].groove == RaceSim.GROOVE_MAX, "an even rhythm builds the groove to its cap")
	h.check(s2.racers[0].power <= RaceSim.POWER_CAP, "power never exceeds its cap")

	var s3 := D.clear_sim()
	s3.feed({ "type": "down", "player": 0, "key": "left", "t": 1000.0 })
	s3.feed({ "type": "down", "player": 0, "key": "right", "t": 1050.0 })
	h.check(s3.racers[0].strokes == 1, "a second foot within the chatter gap is not a stroke")

	var s4 := D.clear_sim()
	s4.feed({ "type": "down", "player": 0, "key": "left", "t": 1000.0 })
	s4.feed({ "type": "down", "player": 0, "key": "right", "t": 9000.0 })
	h.check(s4.racers[0].groove == 0 and s4.racers[0].strokes == 2, "a long pause starts the rhythm again")

	var s5 := D.clear_sim()
	s5.feed({ "type": "down", "player": 3, "key": "left", "t": 1000.0 })
	h.check(s5.racers[3].awake and not s5.racers[0].awake, "only the player who stepped wakes")
	s5.feed({ "type": "down", "player": 0, "key": "centre", "t": 1100.0 })
	s5.feed({ "type": "down", "player": -1, "key": "left", "t": 1100.0 })
	s5.feed({ "type": "down", "player": 9, "key": "left", "t": 1100.0 })
	h.check(not s5.racers[0].awake, "events of unknown keys and seats are dropped")
