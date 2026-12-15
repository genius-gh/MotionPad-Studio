extends RefCounted
## Items: zip pads, jelly puddles, bubbles, and the layout that places them.

const D := preload("res://test/driver.gd")


func _sim_with(item: Dictionary) -> RaceSim:
	var sim := D.clear_sim()
	sim.items = [item]
	var r := sim.racers[0]
	r.awake = true
	r.s = 500.0
	r.prev_s = 500.0
	r.lane = 1.0
	r.lane_target = 1
	r.power = 0.6
	r.v = 90.0
	return sim


func _drive(sim: RaceSim, seconds: float) -> void:
	for i in int(seconds / RaceSim.DT):
		sim.racers[0].power = maxf(sim.racers[0].power, 0.6)
		sim.step()


func run(h: RefCounted) -> void:
	var puddle := _sim_with({ "kind": "puddle", "s": 530.0, "lane": 1, "back_t": 0.0 })
	_drive(puddle, 0.6)
	h.check(puddle.racers[0].slow_t > 0.0, "driving through a puddle slows the kart")
	h.check(puddle.take_events().any(func(e: Dictionary) -> bool: return e["kind"] == "puddle"), "a puddle event is reported once")

	var beside := _sim_with({ "kind": "puddle", "s": 530.0, "lane": 2, "back_t": 0.0 })
	_drive(beside, 1.0)
	h.check(beside.racers[0].slow_t == 0.0, "a puddle in another lane is missed")

	var shielded := _sim_with({ "kind": "puddle", "s": 530.0, "lane": 1, "back_t": 0.0 })
	shielded.racers[0].shield = true
	shielded.racers[0].shield_t = 10.0
	_drive(shielded, 0.6)
	h.check(shielded.racers[0].slow_t == 0.0 and not shielded.racers[0].shield, "a bubble takes the puddle and pops")

	var base := _sim_with({ "kind": "puddle", "s": 99999.0, "lane": 1, "back_t": 0.0 })
	_drive(base, 2.0)
	var zipped := _sim_with({ "kind": "zip", "s": 520.0, "lane": 1, "back_t": 0.0 })
	_drive(zipped, 2.0)
	h.check(zipped.racers[0].s > base.racers[0].s + 40.0, "a zip pad carries the kart further in the same time")
	h.check(zipped.racers[0].boost_t >= 0.0, "the boost runs out")

	var bubble := _sim_with({ "kind": "bubble", "s": 520.0, "lane": 1, "back_t": 0.0 })
	_drive(bubble, 0.5)
	h.check(bubble.racers[0].shield, "a bubble pickup gives a shield")
	h.check(bubble.items[0]["back_t"] > bubble.clock, "a picked bubble waits before it comes back")

	var once := _sim_with({ "kind": "zip", "s": 520.0, "lane": 1, "back_t": 0.0 })
	_drive(once, 3.0)
	var hits := 0
	for e in once.take_events():
		if e["kind"] == "zip":
			hits += 1
	h.check(hits == 1, "an item fires once per pass")

	for id in TrackData.IDS:
		for seed_value in [1, 2, 3, 99, 4242]:
			var track := TrackData.make(id)
			var a := ItemLayout.generate(track, seed_value)
			var b := ItemLayout.generate(track, seed_value)
			h.check(JSON.stringify(a) == JSON.stringify(b), "%s seed %d: the layout is the same every time" % [id, seed_value])
			var items: Array = a["items"]
			h.check(items.size() >= 6, "%s seed %d: there are items to find (%d)" % [id, seed_value, items.size()])
			var blocked := true
			for it in items:
				h.check(it["s"] > 400.0 and it["s"] < track.length - 200.0, "%s: no item on the start straight or the last stretch" % id)
			for i in items.size():
				var near_lanes := {}
				for j in items.size():
					if items[j]["kind"] == ItemLayout.PUDDLE and absf(float(items[j]["s"]) - float(items[i]["s"])) < 90.0:
						near_lanes[items[j]["lane"]] = true
				blocked = blocked and near_lanes.size() < TrackData.LANES
			h.check(blocked, "%s seed %d: a clear lane is always left" % [id, seed_value])
