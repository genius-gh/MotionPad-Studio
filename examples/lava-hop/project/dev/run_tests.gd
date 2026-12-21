extends SceneTree
## The game's test entry (game.json build.tests). It loads each suite itself, so a suite that does
## not parse is a failure here instead of a silent exit 0, and it requires every suite to reach its
## "OK <name> <n> checks" line. Run one suite with: -- suite=rules (or fair, session, text); the fairness
## suite takes seeds=N. Exit 1 on any failure.

const SUITES := {
	"rules": "res://dev/test_rules.gd",
	"fair": "res://dev/test_fair.gd",
	"session": "res://dev/test_session.gd",
	"text": "res://dev/test_text.gd",
}


func _init() -> void:
	var only := ""
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("suite="):
			only = arg.substr(6)
	var failed := 0
	var total := 0
	var ran := 0
	for name in SUITES:
		if only != "" and only != name:
			continue
		var script: Script = load(SUITES[name])
		if script == null or not script.can_instantiate():
			printerr("FAIL %s: %s did not load (parse error?)" % [name, SUITES[name]])
			failed += 1
			continue
		var suite = script.new()
		var kit = suite.run()
		if kit == null or not (kit is TestKit) or not kit.passed():
			printerr("FAIL %s: the suite did not finish cleanly" % name)
			failed += 1
			continue
		ran += 1
		total += kit.checks
	if ran == 0 and failed == 0:
		printerr("FAIL no suite ran (suite=%s)" % only)
		failed += 1
	if failed > 0:
		print("FAIL run_tests %d suite(s) failed" % failed)
		quit(1)
		return
	print("OK run_tests %d suites %d checks" % [ran, total])
	quit(0)
