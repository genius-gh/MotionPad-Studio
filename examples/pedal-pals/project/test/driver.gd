extends RefCounted
## Scripted cell events for tests. A script is a list of { "at": seconds, "player", "key", "type" };
## play() feeds a RaceSim or Flow step by step, each event with its own time in milliseconds.

const DT := RaceSim.DT


static func ev(at: float, player: int, key: String, type := "down") -> Dictionary:
	return { "at": at, "player": player, "key": key, "type": type }


## Alternating steps at `cadence` strokes per second, starting with the left foot. Every step is
## a down followed by an up 0.12 s later.
static func pedal(player: int, from: float, to: float, cadence: float, jitter := 0.0, rng: RandomNumberGenerator = null) -> Array[Dictionary]:
	var out: Array[Dictionary] = []
	var at := from
	var foot := 0
	while at < to:
		var key := "left" if foot == 0 else "right"
		out.append(ev(at, player, key, "down"))
		out.append(ev(at + 0.12, player, key, "up"))
		var gap := 1.0 / cadence
		if rng != null:
			gap *= 1.0 + rng.randf_range(-jitter, jitter)
		at += gap
		foot = 1 - foot
	return out


## One foot only, `cadence` steps per second.
static func mash(player: int, key: String, from: float, to: float, cadence: float) -> Array[Dictionary]:
	var out: Array[Dictionary] = []
	var at := from
	while at < to:
		out.append(ev(at, player, key, "down"))
		out.append(ev(at + 0.05, player, key, "up"))
		at += 1.0 / cadence
	return out


static func merged(lists: Array) -> Array[Dictionary]:
	var out: Array[Dictionary] = []
	for l in lists:
		out.append_array(l)
	out.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return a["at"] < b["at"])
	return out


## Runs target.step() for `seconds`, feeding the script. `target` is a RaceSim or a Flow.
## `until` (optional Callable returning bool) stops early. Returns the seconds simulated.
static func play(target: Object, script: Array[Dictionary], seconds: float, start := 0.0, until := Callable()) -> float:
	var steps := int(round(seconds / DT))
	var i := 0
	var now := start
	for n in steps:
		now = start + float(n) * DT
		while i < script.size() and float(script[i]["at"]) <= now + 1.0e-9:
			var e: Dictionary = script[i]
			target.feed({ "type": e["type"], "player": e["player"], "key": e["key"], "t": float(e["at"]) * 1000.0 })
			i += 1
		target.step()
		if until.is_valid() and until.call():
			return now - start
	return seconds


## A RaceSim already in RACE mode on a clear track (no items), at time 0.
static func clear_sim(track := "meadow", players := 4, seed_value := 1) -> RaceSim:
	var sim := RaceSim.new(track, seed_value, players)
	sim.items = []
	sim.zones = []
	sim.go()
	return sim
