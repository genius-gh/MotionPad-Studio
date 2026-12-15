class_name TestKit
extends RefCounted
## Shared by the rule tests: a failure counter and the players the fairness tests use. A bot
## sees what a person sees (cracking slabs, lava), reacts after REACTION_S and presses at most
## every STEP_GAP ticks, which is the foot rate the warning times are tuned for.

enum Policy { IDLE, RANDOM, CAMPER, DODGER }

const REACTION_TICKS := 30
const STEP_GAP := 20

var failures := 0
var checks := 0
var finished := false


func check(ok: bool, what: String) -> void:
	checks += 1
	if not ok:
		failures += 1
		printerr("FAIL: ", what)


## The last line of a suite. "OK <name> <n> checks" is what proves it ran to the end; run_tests.gd
## refuses a suite that never got here.
func finish(name: String) -> TestKit:
	finished = true
	if failures > 0 or checks == 0:
		print("FAIL %s %d checks, %d failures" % [name, checks, failures])
	else:
		print("OK %s %d checks" % [name, checks])
	return self


func passed() -> bool:
	return finished and checks > 0 and failures == 0


class Bot:
	extends RefCounted
	var seat := 0
	var policy := Policy.DODGER
	var rng := RandomNumberGenerator.new()
	var reaction: int = 30
	var seen_since := -1
	var seen_cell := -1
	var last_press := -1000

	func _init(p_seat: int, p_policy: int, seed_value: int) -> void:
		seat = p_seat
		policy = p_policy
		rng.seed = seed_value

	## Returns a direction to press now, or -1.
	func act(r: LavaRules) -> int:
		var p := r.hopper(seat)
		if p == null or policy == Policy.IDLE:
			return -1
		var now := r.clock
		if now - last_press < STEP_GAP:
			return -1
		if policy == Policy.RANDOM:
			if rng.randf() < 0.15:
				last_press = now
				return rng.randi_range(0, 3)
			return -1
		var here := p.cell(r.n)
		if p.mode == LavaConfig.Mode.FALLING:
			seen_cell = -1
			return -1
		if r.state[here] == LavaConfig.Slab.CRACK:
			if seen_cell != here:
				seen_cell = here
				seen_since = now
			if now - seen_since >= reaction:
				var d := _safe_dir(r, p)
				if d >= 0:
					last_press = now
					return d
			return -1
		seen_cell = -1
		if policy == Policy.DODGER and not r.gems.is_empty() and p.mode == LavaConfig.Mode.ALIVE:
			var d := _toward_gem(r, p)
			if d >= 0:
				last_press = now
				return d
		return -1

	func _visible_ok(r: LavaRules, x: int, y: int) -> bool:
		if x < 0 or y < 0 or x >= r.n or y >= r.n:
			return false
		return r.state[y * r.n + x] == LavaConfig.Slab.SOLID

	func _safe_dir(r: LavaRules, p: LavaRules.Hopper) -> int:
		var start := rng.randi_range(0, 3)
		for k in 4:
			var d := (start + k) % 4
			if _visible_ok(r, p.x + LavaConfig.DX[d], p.y + LavaConfig.DY[d]):
				return d
		return -1

	func _toward_gem(r: LavaRules, p: LavaRules.Hopper) -> int:
		var best := -1
		var best_d := 1 << 30
		for g in r.gems:
			var d: int = absi(g.cell % r.n - p.x) + absi(g.cell / r.n - p.y)
			if d < best_d:
				best_d = d
				best = g.cell
		if best < 0 or best_d == 0:
			return -1
		for d in 4:
			var nx: int = p.x + LavaConfig.DX[d]
			var ny: int = p.y + LavaConfig.DY[d]
			if _visible_ok(r, nx, ny) and absi(best % r.n - nx) + absi(best / r.n - ny) < best_d:
				return d
		return -1
