class_name LavaDirector
extends RefCounted
## Chooses which slabs crack next. Four patterns, unlocked as the round goes on; each slab it
## names goes through LavaRules.try_mark(), which refuses any that would break the fairness rule,
## so a row or ring simply comes out with gaps where a hopper needs one.

enum Kind { SINGLES, CHASER, LINE, RING }

var rng := RandomNumberGenerator.new()
var last_kind := -1
var turn := 0


func _init(seed_value: int) -> void:
	rng.seed = seed_value ^ 0x51ab


## Returns how many slabs were scheduled.
func plan(r: LavaRules) -> int:
	var p := r.progress()
	var weights := {Kind.SINGLES: 1.0}
	if p >= r.level.chaser_from and not r.targets().is_empty():
		weights[Kind.CHASER] = 0.8
	if p >= r.level.line_from:
		weights[Kind.LINE] = 0.7
	if p >= r.level.ring_from and r.n >= 6:
		weights[Kind.RING] = 0.5
	if weights.has(last_kind):
		weights[last_kind] *= 0.4
	var sum := 0.0
	for k in weights:
		sum += weights[k]
	var roll := rng.randf() * sum
	var kind: int = Kind.SINGLES
	for k in weights:
		roll -= weights[k]
		if roll <= 0.0:
			kind = k
			break
	last_kind = kind
	var made := 0
	match kind:
		Kind.CHASER:
			made = _chaser(r)
		Kind.LINE:
			made = _line(r)
		Kind.RING:
			made = _ring(r)
	if made == 0:
		made = _singles(r)
	return made


func _singles(r: LavaRules) -> int:
	var cap := mini(int(r.level.max_k), 1 + int(r.progress() * float(r.level.max_k)))
	var want := rng.randi_range(1, cap)
	var made := 0
	var tries := 0
	var near := r.targets()
	while made < want and tries < 30:
		tries += 1
		var i := rng.randi_range(0, r.cells - 1)
		if not near.is_empty() and rng.randf() < 0.5:
			var p: LavaRules.Hopper = near[rng.randi_range(0, near.size() - 1)]
			var x := clampi(p.x + rng.randi_range(-2, 2), 0, r.n - 1)
			var y := clampi(p.y + rng.randi_range(-2, 2), 0, r.n - 1)
			i = y * r.n + x
		if r.try_mark(i, made * 8):
			made += 1
	return made


## Aims at the slab a hopper is heading for (one hop on from where it last went), or the one it stands on.
func _chaser(r: LavaRules) -> int:
	var ts := r.targets()
	turn += 1
	var p: LavaRules.Hopper = ts[turn % ts.size()]
	var made := 0
	var ax: int = p.x + LavaConfig.DX[p.last_dir]
	var ay: int = p.y + LavaConfig.DY[p.last_dir]
	if ax >= 0 and ay >= 0 and ax < r.n and ay < r.n and r.try_mark(ay * r.n + ax, 0):
		made += 1
	elif r.try_mark(p.cell(r.n), 0):
		made += 1
	if r.level.id == LavaConfig.Level.HARD and r.try_mark(p.cell(r.n), 10):
		made += 1
	return made


func _line(r: LavaRules) -> int:
	var horizontal := rng.randf() < 0.5
	var at := rng.randi_range(0, r.n - 1)
	var ts := r.targets()
	if not ts.is_empty() and rng.randf() < 0.6:
		var p: LavaRules.Hopper = ts[rng.randi_range(0, ts.size() - 1)]
		at = p.y if horizontal else p.x
	var forward := rng.randf() < 0.5
	var made := 0
	for j in r.n:
		var k := j if forward else r.n - 1 - j
		var cell := at * r.n + k if horizontal else k * r.n + at
		if r.try_mark(cell, j * LavaConfig.LINE_STAGGER):
			made += 1
	return made


func _ring(r: LavaRules) -> int:
	var d := rng.randi_range(0, r.n / 2 - 1)
	var lo := d
	var hi := r.n - 1 - d
	var path: Array[int] = []
	for x in range(lo, hi + 1):
		path.append(lo * r.n + x)
	for y in range(lo + 1, hi + 1):
		path.append(y * r.n + hi)
	for x in range(hi - 1, lo - 1, -1):
		path.append(hi * r.n + x)
	for y in range(hi - 1, lo, -1):
		path.append(y * r.n + lo)
	var start := rng.randi_range(0, path.size() - 1)
	var step := 1 if rng.randf() < 0.5 else -1
	var made := 0
	for j in path.size():
		var cell := path[posmod(start + step * j, path.size())]
		if r.try_mark(cell, j * LavaConfig.RING_STAGGER):
			made += 1
	return made
