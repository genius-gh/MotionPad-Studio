class_name LavaRules
extends RefCounted
## The board and everything on it, with no nodes: slabs that crack, break and come back, hoppers
## that jump from slab to slab, gems, hearts and the score. One call to step() is 1/60 s; the
## same seed and the same presses always give the same round (dev/test_*.gd checks it).
##
## The fairness rule, kept at every tick by try_mark(): every slab that is not lava is safe
## itself or has a safe slab next to it. "Safe" means solid and not about to crack. So wherever
## a hopper stands, one hop reaches a slab that stays up, and a warning is always at least
## LavaConfig.min_warn_s() long.

class Hopper:
	extends RefCounted
	var seat := 0
	var x := 0
	var y := 0
	var mode := LavaConfig.Mode.ALIVE
	var hearts := LavaConfig.HEARTS
	var lock := 0
	var buf_dir := -1
	var buf_age := 0
	var invuln := 0
	var timer := 0
	var last_step := 0
	var last_dir := LavaConfig.Dir.UP
	var last_press := [-1000, -1000, -1000, -1000]
	var presses := 0
	var hops := 0
	var burns := 0
	var gems := 0
	var ghost_gems := 0

	func cell(n: int) -> int:
		return y * n + x


var level: Dictionary
var n := 6
var cells := 36
var rng := RandomNumberGenerator.new()
var director: LavaDirector
var tick := 0
## Counts every step, also before the round starts: debounce and absence are measured on it.
var clock := 0
var round_ticks := 0
## Until start() the board is still and hoppers can only practise their hops.
var live := false
var over := false
## Added to the round's progress; the tests use it to play at full pressure from the first second.
var ramp := 0.0
var state := PackedByteArray()
var timer := PackedInt32Array()
var total := PackedInt32Array()
var sched_at := PackedInt32Array()
var sched_warn := PackedInt32Array()
var plan_of := PackedInt32Array()
var active: Array[int] = []
var sched_list: Array[int] = []
var players: Array[Hopper] = []
var gems: Array = []
var events: Array = []
var max_bad := 0
var plan_id := 0
var last_crack_plan := -1
var next_plan := 0
var gem_timer := 0
var breaks := 0
var version := 0


func _init(level_id: int, seed_value: int, p_ramp := 0.0) -> void:
	level = LavaConfig.level(level_id)
	n = level.size
	cells = n * n
	ramp = p_ramp
	round_ticks = int(level.seconds) * LavaConfig.TPS
	rng.seed = seed_value
	director = LavaDirector.new(seed_value)
	max_bad = roundi(level.bad * cells)
	state.resize(cells)
	timer.resize(cells)
	total.resize(cells)
	sched_at.resize(cells)
	sched_warn.resize(cells)
	plan_of.resize(cells)
	for i in cells:
		sched_at[i] = -1


# --- queries ------------------------------------------------------------------------------

func progress() -> float:
	return clampf(float(tick) / float(round_ticks) + ramp, 0.0, 1.0)


func warn_ticks() -> int:
	return roundi(lerpf(level.warn_start, level.warn_floor, progress()) * LavaConfig.TPS)


func beat_ticks() -> int:
	return roundi(lerpf(level.beat_start, level.beat_floor, progress()) * LavaConfig.TPS)


func is_safe(i: int) -> bool:
	return state[i] == LavaConfig.Slab.SOLID and sched_at[i] < 0


func gem_at(i: int) -> int:
	for k in gems.size():
		if gems[k].cell == i:
			return k
	return -1


func neighbours(i: int) -> Array[int]:
	var out: Array[int] = []
	var x := i % n
	var y := i / n
	if y > 0:
		out.append(i - n)
	if y < n - 1:
		out.append(i + n)
	if x > 0:
		out.append(i - 1)
	if x < n - 1:
		out.append(i + 1)
	return out


func has_safe_neighbour(i: int) -> bool:
	for j in neighbours(i):
		if is_safe(j):
			return true
	return false


func bad_count() -> int:
	var c := 0
	for i in cells:
		if not is_safe(i):
			c += 1
	return c


## The whole fairness rule, for tests and for the views (a slab that is "reachable" is one hop away).
func invariant_ok() -> bool:
	var any_safe := false
	for i in cells:
		if is_safe(i):
			any_safe = true
		elif state[i] != LavaConfig.Slab.GONE and not has_safe_neighbour(i):
			return false
	return any_safe


func targets() -> Array[Hopper]:
	var out: Array[Hopper] = []
	for p in players:
		if p.mode == LavaConfig.Mode.ALIVE:
			out.append(p)
	return out


func hopper(seat: int) -> Hopper:
	for p in players:
		if p.seat == seat:
			return p
	return null


func all_away() -> bool:
	if players.is_empty():
		return false
	for p in players:
		if p.mode != LavaConfig.Mode.AWAY:
			return false
	return true


func nearest_safe(x: int, y: int) -> int:
	var best := -1
	var best_d := 1 << 30
	for i in cells:
		if not is_safe(i):
			continue
		var d := (absi(i % n - x) + absi(i / n - y)) * 1000 + i
		if d < best_d:
			best_d = d
			best = i
	return best


## The hop that would help a hopper now, as a Dir, or -1: off a slab that cracks, or nearer to a gem,
## and only onto a slab that stays.
func helpful_dir(p: Hopper) -> int:
	var flee := p.mode == LavaConfig.Mode.ALIVE and state[p.cell(n)] == LavaConfig.Slab.CRACK
	var best := -1
	var best_d := 1 << 30 if flee else _gem_distance(p.x, p.y)
	for dir in 4:
		var x: int = p.x + LavaConfig.DX[dir]
		var y: int = p.y + LavaConfig.DY[dir]
		if x < 0 or y < 0 or x >= n or y >= n or not is_safe(y * n + x):
			continue
		var d := _gem_distance(x, y)
		if d < best_d:
			best_d = d
			best = dir
	return best


## True when slab i still stands while somebody `hops` hops away gets there and hops on, at the rate of
## a person's feet.
func _holds(i: int, hops: int) -> bool:
	var need := roundi((hops + 2) * LavaConfig.TPS / LavaConfig.FOOT_STEPS_PER_S)
	match state[i]:
		LavaConfig.Slab.SOLID:
			return sched_at[i] < 0 or sched_at[i] - tick + sched_warn[i] > need
		LavaConfig.Slab.CRACK:
			return timer[i] > need
	return false


## The first hop, as a Dir, of the shortest way to the nearest gem, round the holes and over slabs that
## crack but hold long enough; where there is no such way, helpful_dir. For the demonstration: a row
## that cracks cuts the board in two, and helpful_dir, which looks one hop far, waits there for seconds.
func path_dir(p: Hopper) -> int:
	var here := p.cell(n)
	var first := {here: -1}
	var hops := {here: 0}
	var queue: Array[int] = [here]
	while not queue.is_empty():
		var at: int = queue.pop_front()
		if at != here and gem_at(at) >= 0:
			return first[at]
		for dir in 4:
			var x: int = at % n + LavaConfig.DX[dir]
			var y: int = at / n + LavaConfig.DY[dir]
			var to := y * n + x
			if x < 0 or y < 0 or x >= n or y >= n or first.has(to) or not _holds(to, hops[at] + 1):
				continue
			first[to] = dir if at == here else first[at]
			hops[to] = hops[at] + 1
			queue.append(to)
	return helpful_dir(p)


## Hops to the nearest gem over a board without holes; more than any board has when there is none.
func _gem_distance(x: int, y: int) -> int:
	var d := 99
	for g in gems:
		d = mini(d, absi(g.cell % n - x) + absi(g.cell / n - y))
	return d


func score_of(seat: int) -> int:
	var p := hopper(seat)
	if p == null:
		return 0
	return p.gems * LavaConfig.GEM_POINTS + p.ghost_gems * LavaConfig.GHOST_GEM_POINTS + maxi(p.hearts, 0) * LavaConfig.HEART_POINTS


func team_score() -> int:
	var s := 0
	for p in players:
		s += score_of(p.seat)
	return s


func take_events() -> Array:
	var e := events
	events = []
	return e


# --- setup --------------------------------------------------------------------------------

func add_player(seat: int) -> Hopper:
	var existing := hopper(seat)
	if existing != null:
		return existing
	var p := Hopper.new()
	p.seat = seat
	p.x = n / 2 - 1 + seat
	p.y = n / 2 - seat
	p.last_step = clock
	players.append(p)
	players.sort_custom(func(a, b): return a.seat < b.seat)
	return p


func remove_player(seat: int) -> void:
	var p := hopper(seat)
	if p != null:
		players.erase(p)


func start() -> void:
	live = true
	tick = 0
	next_plan = LavaConfig.FIRST_CRACK_TICKS
	gem_timer = 90
	for p in players:
		p.last_step = clock


# --- input --------------------------------------------------------------------------------

## A step on one of the hopper's four cells. Holding a cell sends nothing more, so nothing repeats.
func press(seat: int, dir: int) -> void:
	var p := hopper(seat)
	if p == null or over:
		return
	if clock - p.last_press[dir] < LavaConfig.DEBOUNCE_TICKS:
		return
	p.last_press[dir] = clock
	p.last_step = clock
	p.presses += 1
	match p.mode:
		LavaConfig.Mode.FALLING:
			return
		LavaConfig.Mode.AWAY:
			p.mode = LavaConfig.Mode.ALIVE
			p.invuln = LavaConfig.WAKE_INVULN_TICKS
			_place(p)
			events.append({"t": "wake", "seat": seat, "cell": p.cell(n)})
			return
	if p.lock > 0:
		p.buf_dir = dir
		p.buf_age = 0
		return
	_hop(p, dir)


func clear_buffers() -> void:
	for p in players:
		p.buf_dir = -1


func _hop(p: Hopper, dir: int) -> void:
	var nx: int = p.x + LavaConfig.DX[dir]
	var ny: int = p.y + LavaConfig.DY[dir]
	if nx < 0 or ny < 0 or nx >= n or ny >= n:
		p.lock = LavaConfig.BLOCK_LOCK_TICKS
		events.append({"t": "blocked", "seat": p.seat, "dir": dir, "why": "edge", "cell": p.cell(n)})
		return
	var to := ny * n + nx
	if state[to] == LavaConfig.Slab.GONE:
		p.lock = LavaConfig.BLOCK_LOCK_TICKS
		events.append({"t": "blocked", "seat": p.seat, "dir": dir, "why": "lava", "cell": p.cell(n)})
		return
	var from := p.cell(n)
	p.x = nx
	p.y = ny
	p.last_dir = dir
	p.lock = LavaConfig.HOP_LOCK_TICKS
	p.hops += 1
	events.append({"t": "hop", "seat": p.seat, "from": from, "to": to, "dir": dir})
	_pickup(p)


func _pickup(p: Hopper) -> void:
	if p.mode != LavaConfig.Mode.ALIVE and p.mode != LavaConfig.Mode.GHOST:
		return
	var k := gem_at(p.cell(n))
	if k < 0:
		return
	var ghost := p.mode == LavaConfig.Mode.GHOST
	if ghost:
		p.ghost_gems += 1
	else:
		p.gems += 1
	events.append({"t": "gem", "seat": p.seat, "cell": gems[k].cell, "ghost": ghost})
	gems.remove_at(k)


## Puts a hopper on the nearest safe slab.
func _place(p: Hopper) -> void:
	var i := nearest_safe(p.x, p.y)
	if i < 0:
		for j in cells:
			if state[j] == LavaConfig.Slab.SOLID:
				i = j
				break
	p.x = i % n
	p.y = i / n
	p.lock = 0
	p.buf_dir = -1
	_pickup(p)


# --- one tick -----------------------------------------------------------------------------

func step() -> void:
	if over:
		return
	clock += 1
	if not live:
		_tick_players()
		return
	tick += 1
	_tick_players()
	_tick_sched()
	_tick_slabs()
	_tick_gems()
	if tick >= next_plan and tick < round_ticks - warn_ticks():
		plan_id += 1
		var made := director.plan(self)
		next_plan = tick + (beat_ticks() if made > 0 else 30)
	if tick >= round_ticks:
		over = true
		events.append({"t": "end"})


func _tick_players() -> void:
	for p in players:
		if p.lock > 0:
			p.lock -= 1
		if p.invuln > 0:
			p.invuln -= 1
		if p.buf_dir >= 0:
			p.buf_age += 1
			if p.buf_age > LavaConfig.BUFFER_TICKS:
				p.buf_dir = -1
			elif p.lock == 0 and (p.mode == LavaConfig.Mode.ALIVE or p.mode == LavaConfig.Mode.GHOST):
				var d := p.buf_dir
				p.buf_dir = -1
				_hop(p, d)
		if not live:
			continue
		match p.mode:
			LavaConfig.Mode.FALLING:
				p.timer -= 1
				if p.timer <= 0:
					if p.hearts > 0:
						p.mode = LavaConfig.Mode.ALIVE
						p.invuln = LavaConfig.INVULN_TICKS
						_place(p)
						events.append({"t": "respawn", "seat": p.seat, "cell": p.cell(n)})
					else:
						p.mode = LavaConfig.Mode.GHOST
						p.timer = LavaConfig.GHOST_TICKS
						_place(p)
						events.append({"t": "ghost", "seat": p.seat, "cell": p.cell(n)})
			LavaConfig.Mode.GHOST:
				p.timer -= 1
				if p.timer <= 0:
					p.mode = LavaConfig.Mode.ALIVE
					p.hearts = 1
					p.invuln = LavaConfig.INVULN_TICKS
					if not is_safe(p.cell(n)):
						_place(p)
					events.append({"t": "revive", "seat": p.seat, "cell": p.cell(n)})
			LavaConfig.Mode.ALIVE:
				if clock - p.last_step > LavaConfig.AWAY_TICKS:
					p.mode = LavaConfig.Mode.AWAY
					events.append({"t": "away", "seat": p.seat})


func _tick_sched() -> void:
	var i := 0
	while i < sched_list.size():
		var c := sched_list[i]
		if tick >= sched_at[c]:
			sched_list.remove_at(i)
			_start_crack(c)
		else:
			i += 1


func _start_crack(c: int) -> void:
	sched_at[c] = -1
	if state[c] != LavaConfig.Slab.SOLID:
		return
	state[c] = LavaConfig.Slab.CRACK
	timer[c] = sched_warn[c]
	total[c] = sched_warn[c]
	active.append(c)
	version += 1
	var lead := plan_of[c] != last_crack_plan
	last_crack_plan = plan_of[c]
	events.append({"t": "crack", "cell": c, "ticks": total[c], "lead": lead})


func _tick_slabs() -> void:
	var i := 0
	while i < active.size():
		var c := active[i]
		timer[c] -= 1
		if state[c] == LavaConfig.Slab.CRACK:
			if timer[c] == LavaConfig.BRINK_TICKS:
				events.append({"t": "brink", "cell": c})
			if timer[c] <= 0:
				_break(c)
		elif timer[c] <= 0:
			state[c] = LavaConfig.Slab.SOLID
			events.append({"t": "return", "cell": c})
			active.remove_at(i)
			version += 1
			continue
		i += 1


func _break(c: int) -> void:
	state[c] = LavaConfig.Slab.GONE
	timer[c] = roundi(level.gone * LavaConfig.TPS)
	total[c] = timer[c]
	breaks += 1
	version += 1
	events.append({"t": "break", "cell": c})
	var k := gem_at(c)
	if k >= 0:
		gems.remove_at(k)
	for p in players:
		if p.cell(n) != c or p.mode != LavaConfig.Mode.ALIVE:
			continue
		if p.invuln > 0:
			_place(p)
			events.append({"t": "bounce", "seat": p.seat, "cell": p.cell(n)})
		else:
			p.mode = LavaConfig.Mode.FALLING
			p.hearts -= 1
			p.burns += 1
			p.timer = LavaConfig.RESPAWN_TICKS
			p.buf_dir = -1
			events.append({"t": "burn", "seat": p.seat, "cell": c, "hearts": p.hearts})


func _tick_gems() -> void:
	var i := 0
	while i < gems.size():
		gems[i].left -= 1
		if gems[i].left <= 0:
			events.append({"t": "gem_gone", "cell": gems[i].cell})
			gems.remove_at(i)
		else:
			i += 1
	gem_timer -= 1
	var cap: int = level.gem_base + (1 if players.size() > 1 else 0)
	if gem_timer <= 0 and gems.size() < cap:
		_spawn_gem()
		gem_timer = roundi(level.gem_every * LavaConfig.TPS)


func _spawn_gem() -> void:
	var far: Array[int] = []
	var near: Array[int] = []
	for i in cells:
		if not is_safe(i) or gem_at(i) >= 0:
			continue
		var dmin := 99
		for p in players:
			dmin = mini(dmin, absi(i % n - p.x) + absi(i / n - p.y))
		if dmin >= 2:
			far.append(i)
		elif dmin >= 1:
			near.append(i)
	var pool := far if not far.is_empty() else near
	if pool.is_empty():
		return
	var cell: int = pool[rng.randi_range(0, pool.size() - 1)]
	gems.append({"cell": cell, "left": roundi(level.gem_life * LavaConfig.TPS)})
	events.append({"t": "gem_new", "cell": cell})


# --- used by the director -----------------------------------------------------------------

## Schedules a crack on slab i `delay` ticks from now, unless that would break the fairness rule.
func try_mark(i: int, delay: int) -> bool:
	if i < 0 or i >= cells or not is_safe(i) or gem_at(i) >= 0:
		return false
	sched_at[i] = tick + delay
	sched_warn[i] = warn_ticks()
	if bad_count() > max_bad or not _local_ok(i):
		sched_at[i] = -1
		return false
	plan_of[i] = plan_id
	sched_list.append(i)
	version += 1
	return true


## Only the slab and its four neighbours can lose their safe neighbour when slab i stops being safe.
func _local_ok(i: int) -> bool:
	var check: Array[int] = neighbours(i)
	check.append(i)
	for j in check:
		if state[j] == LavaConfig.Slab.GONE or is_safe(j):
			continue
		if not has_safe_neighbour(j):
			return false
	return true
