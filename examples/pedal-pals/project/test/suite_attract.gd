extends RefCounted
## The game showing itself with nobody on the mat: races one after another, stepped by nothing but
## Flow.next_steps(), as the page's own player does it.

const DT := RaceSim.DT


func run(h: RefCounted) -> void:
	var flow := Flow.new(2, 77, [0, 1] as Array[int], [0, 1] as Array[int], true)
	h.check(flow.state == Flow.S.RACE and flow.sim.mode == RaceSim.Mode.RACE and flow.sim.awake_count() == 2, "a demonstration opens in the race")
	h.check(flow.seed_base == Flow.ATTRACT_SEED, "its items lie the same way every time")
	var counted := { "zip": 0, "bubble": 0, "puddle": 0, "lane": 0, "finish": 0 }
	var last := {}
	var rng := RandomNumberGenerator.new()
	rng.seed = 1
	var states := {}
	var still := 0.0
	var longest := 0.0
	var before := []
	var times: Array[float] = []
	for i in int(200.0 / DT):
		var now := float(i) * DT
		for step in flow.next_steps():
			var player: int = step["player"]
			if now < float(last.get(player, 0.0)):
				continue
			last[player] = now + rng.randf_range(0.23, 0.34)
			flow.feed({ "type": "down", "player": player, "key": step.get("key", "left"), "t": now * 1000.0 })
			flow.feed({ "type": "up", "player": player, "key": step.get("key", "left"), "t": now * 1000.0 })
		var race := flow.round_no
		var ran := flow.sim.time
		flow.step()
		if flow.round_no != race:
			times.append(snappedf(ran, 0.1))
		for e in flow.take_events():
			if counted.has(e["kind"]):
				counted[e["kind"]] += 1
		states[flow.state] = true
		var seen := [flow.state, flow.distance()]
		still = 0.0 if seen != before else still + DT
		before = seen
		longest = maxf(longest, still)
	print("demonstration: races of %s s, %s, at most %.1f s without a change" % [times, counted, longest])
	h.check(states.keys().all(func(s: int) -> bool: return s in [Flow.S.RACE, Flow.S.FINISH]), "it never leaves the races for a menu, the grid or the podium")
	h.check(times.size() >= 2, "one race follows another")
	h.check(counted["zip"] > counted["puddle"] and counted["lane"] > 10, "its riders steer for the boosts, off the puddles")
	h.check(longest < 2.0, "the karts never stand still, but for the first moments of a race")

	var played := Flow.new(2, 77)
	h.check(played.state == Flow.S.TITLE and played.seed_base == 77, "for people the title comes first")
