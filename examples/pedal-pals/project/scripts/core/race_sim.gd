class_name RaceSim
extends RefCounted
## The race, without a single node: pedalling, lanes, items, catch-up, finish order. It runs on a
## fixed step (DT), takes cell events through feed() and reports what happened through
## take_events(), so a scripted list of events always gives the same race.

enum Mode { GRID, RACE, DONE }

const DT := 1.0 / 60.0

# Pedalling. A stroke is a step on the foot that was not the last one used.
const V_MAX := 160.0
const STROKE_GAIN := 0.4
const POWER_DECAY := 0.6
## Power may run above 1 so that an even cadence holds full speed between strokes.
const POWER_CAP := 1.5
const POWER_EXPONENT := 1.25
const MIN_GAP := 0.14
const SAME_FOOT_GAIN := 0.012
const GROOVE_TOL := 0.35
const GROOVE_MAX := 4
const GROOVE_BONUS := 0.08
const GROOVE_MAX_GAP := 1.4
# Two steps on the same foot this close together change lane.
const DOUBLE_MIN := 0.07
const DOUBLE_MAX := 0.38
const LANE_COOLDOWN := 0.7
const LANE_RESPONSE := 7.0
# Items.
const ZIP_BOOST := 0.45
const ZIP_TIME := 1.6
const PUDDLE_SLOW := 0.55
const PUDDLE_TIME := 1.3
const SHIELD_TIME := 12.0
const BUBBLE_RESPAWN := 7.0
const LANE_TOLERANCE := 0.6
# Catch-up: a kart behind the leader gets up to ASSIST_MAX more speed, a kart far ahead of the
# next one gives up to LEAD_MAX.
const ASSIST_FROM := 150.0
const ASSIST_RANGE := 650.0
const ASSIST_MAX := 0.65
const LEAD_FROM := 300.0
const LEAD_RANGE := 900.0
const LEAD_MAX := 0.18
# Finish.
const CRUISE := 110.0
const LAPS := 3
const GATE_S := -40.0
const WAIT_AFTER_FIRST := 30.0
const RACE_LIMIT := 170.0
const GRID_ROWS: Array[float] = [-100.0, -215.0]

var track: TrackData
var laps := LAPS
var racers: Array[Racer] = []
var items: Array[Dictionary] = []
var zones: Array[Dictionary] = []
var mode := Mode.GRID
var clock := 0.0
var time := 0.0
var first_finish := -1.0
var free_ride := false
var response := 3.0
var coast := 1.3
var events: Array[Dictionary] = []


## `groups` is the mat group of each seat (MP.groups_by_player()); a seat past the end stands for itself.
func _init(track_id: String, seed_value: int, player_count: int, free := false, groups: Array[int] = []) -> void:
	track = TrackData.make(track_id)
	free_ride = free
	var layout := ItemLayout.generate(track, seed_value)
	items = layout["items"]
	zones = layout["zones"]
	var flavour: Dictionary = ItemLayout.FLAVOUR[track_id]
	response = flavour["response"]
	coast = flavour["coast"]
	for i in player_count:
		var r := Racer.new()
		r.seat = i
		r.group = groups[i] if i < groups.size() else i
		r.s = GRID_ROWS[i / 2]
		r.prev_s = r.s
		r.lane_target = 0 if i % 2 == 0 else 2
		r.lane = float(r.lane_target)
		r.lane_vis = r.lane
		racers.append(r)


func go() -> void:
	if mode == Mode.GRID:
		mode = Mode.RACE
		time = 0.0
		events.append({ "kind": "go" })


func take_events() -> Array[Dictionary]:
	var out := events
	events = []
	return out


## A cell event for a seat: { "type": "down" | "up", "player": int, "key": "left" | "right", "t": ms }.
func feed(e: Dictionary) -> void:
	var seat: int = e.get("player", -1)
	if seat < 0 or seat >= racers.size() or mode == Mode.DONE:
		return
	var key: String = e.get("key", "")
	var foot := 0 if key == "left" else 1 if key == "right" else -1
	if foot < 0:
		return
	var r := racers[seat]
	if e["type"] == "up":
		r.held[foot] = false
		return
	r.held[foot] = true
	if not r.awake:
		r.awake = true
		events.append({ "kind": "wake", "seat": seat })
	_pedal(r, foot, float(e["t"]))


func _pedal(r: Racer, foot: int, t_ms: float) -> void:
	if r.finished:
		return
	var gap := (t_ms - r.last_down_ms) / 1000.0
	if r.last_foot != foot:
		if gap < MIN_GAP:
			return
		r.last_down_ms = t_ms
		r.last_foot = foot
		if r.last_gap > 0.0 and gap <= GROOVE_MAX_GAP:
			if absf(gap - r.last_gap) <= GROOVE_TOL * r.last_gap:
				r.groove = mini(r.groove + 1, GROOVE_MAX)
			else:
				r.groove = maxi(r.groove - 1, 0)
		else:
			r.groove = 0
		r.last_gap = gap if gap <= GROOVE_MAX_GAP else -1.0
		r.power = minf(POWER_CAP, r.power + STROKE_GAIN * (1.0 + GROOVE_BONUS * float(r.groove)))
		r.strokes += 1
		r.idle_t = 0.0
		events.append({ "kind": "stroke", "seat": r.seat, "foot": foot })
		return
	r.last_down_ms = t_ms
	r.power = minf(POWER_CAP, r.power + SAME_FOOT_GAIN)
	if gap >= DOUBLE_MIN and gap <= DOUBLE_MAX and r.lane_cooldown <= 0.0:
		var target := clampi(r.lane_target + (-1 if foot == 0 else 1), 0, TrackData.LANES - 1)
		if target != r.lane_target:
			r.lane_target = target
			r.lane_cooldown = LANE_COOLDOWN
			events.append({ "kind": "lane", "seat": r.seat, "dir": -1 if foot == 0 else 1 })


func step() -> void:
	clock += DT
	if mode == Mode.RACE:
		time += DT
	_assist()
	for r in racers:
		_step_racer(r)
	_separate()
	_rank()
	_check_done()


func _active_unfinished() -> Array[Racer]:
	var out: Array[Racer] = []
	for r in racers:
		if r.awake and not r.finished:
			out.append(r)
	return out


func _assist() -> void:
	var live := _active_unfinished()
	for r in racers:
		r.assist = 1.0
	if live.size() < 2 or mode != Mode.RACE:
		return
	var lead := -INF
	var second := -INF
	var leader: Racer = null
	for r in live:
		if r.s > lead:
			second = lead
			lead = r.s
			leader = r
		elif r.s > second:
			second = r.s
	for r in live:
		if r == leader:
			var ahead := lead - second
			r.assist = 1.0 - LEAD_MAX * clampf((ahead - LEAD_FROM) / LEAD_RANGE, 0.0, 1.0)
		else:
			r.assist = 1.0 + ASSIST_MAX * clampf((lead - r.s - ASSIST_FROM) / ASSIST_RANGE, 0.0, 1.0)


func _zone_slow(r: Racer) -> float:
	if r.s < 0.0:
		return 1.0
	var lap_s := fposmod(r.s, track.length)
	for z in zones:
		if lap_s >= float(z["s0"]) and lap_s <= float(z["s1"]) and int(round(r.lane)) != int(z["clear"]):
			return float(z["slow"])
	return 1.0


func _step_racer(r: Racer) -> void:
	r.prev_s = r.s
	if mode == Mode.RACE:
		r.idle_t += DT
	r.lane_cooldown = maxf(0.0, r.lane_cooldown - DT)
	r.boost_t = maxf(0.0, r.boost_t - DT)
	r.slow_t = maxf(0.0, r.slow_t - DT)
	if r.shield:
		r.shield_t -= DT
		if r.shield_t <= 0.0:
			r.shield = false
	r.power *= exp(-POWER_DECAY * DT)
	var target := 0.0
	if r.finished:
		target = CRUISE
	elif r.awake:
		target = V_MAX * pow(minf(1.0, r.power), POWER_EXPONENT) * r.assist
		if r.boost_t > 0.0:
			target *= 1.0 + ZIP_BOOST
		if r.slow_t > 0.0:
			target *= PUDDLE_SLOW
		target *= _zone_slow(r)
	var rate := response if target > r.v else coast
	r.v += (target - r.v) * minf(1.0, rate * DT)
	r.s += r.v * DT
	if mode == Mode.GRID and not free_ride and r.s > GATE_S:
		r.s = GATE_S
		r.v = 0.0
	r.lane += (float(r.lane_target) - r.lane) * minf(1.0, LANE_RESPONSE * DT * (response / 3.2))
	r.tilt = (float(r.lane_target) - r.lane) * 0.5
	if r.s > 0.0 and not r.finished:
		_items(r)
		if free_ride:
			return
		var lap := int(floor(r.s / track.length))
		if lap > r.lap:
			r.lap = lap
			if lap < laps:
				events.append({ "kind": "lap", "seat": r.seat, "lap": lap, "final": lap == laps - 1 })
		if r.s >= track.length * float(laps):
			r.finished = true
			r.finish_time = time - (r.s - track.length * float(laps)) / maxf(r.v, 1.0)
			if first_finish < 0.0:
				first_finish = time
			events.append({ "kind": "finish", "seat": r.seat })


func _items(r: Racer) -> void:
	var lap_s := fposmod(r.s, track.length)
	var prev := fposmod(r.prev_s, track.length)
	for it in items:
		var at: float = it["s"]
		var crossed := (prev <= at and at < lap_s) if lap_s >= prev else (at >= prev or at < lap_s)
		if not crossed or absf(r.lane - float(it["lane"])) > LANE_TOLERANCE:
			continue
		match it["kind"]:
			ItemLayout.ZIP:
				r.boost_t = ZIP_TIME
				events.append({ "kind": "zip", "seat": r.seat })
			ItemLayout.PUDDLE:
				if r.shield:
					r.shield = false
					events.append({ "kind": "pop", "seat": r.seat })
				else:
					r.slow_t = PUDDLE_TIME
					events.append({ "kind": "puddle", "seat": r.seat })
			ItemLayout.BUBBLE:
				if clock >= float(it["back_t"]):
					it["back_t"] = clock + BUBBLE_RESPAWN
					r.shield = true
					r.shield_t = SHIELD_TIME
					events.append({ "kind": "bubble", "seat": r.seat })


## Karts that would overlap lean away from each other (the picture only; speeds are not touched).
func _separate() -> void:
	for r in racers:
		r.lane_vis = r.lane
	for i in racers.size():
		for j in range(i + 1, racers.size()):
			var a := racers[i]
			var b := racers[j]
			var ds := b.s - a.s
			var dl := b.lane - a.lane
			if absf(ds) < 96.0 and absf(dl) < 0.9:
				var push := (1.0 - absf(ds) / 96.0) * (0.9 - absf(dl)) * 0.7
				var dir := 1.0 if dl >= 0.0 else -1.0
				if absf(dl) < 0.001:
					dir = 1.0 if a.seat < b.seat else -1.0
				a.lane_vis -= dir * push
				b.lane_vis += dir * push
	for r in racers:
		r.lane_vis = clampf(r.lane_vis, -0.25, 2.25)


func _rank() -> void:
	var order := ranking()
	for i in order.size():
		racers[order[i]].rank = i


## Seats in finishing order: finishers by time, then by distance covered, awake before asleep.
func ranking() -> Array[int]:
	var seats: Array[int] = []
	for r in racers:
		seats.append(r.seat)
	seats.sort_custom(func(x: int, y: int) -> bool:
		var a := racers[x]
		var b := racers[y]
		if a.finished != b.finished:
			return a.finished
		if a.finished:
			return a.finish_time < b.finish_time if a.finish_time != b.finish_time else a.seat < b.seat
		if a.awake != b.awake:
			return a.awake
		return a.s > b.s if a.s != b.s else a.seat < b.seat)
	return seats


func _check_done() -> void:
	if mode != Mode.RACE or free_ride:
		return
	var waiting := false
	for r in racers:
		if r.awake and not r.finished:
			waiting = true
	var timed_out := time >= RACE_LIMIT or (first_finish >= 0.0 and time - first_finish >= WAIT_AFTER_FIRST)
	if (not waiting and first_finish >= 0.0) or timed_out:
		mode = Mode.DONE
		events.append({ "kind": "done" })


func awake_count() -> int:
	var n := 0
	for r in racers:
		if r.awake:
			n += 1
	return n
