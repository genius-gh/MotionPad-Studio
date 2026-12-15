extends RefCounted
## Lane changes: a quick second step on the same foot moves one lane that way.

const D := preload("res://test/driver.gd")


func _tap(sim: RaceSim, key: String, t_ms: float) -> void:
	sim.feed({ "type": "down", "player": 0, "key": key, "t": t_ms })
	sim.feed({ "type": "up", "player": 0, "key": key, "t": t_ms + 40.0 })


func run(h: RefCounted) -> void:
	var sim := D.clear_sim()
	h.check(sim.racers[0].lane_target == 0 and sim.racers[1].lane_target == 2, "the grid puts seats 1 and 2 on the outer lanes")
	_tap(sim, "left", 1000.0)
	_tap(sim, "left", 1250.0)
	h.check(sim.racers[0].lane_target == 0, "already in the left lane: a double step left stays there")
	_tap(sim, "right", 2000.0)
	_tap(sim, "right", 2250.0)
	h.check(sim.racers[0].lane_target == 1, "a double step right moves one lane right")
	var ev := sim.take_events()
	var lanes := 0
	for e in ev:
		if e["kind"] == "lane":
			lanes += 1
	h.check(lanes == 1, "one lane event for one change")
	_tap(sim, "right", 2400.0)
	h.check(sim.racers[0].lane_target == 1, "no second change inside the cooldown")
	for i in 60:
		sim.step()
	_tap(sim, "right", 5000.0)
	_tap(sim, "right", 5240.0)
	h.check(sim.racers[0].lane_target == 2, "after the cooldown it changes again")
	for i in 120:
		sim.step()
	h.near(sim.racers[0].lane, 2.0, 0.05, "the kart glides to its lane")

	var slow := D.clear_sim()
	_tap(slow, "left", 1000.0)
	_tap(slow, "right", 1500.0)
	_tap(slow, "right", 2400.0)
	h.check(slow.racers[0].lane_target == 0, "two steps on one foot more than a third of a second apart do not steer")

	var walk := D.clear_sim()
	D.play(walk, D.pedal(0, 0.1, 8.0, 1.8), 8.0)
	h.check(walk.racers[0].lane_target == 0, "walking left right left right never changes lane")

	var drift := D.clear_sim()
	D.play(drift, D.mash(0, "right", 0.1, 8.0, 3.0), 8.0)
	h.check(drift.racers[0].lane_target == 2, "mashing the right foot ends in the right lane and stays there")

	var idle := D.clear_sim()
	_tap(idle, "right", 1000.0)
	_tap(idle, "right", 1200.0)
	h.check(idle.racers[0].lane_target == 1, "steering works before the first stroke too")
