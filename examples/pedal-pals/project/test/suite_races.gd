extends RefCounted
## Whole sessions for two, three and four players: every screen from the title to the podium and
## the next race, driven only by scripted events.

const D := preload("res://test/driver.gd")


## Pedals whenever a screen asks for it. `cadences` has one entry per seat (0 = absent).
func _session(h: RefCounted, players: int, cadences: Array[float], seed_value: int, label: String) -> Flow:
	var flow := Flow.new(players, seed_value)
	var rng := RandomNumberGenerator.new()
	rng.seed = seed_value
	var next_at: Array[float] = []
	var foot: Array[int] = []
	var release: Array[float] = []
	for i in players:
		next_at.append(0.3 + 0.1 * float(i))
		foot.append(0)
		release.append(-1.0)
	var seen := {}
	var select_stepped := false
	var select_confirmed := false
	var order: Array[int] = []
	var podium_at := -1.0
	var now := 0.0
	while now < 260.0:
		var pedal_now := flow.state in [Flow.S.TITLE, Flow.S.GRID, Flow.S.COUNT, Flow.S.RACE]
		for i in players:
			if release[i] >= 0.0 and now >= release[i]:
				flow.feed({ "type": "up", "player": i, "key": "left" if foot[i] == 1 else "right", "t": now * 1000.0 })
				release[i] = -1.0
			if cadences[i] > 0.0 and pedal_now and now >= next_at[i]:
				flow.feed({ "type": "down", "player": i, "key": "left" if foot[i] == 0 else "right", "t": now * 1000.0 })
				release[i] = now + 0.1
				foot[i] = 1 - foot[i]
				next_at[i] = now + (1.0 / cadences[i]) * (1.0 + rng.randf_range(-0.12, 0.12))
		# The track choice is the captain's: seat 0 stepped first. A right step moves to the next
		# track; both tiles together a moment later confirm it.
		if flow.state == Flow.S.SELECT and not select_stepped and flow.t > Flow.SELECT_GRACE + 0.2:
			select_stepped = true
			flow.feed({ "type": "down", "player": 0, "key": "right", "t": now * 1000.0 })
		elif flow.state == Flow.S.SELECT and select_stepped and not select_confirmed and flow.t > Flow.SELECT_GRACE + 0.6:
			select_confirmed = true
			flow.feed({ "type": "down", "player": 0, "key": "left", "t": now * 1000.0 })
			flow.feed({ "type": "down", "player": 0, "key": "right", "t": now * 1000.0 })
		flow.step()
		now += RaceSim.DT
		if not seen.has(flow.state):
			seen[flow.state] = now
			order.append(flow.state)
		if flow.state == Flow.S.PODIUM and podium_at < 0.0:
			podium_at = now
		if podium_at > 0.0 and now > podium_at + 3.0:
			break
	h.check(str(order) == "[0, 1, 2, 3, 4, 5, 6]", "%s: every screen in order (%s)" % [label, str(order)])
	h.check(flow.last_track == 1, "%s: the captain's chord confirmed the track it had moved to (%d)" % [label, flow.last_track])
	h.check(podium_at > 0.0 and podium_at < 175.0, "%s: the podium comes within three minutes (%f)" % [label, podium_at])
	return flow


func run(h: RefCounted) -> void:
	var cases := [
		[2, [1.8, 1.2] as Array[float]],
		[3, [1.6, 1.1, 0.8] as Array[float]],
		[4, [1.8, 1.4, 1.0, 0.75] as Array[float]],
	]
	var times: Array[float] = []
	for c in cases:
		var n: int = c[0]
		var flow := _session(h, n, c[1], 200 + n, "%d players" % n)
		h.check(flow.results.size() == n, "%d players: one result per seat" % n)
		for r in flow.results:
			h.check(r["finished"], "%d players: seat %d finished" % [n, r["seat"]])
			if r["finished"]:
				times.append(r["time"])
		var best := 1.0e9
		var worst := 0.0
		for r in flow.results:
			best = minf(best, r["time"])
			worst = maxf(worst, r["time"])
		h.check(best > 35.0 and worst < 110.0, "%d players: a race of 35 to 110 seconds (%f to %f)" % [n, best, worst])
		h.check(worst < best * 1.5, "%d players: everyone finishes close together (%f to %f)" % [n, best, worst])
		h.check(flow.results[0]["place"] == 0 and flow.results[flow.results.size() - 1]["place"] == n - 1, "%d players: places run from first to last" % n)
		flow.feed({ "type": "down", "player": 0, "key": "right", "t": 0.0 })
		for i in int(0.15 / RaceSim.DT):
			flow.step()
		h.check(flow.state == Flow.S.PODIUM and flow.menu.focus() == Flow.OPT_PICK, "%d players: the captain's right step moves to pick another track" % n)
		flow.feed({ "type": "down", "player": 0, "key": "left", "t": 150.0 })
		flow.feed({ "type": "down", "player": 0, "key": "right", "t": 150.0 })
		flow.step()
		h.check(flow.state == Flow.S.SELECT, "%d players: and the captain's chord on the podium goes back to the track choice" % n)
		h.check(flow.choice == (flow.last_track + 1) % TrackData.IDS.size(), "%d players: with the next track picked" % n)

	var absent := _session(h, 4, [1.7, 0.0, 1.2, 0.0] as Array[float], 7, "two of four stepping")
	h.check(absent.results.size() == 4, "absent seats still get a line in the results")
	h.check(absent.results[2]["awake"] == false and absent.results[3]["awake"] == false, "and are marked as not playing")
	h.check(absent.results[0]["finished"] and absent.results[1]["finished"], "the two who played finished")

	var again := _session(h, 4, [1.8, 1.4, 1.0, 0.75] as Array[float], 204, "replay")
	var first := _session(h, 4, [1.8, 1.4, 1.0, 0.75] as Array[float], 204, "replay")
	h.check(JSON.stringify(again.results) == JSON.stringify(first.results), "the same seed and the same steps give the same race")
