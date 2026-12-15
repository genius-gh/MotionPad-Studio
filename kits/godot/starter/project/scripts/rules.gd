class_name Rules
extends RefCounted
## The rules, with no nodes and no clock of their own: board.gd feeds in steps and time, and
## test/run.gd drives them headless. Replace the game, keep the shape.

const TARGET_CELLS: Array[int] = [1, 2, 3, 4, 6, 7, 8, 9]  # the centre is home: never a target
const ROUND_MS := 30000.0

var mode := "start"
var score := 0
var target := 0
var _clock := 0.0
var _started_at := 0.0
var _round_ms := ROUND_MS
var _rng := RandomNumberGenerator.new()


func _init(seed_value: int = 1) -> void:
	_rng.seed = seed_value


## Begin a round; the menu decides when.
func start(length_ms: float = ROUND_MS) -> void:
	mode = "play"
	score = 0
	_round_ms = length_ms
	_started_at = _clock
	target = _pick()


## Back to the title: no round, no target.
func reset() -> void:
	mode = "start"
	target = 0


## Returns "hit", "miss", or "" when the step changed nothing (a step outside a round does nothing).
func step(cell: int) -> String:
	if mode != "play":
		return ""
	if cell == target:
		score += 1
		target = _pick()
		return "hit"
	return "miss" if TARGET_CELLS.has(cell) else ""


## The game clock in ms; it does not run while the game is paused.
func tick(ms: float) -> void:
	_clock = ms
	if mode == "play" and _clock - _started_at >= _round_ms:
		mode = "over"


func remaining_ms() -> float:
	return maxf(0.0, _round_ms - (_clock - _started_at)) if mode == "play" else 0.0


func _pick() -> int:
	var others := TARGET_CELLS.filter(func(c: int) -> bool: return c != target)
	return others[_rng.randi_range(0, others.size() - 1)]
