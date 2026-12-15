extends RefCounted
## The fairness proof, by simulation: for every board size, one and two players, many seeds and
## several kinds of player (standing still, wandering, a human-speed dodger), the rule "every slab
## that is not lava is safe or has a safe slab next to it" holds at every change of the board,
## every warning is long enough for a step plus a child's reaction, and a dodger that sees only
## what a person sees (cracking slabs) and reacts at human speed is never burned. A player who
## stands still must burn, or the test would prove nothing.
## Run through res://dev/run_tests.gd.

const C := preload("res://scripts/config.gd")
var t := TestKit.new()
var seeds_per_config := 100
var report := {}


## Written again here on purpose, from the raw arrays, so the test does not trust the code it tests.
func independent_ok(r: LavaRules) -> bool:
	var n := r.n
	var safe_count := 0
	for y in n:
		for x in n:
			var i := y * n + x
			if r.state[i] == 0 and r.sched_at[i] < 0:
				safe_count += 1
				continue
			if r.state[i] == 2:
				continue
			var found := false
			for d in 4:
				var nx: int = x + C.DX[d]
				var ny: int = y + C.DY[d]
				if nx < 0 or ny < 0 or nx >= n or ny >= n:
					continue
				var j := ny * n + nx
				if r.state[j] == 0 and r.sched_at[j] < 0:
					found = true
			if not found:
				return false
	return safe_count >= 1


func independent_bad(r: LavaRules) -> int:
	var c := 0
	for i in r.cells:
		if not (r.state[i] == 0 and r.sched_at[i] < 0):
			c += 1
	return c


func run() -> TestKit:
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("seeds="):
			seeds_per_config = int(arg.substr(6))
	var started := Time.get_ticks_msec()
	for level in [C.Level.EASY, C.Level.NORMAL, C.Level.HARD]:
		t.check(C.level(level).warn_floor >= C.min_warn_s() + 0.3, "level %d: the shortest warning (%.2f s) is a foot step plus a reaction (%.2f s) plus margin" % [level, C.level(level).warn_floor, C.min_warn_s()])
		for players in [1, 2]:
			run_config(level, players)
	run_slow_bots()
	print("rounds per config: ", seeds_per_config, "; ", report)
	print("elapsed ms: ", Time.get_ticks_msec() - started)
	return t.finish("fair")


func run_config(level: int, players: int) -> void:
	var stats := {"rounds": 0, "ticks": 0, "breaks": 0, "cracks": 0, "idle_rounds": 0, "idle_burned": 0, "dodger_burns": 0, "min_warn": 9999, "max_bad": 0, "checks": 0, "gems": 0, "plans_used": {}}
	for s in seeds_per_config:
		var policy: int = [TestKit.Policy.DODGER, TestKit.Policy.CAMPER, TestKit.Policy.RANDOM, TestKit.Policy.IDLE][s % 4]
		var full := s % 2 == 0
		var r := LavaRules.new(level, 1000 * level + 10 * players + s * 7 + 1, 0.0 if full else 1.0)
		if not full:
			r.round_ticks = 30 * C.TPS
		var bots: Array = []
		for seat in players:
			r.add_player(seat)
			bots.append(TestKit.Bot.new(seat, policy if seat == 0 else [TestKit.Policy.DODGER, TestKit.Policy.RANDOM][s % 2], s * 13 + seat))
		r.start()
		var last_version := -1
		var tag := "L%d P%d seed %d policy %d" % [level, players, s, policy]
		while not r.over:
			for b in bots:
				var d: int = b.act(r)
				if d >= 0:
					r.press(b.seat, d)
			r.step()
			stats.ticks += 1
			if r.version != last_version:
				last_version = r.version
				stats.checks += 1
				if not independent_ok(r):
					t.check(false, "the rule broke: %s tick %d" % [tag, r.tick])
					return
				stats.max_bad = maxi(stats.max_bad, independent_bad(r))
				if independent_bad(r) > r.max_bad:
					t.check(false, "more than the cap of slabs unsafe: %s" % tag)
					return
			for e in r.take_events():
				match e.t:
					"crack":
						stats.cracks += 1
						stats.min_warn = mini(stats.min_warn, e.ticks)
						if e.ticks < roundi(C.min_warn_s() * C.TPS) + 18:
							t.check(false, "a warning of %d ticks is too short: %s" % [e.ticks, tag])
							return
						for p in r.players:
							if p.mode == C.Mode.ALIVE and p.cell(r.n) == e.cell:
								var out := false
								for d in 4:
									var nx: int = p.x + C.DX[d]
									var ny: int = p.y + C.DY[d]
									if nx >= 0 and ny >= 0 and nx < r.n and ny < r.n:
										var j: int = ny * r.n + nx
										out = out or (r.state[j] == 0 and r.sched_at[j] < 0)
								if not out:
									t.check(false, "a player stands on a new crack with no safe slab beside it: %s" % tag)
									return
					"break":
						stats.breaks += 1
					"gem":
						stats.gems += 1
		stats.rounds += 1
		for b in bots:
			var p := r.hopper(b.seat)
			if b.policy == TestKit.Policy.DODGER or b.policy == TestKit.Policy.CAMPER:
				stats.dodger_burns += p.burns
				if p.burns > 0:
					t.check(false, "a human-speed dodger was burned: %s seat %d burns %d" % [tag, b.seat, p.burns])
			if b.policy == TestKit.Policy.IDLE:
				stats.idle_rounds += 1
				if p.burns > 0:
					stats.idle_burned += 1
	var label := "L%d P%d" % [level, players]
	t.check(stats.breaks >= stats.rounds * 6, "%s: slabs really break (%d breaks in %d rounds)" % [label, stats.breaks, stats.rounds])
	t.check(stats.idle_rounds == 0 or stats.idle_burned * 2 >= stats.idle_rounds, "%s: a player who never moves burns in most rounds (%d of %d)" % [label, stats.idle_burned, stats.idle_rounds])
	t.check(stats.gems > 0, "%s: gems get picked up" % label)
	report[label] = "rounds %d, ticks %d, rule checked %d times, breaks %d, shortest warning %d ticks, most unsafe at once %d, idle burned %d/%d, dodger burns %d" % [stats.rounds, stats.ticks, stats.checks, stats.breaks, stats.min_warn, stats.max_bad, stats.idle_burned, stats.idle_rounds, stats.dodger_burns]


## A bot that reacts later than the shortest warning must lose hearts, or the dodger result above would prove nothing.
func run_slow_bots() -> void:
	var burned := 0
	var rounds := 12
	for s in rounds:
		var r := LavaRules.new(C.Level.HARD, 5000 + s, 1.0)
		r.round_ticks = 30 * C.TPS
		r.add_player(0)
		var bot := TestKit.Bot.new(0, TestKit.Policy.CAMPER, s)
		bot.reaction = 110
		r.start()
		while not r.over:
			var d: int = bot.act(r)
			if d >= 0:
				r.press(0, d)
			r.step()
			r.take_events()
		if r.hopper(0).burns > 0:
			burned += 1
	t.check(burned >= rounds / 2, "a bot that reacts after the shortest warning (110 ticks) does burn (%d of %d rounds)" % [burned, rounds])
