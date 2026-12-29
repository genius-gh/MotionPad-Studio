extends SceneTree
## Rule tests, run headless: godot --headless --path project --script res://test/run.gd
## `mpstudio build` runs it before the export (game.json build.tests); a failure stops the build.
## Autoloads do not exist here, so only the node-free rules are tested.

const SUITES := [
	"res://test/suite_track.gd",
	"res://test/suite_pedal.gd",
	"res://test/suite_steer.gd",
	"res://test/suite_items.gd",
	"res://test/suite_catchup.gd",
	"res://test/suite_finish.gd",
	"res://test/suite_flow.gd",
	"res://test/suite_attract.gd",
	"res://test/suite_menu.gd",
	"res://test/suite_steps.gd",
	"res://test/suite_text.gd",
	"res://test/suite_races.gd",
	"res://test/suite_fuzz.gd",
]


func _init() -> void:
	var h: RefCounted = load("res://test/harness.gd").new()
	for path in SUITES:
		h.suite = path.get_file().get_basename()
		var suite: RefCounted = load(path).new()
		suite.run(h)
	print("pedal-pals rules: %d checks, %d failed" % [h.checks, h.failures])
	quit(1 if h.failures > 0 else 0)
