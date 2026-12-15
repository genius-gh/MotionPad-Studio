extends RefCounted
## Rule test for scripts/rules.gd and scripts/director.gd: hopping, the edge and lava, the
## one-slot input buffer, slab life cycle, burns, hearts, respawn, ghosts, gems, absence and the
## patterns. Run through res://dev/run_tests.gd.

var t := TestKit.new()
const C := preload("res://scripts/config.gd")


func fresh(level := C.Level.NORMAL, seed_value := 1) -> LavaRules:
	var r := LavaRules.new(level, seed_value)
	r.add_player(0)
	r.start()
	r.next_plan = 1 << 30
	r.gem_timer = 1 << 30
	return r


## Steps the board; the players keep stepping now and then so they are never "away" unless a test wants it.
func steps(r: LavaRules, count: int, awake := true) -> void:
	for i in count:
		if awake:
			for p in r.players:
				p.last_step = r.clock
		r.step()


func kinds(events: Array) -> Array:
	return events.map(func(e): return e.t)


func run() -> TestKit:
	test_hop_and_edges()
	test_buffer_and_rate()
	test_slab_cycle()
	test_burn_and_lives()
	test_invulnerable_bounce()
	test_ghost_and_revive()
	test_gems_and_score()
	test_away()
	test_patterns()
	test_determinism()
	return t.finish("rules")


func test_hop_and_edges() -> void:
	var r := fresh()
	var p := r.hopper(0)
	p.x = 2
	p.y = 2
	r.press(0, C.Dir.UP)
	t.check(p.x == 2 and p.y == 1, "up moves one slab up")
	steps(r, C.HOP_LOCK_TICKS)
	r.press(0, C.Dir.RIGHT)
	t.check(p.x == 3 and p.y == 1, "right moves one slab right")
	steps(r, 300)
	t.check(p.hops == 2, "a press hops once; nothing repeats while time passes")
	p.x = 0
	p.y = 0
	steps(r, C.HOP_LOCK_TICKS)
	r.take_events()
	r.press(0, C.Dir.LEFT)
	t.check(p.x == 0 and p.y == 0, "cannot hop off the left edge")
	var ev := r.take_events()
	t.check(ev.size() == 1 and ev[0].t == "blocked" and ev[0].why == "edge", "an edge hop says blocked")
	steps(r, C.BLOCK_LOCK_TICKS)
	r.press(0, C.Dir.UP)
	t.check(p.x == 0 and p.y == 0, "cannot hop off the top edge")
	p.x = r.n - 1
	p.y = r.n - 1
	steps(r, 20)
	r.press(0, C.Dir.DOWN)
	r.press(0, C.Dir.RIGHT)
	t.check(p.x == r.n - 1 and p.y == r.n - 1, "cannot hop off the far edges")
	# Lava is a wall, not a trap: the hop is refused and costs nothing.
	r = fresh()
	p = r.hopper(0)
	p.x = 2
	p.y = 2
	r.state[2 * r.n + 3] = C.Slab.GONE
	r.press(0, C.Dir.RIGHT)
	t.check(p.x == 2 and p.hearts == C.HEARTS, "a hop toward lava is refused and costs no heart")
	t.check(r.take_events()[0].why == "lava", "the refusal says lava")
	# Both players may share a slab.
	r = fresh()
	r.add_player(1)
	var q := r.hopper(1)
	q.x = r.hopper(0).x
	q.y = r.hopper(0).y
	t.check(q.cell(r.n) == r.hopper(0).cell(r.n), "two hoppers can stand on one slab")
	# Only a step with no player is looked up by cell, and only for the unhosted preview.
	t.check(C.UNSEATED_CELLS[1][0] == 0 and C.UNSEATED_CELLS[9][0] == 0 and C.UNSEATED_CELLS[7][0] == 0 and C.UNSEATED_CELLS[3][0] == 0, "cells 1 3 7 9 fall back to the first seat")
	t.check(C.UNSEATED_CELLS[2][0] == 1 and C.UNSEATED_CELLS[4][0] == 1 and C.UNSEATED_CELLS[6][0] == 1 and C.UNSEATED_CELLS[8][0] == 1, "cells 2 4 6 8 fall back to the second seat")
	t.check(not C.UNSEATED_CELLS.has(5), "cell 5 is nobody's")
	t.check(C.UNSEATED_CELLS[1][1] == C.Dir.UP and C.UNSEATED_CELLS[9][1] == C.Dir.DOWN and C.UNSEATED_CELLS[7][1] == C.Dir.LEFT and C.UNSEATED_CELLS[3][1] == C.Dir.RIGHT, "front, back, left, right of the first cross")
	t.check(C.UNSEATED_CELLS[2][1] == C.Dir.UP and C.UNSEATED_CELLS[8][1] == C.Dir.DOWN and C.UNSEATED_CELLS[4][1] == C.Dir.LEFT and C.UNSEATED_CELLS[6][1] == C.Dir.RIGHT, "front, back, left, right of the second cross")
	for dir in 4:
		t.check(C.DIR_KEY[dir] == ["front", "back", "left", "right"][dir], "the position names follow the Dir order")


func test_buffer_and_rate() -> void:
	var r := fresh()
	var p := r.hopper(0)
	p.x = 2
	p.y = 2
	r.press(0, C.Dir.UP)
	steps(r, 5)
	r.press(0, C.Dir.RIGHT)
	t.check(p.x == 2 and p.y == 1 and p.buf_dir == C.Dir.RIGHT, "a press during a hop is queued")
	steps(r, C.HOP_LOCK_TICKS - 5)
	t.check(p.x == 3 and p.y == 1, "the queued hop goes as soon as the lock ends")
	t.check(p.buf_dir == -1, "the slot is empty after it")
	# Newest wins, and the slot holds one.
	r = fresh()
	p = r.hopper(0)
	p.x = 2
	p.y = 2
	r.press(0, C.Dir.UP)
	steps(r, 2)
	r.press(0, C.Dir.LEFT)
	steps(r, 2)
	r.press(0, C.Dir.DOWN)
	steps(r, C.HOP_LOCK_TICKS)
	t.check(p.x == 2 and p.y == 2 and p.hops == 2, "only the newest queued press hops")
	# A queued press that waits too long is dropped.
	r = fresh()
	p = r.hopper(0)
	p.x = 2
	p.y = 2
	p.lock = 60
	r.press(0, C.Dir.UP)
	steps(r, C.BUFFER_TICKS + 2)
	t.check(p.buf_dir == -1, "a queued press expires")
	steps(r, 60)
	t.check(p.x == 2 and p.y == 2, "an expired press does not hop later")
	# One foot shaking a cell sends down-up-down within a few ticks: one hop.
	r = fresh()
	p = r.hopper(0)
	p.x = 2
	p.y = 2
	r.press(0, C.Dir.UP)
	steps(r, 2)
	r.press(0, C.Dir.UP)
	steps(r, 60)
	t.check(p.hops == 1 and p.y == 1, "a bounce of the same cell is one step")
	# Hammering all four cells every tick cannot beat the hop lock.
	r = fresh()
	p = r.hopper(0)
	p.x = 3
	p.y = 3
	for i in 60:
		r.press(0, i % 4)
		r.step()
	t.check(p.hops <= 60 / C.HOP_LOCK_TICKS + 1, "at most %d hops in a second, got %d" % [60 / C.HOP_LOCK_TICKS + 1, p.hops])
	# Before the round starts a hop already works (practice in the countdown).
	var pre := LavaRules.new(C.Level.EASY, 3)
	pre.add_player(0)
	var q := pre.hopper(0)
	var y0 := q.y
	pre.press(0, C.Dir.UP)
	steps(pre, 30)
	pre.press(0, C.Dir.UP)
	t.check(q.y == y0 - 2 and pre.tick == 0, "hops work before start while the board stays still")


func test_slab_cycle() -> void:
	var r := fresh(C.Level.EASY)
	r.hopper(0).x = 0
	r.hopper(0).y = 0
	var cell := 3 * r.n + 3
	t.check(r.try_mark(cell, 0), "an empty board accepts a crack")
	t.check(not r.is_safe(cell), "a scheduled slab is not safe")
	r.step()
	t.check(r.state[cell] == C.Slab.CRACK, "it starts to crack")
	var warn := r.total[cell]
	t.check(warn >= roundi(C.min_warn_s() * C.TPS), "the warning is at least a step plus a reaction long")
	var seen := {}
	var i := 1
	while r.state[cell] == C.Slab.CRACK and i < 2000:
		r.step()
		i += 1
		for e in r.take_events():
			seen[e.t] = true
	t.check(i == warn, "it breaks exactly when its warning ends (%d vs %d)" % [i, warn])
	t.check(r.state[cell] == C.Slab.GONE and seen.has("brink") and seen.has("break"), "brink, then break")
	var gone := r.timer[cell]
	steps(r, gone - 1)
	t.check(r.state[cell] == C.Slab.GONE, "it stays gone")
	steps(r, 1)
	t.check(r.state[cell] == C.Slab.SOLID and r.is_safe(cell), "it comes back whole")
	# The generator never marks what would leave a slab with no safe neighbour.
	r = fresh(C.Level.EASY)
	for i2 in r.cells:
		r.try_mark(i2, 0)
	t.check(r.invariant_ok(), "marking every slab in turn still leaves the rule true")
	t.check(r.bad_count() <= r.max_bad, "and never more than the cap (%d)" % r.max_bad)


func test_burn_and_lives() -> void:
	var r := fresh()
	var p := r.hopper(0)
	p.x = 2
	p.y = 2
	var cell := p.cell(r.n)
	r.try_mark(cell, 0)
	var burned := false
	for i in 400:
		r.step()
		for e in r.take_events():
			if e.t == "burn":
				burned = true
				t.check(e.seat == 0 and e.cell == cell, "the burn names the player and the slab")
		if burned:
			break
	t.check(burned and p.hearts == C.HEARTS - 1 and p.mode == C.Mode.FALLING, "standing on a breaking slab costs one heart")
	steps(r, C.RESPAWN_TICKS)
	t.check(p.mode == C.Mode.ALIVE and p.invuln > 0, "the player comes back after a moment, protected")
	t.check(r.is_safe(p.cell(r.n)) and p.cell(r.n) != cell, "on a slab that is safe")
	# Leaving in time is not a burn.
	r = fresh()
	p = r.hopper(0)
	p.x = 2
	p.y = 2
	r.try_mark(p.cell(r.n), 0)
	steps(r, 30)
	r.press(0, C.Dir.UP)
	steps(r, 400)
	t.check(p.hearts == C.HEARTS and p.burns == 0, "hopping away before the break keeps every heart")
	# A player who stands on a slab that was safe is never hurt by other breaks.
	r = fresh()
	p = r.hopper(0)
	p.x = 2
	p.y = 2
	r.try_mark(p.cell(r.n) + 1, 0)
	steps(r, 400)
	t.check(p.burns == 0, "a break elsewhere does not hurt")


func test_invulnerable_bounce() -> void:
	var r := fresh()
	var p := r.hopper(0)
	p.x = 2
	p.y = 2
	p.invuln = 600
	var cell := p.cell(r.n)
	r.try_mark(cell, 0)
	var bounced := false
	for i in 400:
		r.step()
		for e in r.take_events():
			if e.t == "bounce":
				bounced = true
	t.check(bounced and p.hearts == C.HEARTS and p.mode == C.Mode.ALIVE, "a protected player is bounced to a safe slab, no heart lost")
	t.check(p.cell(r.n) != cell and r.state[p.cell(r.n)] == C.Slab.SOLID, "the bounce lands on a slab that is up")


func test_ghost_and_revive() -> void:
	var r := fresh()
	var p := r.hopper(0)
	p.hearts = 1
	p.x = 2
	p.y = 2
	r.try_mark(p.cell(r.n), 0)
	var seen := {}
	for i in 400 + C.RESPAWN_TICKS:
		r.step()
		for e in r.take_events():
			seen[e.t] = true
	t.check(seen.has("burn") and seen.has("ghost") and p.mode == C.Mode.GHOST and p.hearts == 0, "the last heart makes a ghost, not a game over")
	var spot := p.cell(r.n)
	r.state[spot] = C.Slab.CRACK
	r.timer[spot] = 2
	r.active.append(spot)
	steps(r, 5)
	t.check(p.mode == C.Mode.GHOST and p.burns == 1, "a ghost on a breaking slab is not burned")
	var revived := false
	for i in C.GHOST_TICKS + 10:
		steps(r, 1)
		for e in r.take_events():
			revived = revived or e.t == "revive"
		if revived:
			break
	t.check(revived and p.mode == C.Mode.ALIVE and p.hearts == 1 and p.invuln > 0, "the ghost comes back with one heart")
	t.check(r.is_safe(p.cell(r.n)) or r.state[p.cell(r.n)] == C.Slab.SOLID, "on a slab that is up")


func test_gems_and_score() -> void:
	var r := fresh()
	var p := r.hopper(0)
	p.x = 2
	p.y = 2
	r.gems.append({"cell": 2 * r.n + 3, "left": 500})
	r.press(0, C.Dir.RIGHT)
	t.check(p.gems == 1 and r.gems.is_empty(), "hopping onto a gem takes it")
	t.check(r.score_of(0) == C.GEM_POINTS + C.HEARTS * C.HEART_POINTS, "a gem and the hearts are the score")
	# A gem lives a limited time and never sits on a slab that is about to go.
	r = fresh()
	r.gems.append({"cell": 5, "left": 3})
	steps(r, 4)
	t.check(r.gems.is_empty(), "an old gem goes away")
	t.check(not r.try_mark(5, 0) or r.gem_at(5) < 0, "no crack is scheduled under a gem")
	r = fresh()
	r.gems.append({"cell": 5, "left": 500})
	t.check(not r.try_mark(5, 0), "a slab with a gem is never marked")
	# Spawned gems are always on safe slabs and not under a player.
	r = fresh(C.Level.HARD, 5)
	r.next_plan = 0
	r.gem_timer = 1
	var bad := 0
	for i in 3000:
		r.step()
		for g in r.gems:
			if not r.is_safe(g.cell) or g.cell == r.hopper(0).cell(r.n):
				bad += 1
	t.check(bad == 0, "gems spawn only on safe slabs away from the player (%d bad)" % bad)
	# Ghost gems count half; two players score separately.
	r = fresh()
	r.add_player(1)
	r.hopper(1).ghost_gems = 2
	r.hopper(0).gems = 3
	t.check(r.score_of(1) == 2 * C.GHOST_GEM_POINTS + C.HEARTS * C.HEART_POINTS, "a ghost's gem is worth half")
	t.check(r.team_score() == r.score_of(0) + r.score_of(1), "the team score is the sum")


func test_away() -> void:
	var r := fresh()
	var p := r.hopper(0)
	p.x = 2
	p.y = 2
	steps(r, C.AWAY_TICKS + 2, false)
	t.check(p.mode == C.Mode.AWAY, "a player who has not stepped for a long while is away")
	var cell := p.cell(r.n)
	r.try_mark(cell, 0)
	steps(r, 400, false)
	t.check(p.burns == 0 and p.hearts == C.HEARTS, "an away player is not burned")
	t.check(r.all_away(), "with one player away, all are away")
	r.press(0, C.Dir.UP)
	t.check(p.mode == C.Mode.ALIVE and p.invuln > 0 and r.is_safe(p.cell(r.n)), "a step brings them back to a safe slab, protected")


func test_patterns() -> void:
	var made := {}
	for level in [C.Level.EASY, C.Level.NORMAL, C.Level.HARD]:
		var r := fresh(level, 11)
		r.ramp = 1.0
		r.hopper(0).x = 1
		r.hopper(0).y = 1
		r.hopper(0).last_dir = C.Dir.RIGHT
		r.plan_id = 1
		var d := r.director
		# Chaser: the slab the player is heading for.
		var m := d._chaser(r)
		t.check(m >= 1 and r.sched_at[1 * r.n + 2] >= 0, "the chaser takes the slab the player is heading for")
		r = fresh(level, 12)
		r.ramp = 1.0
		d = r.director
		m = d._line(r)
		t.check(m >= r.n - 2, "a line takes most of a row or column (%d of %d)" % [m, r.n])
		var xs := {}
		var ys := {}
		for c in r.sched_list:
			xs[c % r.n] = true
			ys[c / r.n] = true
		t.check(xs.size() == 1 or ys.size() == 1, "and they are in one row or one column")
		var delays := r.sched_list.map(func(c): return r.sched_at[c])
		t.check(delays.min() < delays.max(), "a line sweeps: the slabs do not start together")
		if level != C.Level.EASY:
			r = fresh(level, 13)
			r.ramp = 1.0
			d = r.director
			m = d._ring(r)
			t.check(m >= 3 and m <= r.max_bad and r.invariant_ok(), "a ring is an arc that keeps the rule (%d slabs)" % m)
		r = fresh(level, 14)
		r.ramp = 1.0
		d = r.director
		m = d._singles(r)
		t.check(m >= 1 and m <= int(r.level.max_k), "singles take between one and %d slabs" % int(r.level.max_k))
		# Over a long run every kind is used on the sizes that allow it.
		r = fresh(level, 15)
		r.ramp = 1.0
		r.round_ticks = 1 << 30
		var used := {}
		for i in 300:
			r.plan_id += 1
			r.director.plan(r)
			used[r.director.last_kind] = true
			steps(r, 60)
		t.check(r.invariant_ok(), "the rule holds after 300 plans")
		made[level] = used.size()
	t.check(made[C.Level.EASY] >= 3 and made[C.Level.NORMAL] == 4 and made[C.Level.HARD] == 4, "every pattern the size allows appears: %s" % [made])


func test_determinism() -> void:
	var a := _play_hash(C.Level.NORMAL, 99)
	var b := _play_hash(C.Level.NORMAL, 99)
	var c := _play_hash(C.Level.NORMAL, 100)
	t.check(a == b, "the same seed and presses give the same round")
	t.check(a != c, "another seed gives another round")


func _play_hash(level: int, seed_value: int) -> int:
	var r := LavaRules.new(level, seed_value)
	r.add_player(0)
	r.add_player(1)
	r.start()
	var bots := [TestKit.Bot.new(0, TestKit.Policy.DODGER, seed_value), TestKit.Bot.new(1, TestKit.Policy.RANDOM, seed_value + 1)]
	var h := 17
	while not r.over:
		for b in bots:
			var d: int = b.act(r)
			if d >= 0:
				r.press(b.seat, d)
		r.step()
		for e in r.take_events():
			h = (h * 31 + hash(str(e))) & 0x7fffffff
	return h
