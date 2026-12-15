extends RefCounted
## Catch-up: whoever falls behind gets faster, whoever runs away gets slower, so a small child
## and a grown-up finish close together.

const D := preload("res://test/driver.gd")


func _race(script: Array[Dictionary], players: int) -> RaceSim:
	var sim := D.clear_sim("meadow", players)
	D.play(sim, script, 175.0, 0.0, func() -> bool: return sim.mode == RaceSim.Mode.DONE)
	return sim


func run(h: RefCounted) -> void:
	var sim := D.clear_sim("meadow", 3)
	for r in sim.racers:
		r.awake = true
	sim.racers[0].s = 2000.0
	sim.racers[1].s = 900.0
	sim.racers[2].s = 1990.0
	sim.step()
	h.check(sim.racers[1].assist > 1.2 and sim.racers[1].assist <= 1.0 + RaceSim.ASSIST_MAX, "the kart far behind is helped (%f)" % sim.racers[1].assist)
	h.check(sim.racers[0].assist == 1.0, "a leader with a close follower is not slowed")
	sim.racers[2].s = 600.0
	sim.step()
	h.check(sim.racers[0].assist < 1.0 and sim.racers[0].assist >= 1.0 - RaceSim.LEAD_MAX, "a runaway leader gives a little back (%f)" % sim.racers[0].assist)
	sim.racers[0].s = 900.0
	sim.racers[1].s = 900.0
	sim.racers[2].s = 900.0
	sim.step()
	h.check(sim.racers[0].assist == 1.0 and sim.racers[1].assist == 1.0, "a pack that is together gets no help")

	var asleep := D.clear_sim("meadow", 2)
	asleep.racers[0].awake = true
	asleep.racers[0].s = 3000.0
	asleep.step()
	h.check(asleep.racers[1].assist == 1.0, "a kart that never moved is not 'helped' into a race it is not in")

	var rng := RandomNumberGenerator.new()
	rng.seed = 11
	var adult := D.pedal(0, 0.2, 170.0, 1.85, 0.08, rng)
	var child := D.pedal(1, 0.2, 170.0, 0.85, 0.35, rng)
	var duo := _race(D.merged([adult, child]), 2)
	var fast := duo.racers[0]
	var small := duo.racers[1]
	h.check(fast.finished and small.finished, "grown-up and child both finish")
	h.check(small.finish_time < fast.finish_time * 1.3, "the child is within 30 percent of the grown-up (%f against %f)" % [small.finish_time, fast.finish_time])
	h.check(fast.finish_time > 38.0 and small.finish_time < 110.0, "the race lasts 40 to 110 seconds (%f, %f)" % [fast.finish_time, small.finish_time])

	var rng2 := RandomNumberGenerator.new()
	rng2.seed = 12
	var quad := _race(D.merged([
		D.pedal(0, 0.2, 170.0, 1.8, 0.1, rng2), D.pedal(1, 0.2, 170.0, 1.3, 0.2, rng2),
		D.pedal(2, 0.2, 170.0, 1.0, 0.3, rng2), D.pedal(3, 0.2, 170.0, 0.9, 0.35, rng2)]), 4)
	var best := 1.0e9
	var worst := 0.0
	for r in quad.racers:
		h.check(r.finished, "seat %d finishes" % r.seat)
		best = minf(best, r.finish_time)
		worst = maxf(worst, r.finish_time)
	h.check(worst < best * 1.15, "four riders of very different effort finish within 15 percent (%f to %f)" % [best, worst])
	h.check(quad.racers[0].finish_time <= quad.racers[3].finish_time, "effort still wins in the end")
