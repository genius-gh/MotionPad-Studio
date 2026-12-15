extends SceneTree
## Rule tests, run headless: godot --headless --path project --script res://test/run.gd
## `mpstudio build` runs it before the export (game.json build.tests); a failure stops the build.
## Autoloads do not exist here, so only the node-free rules are tested.

var _failures := 0


func _init() -> void:
	var rules := Rules.new(3)
	_check(rules.mode == "start", "a new game waits for the menu")
	_check(rules.step(2) == "" and rules.mode == "start", "a step before the menu starts a round does nothing")
	rules.start()
	_check(rules.mode == "play", "the menu starts a round")
	_check(Rules.TARGET_CELLS.has(rules.target) and rules.target != 5, "the target is never the centre")

	var first := rules.target
	_check(rules.step(5) == "", "the centre is ignored")
	_check(rules.step(1 if first != 1 else 2) == "miss" and rules.score == 0, "a miss scores nothing")
	_check(rules.step(first) == "hit" and rules.score == 1, "a hit scores")
	_check(rules.target != first, "the target moves after a hit")

	rules.tick(Rules.ROUND_MS + 1.0)
	_check(rules.mode == "over", "the round ends after its time")
	_check(rules.step(4) == "" and rules.mode == "over", "a step after the end does nothing until the menu starts the next round")
	rules.start(5000.0)
	_check(rules.mode == "play" and rules.score == 0 and is_equal_approx(rules.remaining_ms(), 5000.0), "the menu starts another round, of its own length")

	var a := Rules.new(9)
	var b := Rules.new(9)
	a.start()
	b.start()
	var same := true
	for i in 6:
		same = same and a.target == b.target
		a.step(a.target)
		b.step(b.target)
	_check(same, "the same seed gives the same targets")

	if _failures == 0:
		print("rules: ok")
	quit(_failures)


func _check(ok: bool, message: String) -> void:
	if not ok:
		_failures += 1
		printerr("FAIL: ", message)
